/**
 * PDF takeoff as a background job (no AI, no MongoDB): progress reporting,
 * the job store, results, failures and lost jobs; plus the strict-schema
 * union limit that caused "400 Provider returned error" on every sheet.
 *
 * Run: yarn test:pdf-takeoff   (requires python3 + pymupdf + shapely)
 */

import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { execFileSync } from "child_process";
import {
  combineLabels,
  countUnionFields,
  REVIEW_SCHEMA,
  sanitizeSheetPass,
  sanitizeViewPass,
  SHEET_SCHEMA,
  VIEW_SCHEMA,
} from "../sheetLabeller";
import { PdfAiSteps, PdfTakeoffProgress, processPdfFiles } from "../../PdfTakeoffService";
import {
  memoryJobStore,
  newJob,
  publicJob,
  QtoJobProgress,
  runJob,
  STALE_AFTER_MS,
} from "../../qtoJobs";
import type { PdfPageExtraction } from "../../../models/types/pdfTakeoff";

const PY_TESTS = path.resolve(__dirname, "../../../../python/pdf_takeoff/tests");

const schemaLimits = () => {
  for (const [name, schema] of [["sheet", SHEET_SCHEMA], ["view", VIEW_SCHEMA], ["review", REVIEW_SCHEMA]] as const) {
    const n = countUnionFields(schema);
    assert.ok(n <= 16, `${name} schema has ${n} union-type fields; strict json_schema allows 16`);
  }
  // absent values come back as 0 / "" and must read as "not written"
  const page = { index: 0, views: [{ id: "v1" }] } as unknown as PdfPageExtraction;
  const s = sanitizeSheetPass(
    {
      sheetType: "schedule", title: "", views: [], warnings: [],
      rebarSchedule: [{ barMark: "", diameterMm: 12, numberOfBars: 10, lengthMm: 3000, member: "", elementType: "" }],
      tagDimensions: [{ tag: "W1", elementType: "", thicknessMm: 200, depthMm: 0, widthMm: 0, lengthMm: 0, heightMm: 0, count: 0, evidence: "" }],
      projectData: {
        levels: [{ name: "GF", elevationMm: 0, evidence: "" }],
        storeyHeights: [{ appliesTo: "all", fromLevel: "", toLevel: "", heightMm: 3200, evidence: "" }],
        generalNotes: { slabThicknessMm: 0, footingDepthMm: 0, foundingDepthMm: 0, blindingMm: 0, concreteGrade: "", coverMm: 0, evidence: "" },
      },
    },
    page,
  );
  assert.strictEqual(s.title, null);
  assert.deepStrictEqual(
    [s.rebarSchedule[0].barMark, s.rebarSchedule[0].member, s.rebarSchedule[0].elementType],
    [null, null, null],
  );
  const t = s.tagDimensions[0];
  assert.deepStrictEqual([t.elementType, t.depthMm, t.heightMm, t.count, t.evidence], [null, null, null, null, null]);
  assert.strictEqual(t.thicknessMm, 200);
  assert.strictEqual(s.projectData!.levels[0].elevationMm, 0, "a level at 0.00 stays 0");
  assert.deepStrictEqual(Object.values(s.projectData!.generalNotes), [null, null, null, null, null, null, null]);
  assert.strictEqual(s.projectData!.storeyHeights[0].fromLevel, null);
  console.log("✓ strict schemas within 16 union fields; 0 / \"\" read as not written");
};

const stubSteps = (): PdfAiSteps => ({
  readSheet: async (page) =>
    sanitizeSheetPass(
      {
        sheetType: "plan", title: "GA", warnings: [], rebarSchedule: [], tagDimensions: [], projectData: null,
        views: [{ viewId: page.views[0].id, kind: "plan", title: "GROUND FLOOR", measure: true, repeat: 1, scale: { ratio: 100, sourceText: "SCALE 1:100", confidence: "high" } }],
      },
      page,
    ),
  labelViews: async (page, sheet) =>
    combineLabels(sheet, [{
      viewId: page.views[0].id,
      ...sanitizeViewPass(
        { scaleChecks: [], storeyHeight: { heightMm: null, evidence: null }, meshReinforcement: [], missedElements: [], warnings: [], elements: [] },
        page,
        page.views[0].id,
      ),
    }]),
  review: async () => [],
});

const jobFlow = async (dir: string) => {
  const pdf = path.join(dir, "plan.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_fixture.py"), pdf]);
  const files = [
    { buffer: fs.readFileSync(pdf), originalname: "a.pdf" },
    { buffer: fs.readFileSync(pdf), originalname: "b.pdf" },
  ] as Express.Multer.File[];

  // the pipeline reports every stage, with a percent that only goes up
  const seen: PdfTakeoffProgress[] = [];
  const direct = await processPdfFiles(files, {}, {}, stubSteps(), (p) => seen.push(p));
  const percents = seen.map((p) => p.percent);
  assert.ok(percents.every((p, i) => i === 0 || p >= percents[i - 1]), `progress never goes back: ${percents.join(",")}`);
  assert.strictEqual(percents[percents.length - 1], 100);
  const stages = [...new Set(seen.map((p) => p.stage))];
  // "links" only comes up when a plan has reinforcement to join
  assert.deepStrictEqual(stages.filter((x) => x !== "links"), ["extract", "sheets", "views", "review", "compute", "done"]);
  const sheetSteps = seen.filter((p) => p.stage === "sheets").map((p) => `${p.step.done}/${p.step.total}`);
  assert.deepStrictEqual([sheetSteps[0], sheetSteps[sheetSteps.length - 1]], ["0/2", "2/2"], "says which sheet of how many");
  assert.ok(seen.some((p) => /Read sheet 1 of 2/.test(p.message)), "per-sheet messages");
  assert.deepStrictEqual(seen[seen.length - 1].files.map((f) => f.percent), [100, 100]);
  assert.ok(seen.some((p) => p.files[0].percent > 0 && p.files[0].percent < 100), "per-file progress moves");

  // as a job: queued -> running -> done; the stored result is the same takeoff
  const store = memoryJobStore();
  const job = newJob("u1", "pdf-takeoff", files.map((f) => f.originalname), "p1");
  await store.create(job);
  const writes: QtoJobProgress[] = [];
  const origUpdate = store.update.bind(store);
  store.update = async (id, fields) => {
    if (fields.progress) writes.push(fields.progress);
    return origUpdate(id, fields);
  };
  assert.strictEqual((await store.findActive("u1", "pdf-takeoff", "p1"))?._id, job._id, "active job found for its project");
  assert.strictEqual(await store.findActive("u1", "pdf-takeoff", "other"), null, "not shown in another project");
  await runJob(job._id, (report) => processPdfFiles(files, {}, {}, stubSteps(), report), store);
  const done = await store.get(job._id);
  assert.strictEqual(done!.status, "done");
  assert.strictEqual(done!.progress.percent, 100);
  assert.ok(writes.length >= 3, "progress written while running");
  const result = JSON.parse(zlib.gunzipSync((await store.readResult(done!.resultId!))!).toString());
  assert.deepStrictEqual(result.totalConcrete, JSON.parse(JSON.stringify(direct.totalConcrete)));
  assert.deepStrictEqual(result.mergedBoq, JSON.parse(JSON.stringify(direct.mergedBoq)));
  assert.strictEqual(result.pdfTakeoff.files.length, 2);
  assert.strictEqual(await store.findActive("u1", "pdf-takeoff"), null, "a finished job is not active");
  console.log(`✓ job: ${writes.length} progress writes, stages in order, result stored gzipped (${done!.resultId})`);

  // a failing takeoff ends as a failed job with the reason
  const bad = newJob("u1", "pdf-takeoff", ["x.pdf"]);
  await store.create(bad);
  await runJob(bad._id, async () => {
    throw new Error("PDF has no readable pages");
  }, store);
  const failed = publicJob((await store.get(bad._id))!);
  assert.strictEqual(failed.status, "failed");
  assert.strictEqual(failed.error, "PDF has no readable pages");

  // a running job without a heartbeat (process gone) reads as failed; a restart fails it for good
  const lost = { ...newJob("u2", "pdf-takeoff", ["y.pdf"]), status: "running" as const };
  lost.updatedAt = new Date(Date.now() - STALE_AFTER_MS - 1000);
  await store.create(lost);
  assert.strictEqual(publicJob(lost).status, "failed");
  assert.match(publicJob(lost).error!, /stopped responding/);
  assert.strictEqual(publicJob({ ...lost, updatedAt: new Date() }).status, "running");
  assert.strictEqual(await store.failInterrupted("restarted"), 1);
  assert.strictEqual((await store.get(lost._id))!.status, "failed");
  console.log("✓ failed and lost jobs are reported as failed with a reason");
};

const run = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_jobs_test_"));
  try {
    schemaLimits();
    await jobFlow(dir);
    console.log("\nAll PDF takeoff job tests passed.");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

run().catch((err) => {
  console.error("✗ PDF takeoff job test failed:\n", err);
  process.exit(1);
});
