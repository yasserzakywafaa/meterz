/**
 * DWG takeoff review, end to end without calling the AI (replay mode):
 *   synthetic DXF -> real Python parser + review package -> recorded AI answer
 *   -> sanitised flags in metadata.ai_review. Quantities must not change.
 *
 * Run: yarn test:dwg-review   (requires python3 + ezdxf + pymupdf + shapely)
 */

import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { sanitizeDwgReview } from "../dwgReview";
import QtoService from "../QtoService";

const PY_TESTS = path.resolve(__dirname, "../../../python/dwg_parser/tests");

const makeDxf = (out: string) => {
  const script = `
import sys
sys.path.insert(0, ${JSON.stringify(PY_TESTS)})
sys.path.insert(0, ${JSON.stringify(path.dirname(PY_TESTS))})
from test_dwg_review import plan
from test_rebar_annotations import new_doc
doc = new_doc()
plan(doc.modelspace(), 0)
doc.saveas(${JSON.stringify(out)})
`;
  execFileSync("python3", ["-c", script]);
};

const sanitiser = () => {
  const ids = new Set(["S1", "M1"]);
  const r = sanitizeDwgReview(
    {
      issues: [
        { itemId: "M1", kind: "wrong_value", severity: "error", message: "mesh is top, not bottom", evidence: "T12@150 T" },
        { itemId: "Z9", kind: "nonsense", severity: "fatal", message: "unknown id", evidence: null },
        { itemId: null, kind: "missing", severity: "warning", message: "" },
      ],
      multiplier: { factor: 1, evidence: "TYPICAL" },
    },
    ids,
    "V1",
  );
  assert.strictEqual(r.issues.length, 2, "empty message dropped");
  assert.deepStrictEqual(
    r.issues.map((i) => [i.itemId, i.kind, i.severity]),
    [["M1", "wrong_value", "error"], [null, "other", "warning"]],
    "unknown ids and kinds are neutralised",
  );
  assert.strictEqual(r.multiplier, null, "a factor below 2 is not a multiplier");
  assert.strictEqual(sanitizeDwgReview({ issues: [], multiplier: { factor: 4, evidence: "" } }, ids, "V1").multiplier, null, "no evidence, no multiplier");
  assert.deepStrictEqual(sanitizeDwgReview({ issues: [], multiplier: { factor: 4.2, evidence: "TYPICAL 2ND-5TH" } }, ids, "V1").multiplier, { factor: 4, evidence: "TYPICAL 2ND-5TH", viewId: "V1" });
  console.log("✓ sanitiser keeps only valid ids, kinds and multipliers");
};

const replayRoundTrip = async (dir: string) => {
  const dxf = path.join(dir, "plan.dxf");
  makeDxf(dxf);
  const replay = path.join(dir, "replay");
  process.env.PDF_TAKEOFF_REPLAY_DIR = replay;
  const file = { originalname: "plan.dxf", buffer: fs.readFileSync(dxf) } as Express.Multer.File;
  const overrides = { enableTextMining: true };

  // 1st run: the request is written, the takeoff is returned without the review
  const first = await QtoService.processMultipleFiles([file], { tenderReferenceId: "t" } as any, overrides as any);
  const meta1 = first.fileResults[0].qtoResult.metadata as any;
  assert.ok(first.fileResults[0].qtoResult.success, "takeoff returned while the review is pending");
  assert.match(meta1.ai_review_error, /answer pending/);
  assert.ok(Array.isArray(meta1.qs_checks) && meta1.qs_checks.some((c: any) => c.code === "undetailed_members"), "code checks present");
  assert.strictEqual(meta1.review_package, undefined, "local paths are not sent to the client");
  const reqFile = path.join(replay, "requests", "dwg-plan.dxf_review_V1.json");
  assert.ok(fs.existsSync(reqFile), `request written (${fs.readdirSync(path.join(replay, "requests")).join(", ")})`);
  const req = JSON.parse(fs.readFileSync(reqFile, "utf8"));
  assert.ok(req.text.includes("M1 | measured | mesh | T12@150 B"), "table row for the mesh");
  assert.ok(req.text.includes("S1 | measured | bar_set | T16-150"), "table row for the bar set");
  assert.ok(req.text.includes("Checks already raised by the software"), "code checks passed to the model");
  assert.ok(req.images.length >= 1, "overlay tiles attached");

  // 2nd run: answered
  fs.mkdirSync(path.join(replay, "answers"), { recursive: true });
  fs.writeFileSync(
    path.join(replay, "answers", "dwg-plan.dxf_review_V1.json"),
    JSON.stringify({
      issues: [{ itemId: "M1", kind: "missing", severity: "warning", message: "No top mesh is measured.", evidence: "T12@150 B" }],
      multiplier: { factor: 3, evidence: "TYPICAL FOR 1ST-3RD FLOORS" },
    }),
  );
  const second = await QtoService.processMultipleFiles([file], { tenderReferenceId: "t" } as any, overrides as any);
  const meta2 = second.fileResults[0].qtoResult.metadata as any;
  assert.strictEqual(meta2.ai_review.issues.length, 1);
  assert.strictEqual(meta2.ai_review.issues[0].itemId, "M1");
  assert.deepStrictEqual(meta2.ai_review.multiplier, { factor: 3, evidence: "TYPICAL FOR 1ST-3RD FLOORS", viewId: "V1" });
  assert.ok(meta2.ai_review.images.length >= 1 && meta2.ai_review.images[0].src.startsWith("data:image/jpeg;base64,"), "overlay images for the UI");
  assert.strictEqual(
    second.totalSteel.weight_tonnes,
    first.totalSteel.weight_tonnes,
    "the review never changes a quantity (multiplier is only proposed)",
  );
  console.log("✓ replay round trip: request with table + tiles, answer becomes flags, quantities unchanged");
  delete process.env.PDF_TAKEOFF_REPLAY_DIR;
};

const run = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dwg_review_test_"));
  try {
    sanitiser();
    await replayRoundTrip(dir);
    console.log("\nAll DWG review tests passed.");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

run().catch((err) => {
  console.error("✗ DWG review test failed:\n", err);
  process.exit(1);
});
