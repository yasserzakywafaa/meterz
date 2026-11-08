/**
 * Writes the replay answers used by `yarn pdf-takeoff:score
 * src/services/pdfTakeoff/tests/replay/manifest.fixtures.json` (CI gate).
 *
 * The answers play the vision model for the synthetic fixtures, in the same
 * JSON a model returns. Regenerate after changing a fixture or the extractor's
 * polygon ids:  npx ts-node src/services/pdfTakeoff/tests/replay/makeFixtureAnswers.ts
 */

import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { extractPdf } from "../../pdfExtractor";
import type { PdfPageExtraction } from "../../../../models/types/pdfTakeoff";

const PY = path.resolve(__dirname, "../../../../../python/pdf_takeoff/tests");
const M100 = (10 * 72) / 25.4;
const safe = (k: string) => k.replace(/[^A-Za-z0-9_.-]+/g, "_");

const write = (dir: string, key: string, answer: unknown) => {
  fs.mkdirSync(path.join(dir, "answers"), { recursive: true });
  fs.writeFileSync(path.join(dir, "answers", `${safe(key)}.json`), `${JSON.stringify(answer, null, 2)}\n`);
};
const notes = { slabThicknessMm: null, footingDepthMm: null, foundingDepthMm: null, blindingMm: null, concreteGrade: null, coverMm: null, evidence: null };

const simple = (page: PdfPageExtraction, out: string) => {
  const ids = (m2: number) => page.polygons.filter((p) => Math.abs(p.area_pt2 / (M100 * M100) - m2) < 0.01).map((p) => p.id);
  const v = page.views[0];
  const clip = v.tiles[0].clip;
  const col = page.polygons.find((p) => p.id === ids(0.16)[0])!;
  const pct = (pt: number[]) => [((pt[0] - clip[0]) / (clip[2] - clip[0])) * 100, ((pt[1] - clip[1]) / (clip[3] - clip[1])) * 100].map((x) => Math.round(x * 100) / 100);
  write(out, "simple.pdf__sheet 1", {
    sheetType: "plan",
    title: "GROUND FLOOR SLAB - GENERAL ARRANGEMENT",
    views: [{ viewId: v.id, kind: "plan", title: "GROUND FLOOR SLAB", measure: true, repeat: 1, scale: { ratio: 100, sourceText: "SCALE 1:100 @ A3", confidence: "high" } }],
    rebarSchedule: [{ barMark: "01", diameterMm: 16, numberOfBars: 24, lengthMm: 3200, member: "C1 COLUMNS", elementType: "column" }],
    tagDimensions: [{ tag: "PF1", elementType: "footing", thicknessMm: 500, depthMm: null, widthMm: 1000, lengthMm: 1000, heightMm: null, count: null, evidence: "PF1 1000x1000x500" }],
    projectData: { levels: [{ name: "GROUND FLOOR", elevationMm: 0, evidence: null }, { name: "LEVEL 1", elevationMm: 3000, evidence: null }], storeyHeights: [], generalNotes: notes },
    warnings: [],
  });
  write(out, `simple.pdf__sheet 1 ${v.id}`, {
    scaleChecks: [
      { polygonId: ids(96)[0], edge: "width", dimensionMm: 12000, evidence: "12000" },
      { polygonId: ids(96)[0], edge: "height", dimensionMm: 8000, evidence: "8000" },
    ],
    storeyHeight: { heightMm: 3000, evidence: "GROUND FLOOR 0.000 to LEVEL 1 3.000" },
    elements: [
      { polygonId: ids(96)[0], elementType: "slab", tag: "S1", thicknessMm: 200, heightMm: null, widthMm: null, confidence: "high", evidence: "SLAB S1 THICKNESS 200mm" },
      { polygonId: ids(6)[0], elementType: "opening", tag: null, thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "STAIR VOID" },
      { polygonId: ids(1.2)[0], elementType: "wall", tag: "W1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "WALL W1" },
      ...ids(0.16).map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "C1" })),
    ],
    meshReinforcement: [{ polygonId: ids(96)[0], diameterMm: 12, spacingMm: 200, layers: 2, directions: 2, evidence: "T12@200 B1 & T1 BOTH WAYS" }],
    missedElements: [{ elementType: "footing", tag: "PF1", shape: "point", tile: 0, points: [pct(col.centroid)], count: 1, widthMm: null, lengthMm: null, thicknessMm: null, evidence: "pad PF1 under C1" }],
    warnings: [],
  });
  write(out, "simple.pdf__review 1", { issues: [] });
};

const imperial = (page: PdfPageExtraction, out: string) => {
  const FT = 9;
  const plan = page.views.find((v) => v.title === "FOUNDATION PLAN")!;
  const detail = page.views.find((v) => v.title === "DETAIL 1")!;
  const slab = page.polygons.find((p) => p.kind !== "line" && Math.abs(p.area_pt2 / (FT * FT) - 3200) < 1)!;
  const beams = page.polygons.filter((p) => p.kind === "line" && Math.abs((p.length_pt ?? 0) / FT - 80) < 1 && Math.abs(p.points[0][1] - p.points[1][1]) < 0.5);
  write(out, "imperial.pdf__sheet 1", {
    sheetType: "plan",
    title: "FOUNDATION PLAN",
    views: [
      { viewId: plan.id, kind: "plan", title: "FOUNDATION PLAN", measure: true, repeat: 1, scale: { ratio: 96, sourceText: `SCALE: 1/8" = 1'-0"`, confidence: "high" } },
      { viewId: detail.id, kind: "detail", title: "DETAIL 1", measure: false, repeat: 1, scale: { ratio: 16, sourceText: `SCALE: 3/4" = 1'-0"`, confidence: "high" } },
    ],
    rebarSchedule: [],
    tagDimensions: [{ tag: "GB1", elementType: "beam", thicknessMm: null, depthMm: 609.6, widthMm: 304.8, lengthMm: null, heightMm: null, count: null, evidence: `GB1 24" DEEP x 12" WIDE` }],
    projectData: { levels: [], storeyHeights: [], generalNotes: notes },
    warnings: [],
  });
  write(out, `imperial.pdf__sheet 1 ${plan.id}`, {
    scaleChecks: [],
    storeyHeight: { heightMm: null, evidence: null },
    elements: [
      { polygonId: slab.id, elementType: "slab", tag: null, thicknessMm: 203.2, heightMm: null, widthMm: null, confidence: "high", evidence: `SLAB ON GRADE: 8" THICK` },
      ...beams.map((b) => ({ polygonId: b.id, elementType: "beam", tag: "GB1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "GB1" })),
    ],
    meshReinforcement: [],
    missedElements: [],
    warnings: [],
  });
  write(out, "imperial.pdf__review 1", { issues: [] });
};

const main = async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fixture_answers_"));
  try {
    for (const [name, script, fn] of [
      ["simple", "make_fixture.py", simple],
      ["imperial", "make_imperial_fixture.py", imperial],
    ] as const) {
      const pdf = path.join(tmp, `${name}.pdf`);
      execFileSync("python3", [path.join(PY, script), pdf]);
      const ex = await extractPdf(pdf, path.join(tmp, name));
      const out = path.join(__dirname, name);
      fs.rmSync(out, { recursive: true, force: true });
      fn(ex.pages[0], out);
      console.log(`wrote ${out}/answers`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
