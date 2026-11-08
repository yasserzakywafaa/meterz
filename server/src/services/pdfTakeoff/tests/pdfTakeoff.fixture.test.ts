/**
 * End-to-end test of the PDF takeoff pipeline without calling the AI.
 *
 *   1. Generates a synthetic vector slab plan (python/pdf_takeoff/tests/make_fixture.py)
 *   2. Runs the real Python extractor on it
 *   3. Replaces the AI with a stub that returns what a correct model should
 *      return, passed through the same sanitiser as real model output
 *   4. Checks quantities against hand-calculated values
 *
 * Run: yarn test:pdf-takeoff   (requires python3 + pymupdf)
 */

import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { extractPdf } from "../pdfExtractor";
import { sanitizeSheetLabels, buildSheetContext, SHEET_LABELS_SCHEMA } from "../sheetLabeller";
import { barKgPerM, computePdfTakeoff, resolvePageScale } from "../PdfQuantityCalculator";
import { buildDraft, recomputeFromDrafts } from "../../PdfTakeoffService";
import type { PdfPageExtraction, PdfTakeoffDraft } from "../../../models/types/pdfTakeoff";

const FIXTURE_SCRIPT = path.resolve(__dirname, "../../../../python/pdf_takeoff/tests/make_fixture.py");
const M2 = (10 * 72) / 25.4; // points per metre at 1:100 on paper

const near = (actual: number, expected: number, tol: number, what: string) => {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${what}: expected ${expected} ±${tol}, got ${actual}`,
  );
};

/** What a correct model would answer for the fixture, keyed by geometry. */
const stubModelAnswer = (page: PdfPageExtraction) => {
  const byArea = (m2: number) =>
    page.polygons.filter((p) => Math.abs(p.area_pt2 / (M2 * M2) - m2) < 0.01).map((p) => p.id);
  const [slab] = byArea(96);
  const [voidId] = byArea(6);
  const [wall] = byArea(1.2);
  const columns = byArea(0.16);
  assert.ok(slab && voidId && wall && columns.length === 6, "fixture shapes found by extractor");

  return {
    sheetType: "plan",
    title: "GROUND FLOOR SLAB - GENERAL ARRANGEMENT",
    scale: { ratio: 100, sourceText: "SCALE 1:100 @ A3", confidence: "high" },
    scaleCheck: { polygonId: slab, edge: "width", dimensionMm: 12000 },
    elements: [
      { polygonId: slab, elementType: "slab", tag: "S1", thicknessMm: 200, heightMm: null, confidence: "high", evidence: "SLAB S1 THICKNESS 200mm" },
      { polygonId: voidId, elementType: "opening", tag: null, thicknessMm: null, heightMm: null, confidence: "high", evidence: "STAIR VOID" },
      { polygonId: wall, elementType: "wall", tag: "W1", thicknessMm: null, heightMm: 3000, confidence: "high", evidence: "WALL W1 200mm THK, HEIGHT 3000mm" },
      ...columns.map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: 3000, confidence: "high", evidence: "COLUMNS C1 400x400, STOREY HEIGHT 3000mm" })),
      // junk the sanitiser must drop
      { polygonId: "p1-999", elementType: "slab", tag: null, thicknessMm: 200, heightMm: null, confidence: "high", evidence: null },
    ],
    meshReinforcement: [
      { polygonId: slab, diameterMm: 12, spacingMm: 200, layers: 2, directions: 2, evidence: "T12@200 B1 & T1 BOTH WAYS" },
    ],
    rebarSchedule: [
      { barMark: "01", diameterMm: 16, numberOfBars: 24, lengthMm: 3200, member: "C1 COLUMNS", elementType: "column" },
      { barMark: "02", diameterMm: 10, numberOfBars: 96, lengthMm: 1100, member: "C1 LINKS", elementType: "column" },
    ],
    warnings: [],
  };
};

const run = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_takeoff_test_"));
  try {
    // ---- 1. fixture + extraction ----
    const pdfPath = path.join(dir, "fixture.pdf");
    execFileSync("python3", [FIXTURE_SCRIPT, pdfPath]);
    const extraction = await extractPdf(pdfPath, path.join(dir, "out"));
    const page = extraction.pages[0];
    assert.strictEqual(extraction.pages.length, 1);
    assert.ok(page.is_vector, "fixture is a vector sheet");
    assert.strictEqual(page.paper_size, "A3");
    assert.strictEqual(page.scale_candidates[0]?.ratio, 100, "scale text detected");
    assert.strictEqual(page.polygons.length, 9, "slab (joined from 4 lines) + void + wall + 6 columns");
    assert.ok(fs.existsSync(page.image_path), "labelled image rendered");
    assert.ok(buildSheetContext(page, 24000).includes("SCALE 1:100"), "context includes scale text");
    assert.ok(SHEET_LABELS_SCHEMA.required.length === 8);
    console.log("✓ extraction");

    // ---- 2. stub AI + draft ----
    const labels = sanitizeSheetLabels(stubModelAnswer(page), page);
    assert.strictEqual(labels.elements.length, 9, "unknown polygon id dropped");
    assert.ok(labels.warnings.some((w) => w.includes("p1-999")));
    const draft = await buildDraft(extraction, [labels], "stub-model");
    assert.ok(draft.pages[0].previewImage?.startsWith("data:image/jpeg;base64,"), "preview embedded");
    console.log("✓ labelling + draft");

    // ---- 3. quantities ----
    const result = computePdfTakeoff(draft);
    const scale = result.pageScales[0];
    assert.strictEqual(scale.status, "verified", scale.message || "");
    near(scale.impliedRatio!, 100, 0.5, "implied scale from 12000 dimension");

    const slab = result.elements.find((e) => e.elementType === "slab")!;
    near(slab.grossAreaM2, 96, 0.01, "slab gross area");
    near(slab.deductedAreaM2, 6, 0.01, "void deducted");
    near(slab.volumeM3, 18, 0.01, "slab volume");

    const columns = result.elements.filter((e) => e.elementType === "column");
    near(columns.reduce((s, c) => s + c.volumeM3, 0), 2.88, 0.01, "column volume");
    const wall = result.elements.find((e) => e.elementType === "wall")!;
    near(wall.volumeM3, 3.6, 0.01, "wall volume");

    const summary = result.qtoResult.qto.summary;
    near(summary.concrete.volume_m3, 24.48, 0.02, "total concrete");

    const scheduleKg = 24 * 3.2 * barKgPerM(16) + 96 * 1.1 * barKgPerM(10);
    const meshKg = 90 * 5 * 2 * 2 * barKgPerM(12) * 1.195;
    near(summary.steel.weight_tonnes, (scheduleKg + meshKg) / 1000, 0.002, "total steel");

    const items = result.qtoResult.boq.items;
    assert.ok(items.find((i) => i.description === "Reinforced concrete in slabs" && Math.abs(i.quantity - 18) < 0.01));
    assert.ok(items.find((i) => i.description.startsWith("Reinforcement steel bars (from bar schedules)")));
    assert.strictEqual((result.qtoResult.metadata as any).unit_confidence, "high");
    assert.strictEqual((result.qtoResult.metadata as any).deductions_applied, 1);
    console.log("✓ quantities", JSON.stringify(summary));

    // ---- 4. review edits + recompute ----
    const edited: PdfTakeoffDraft = JSON.parse(JSON.stringify(draft));
    delete edited.pages[0].previewImage;
    const slabEl = edited.pages[0].elements.find((e) => e.elementType === "slab")!;
    slabEl.thicknessMm = 250;
    slabEl.source = "user";
    edited.pages[0].elements.filter((e) => e.elementType === "column").forEach((c) => (c.include = false));
    const re = recomputeFromDrafts([edited], {});
    const reSummary = re.fileResults[0].qtoResult.qto.summary;
    near(reSummary.concrete.volume_m3, 90 * 0.25 + 3.6, 0.02, "recompute after edits");
    assert.strictEqual((re.fileResults[0].qtoResult.metadata as any).thickness_from_user_override, 1);
    console.log("✓ recompute after review");

    // ---- 5. scale safeguards ----
    const noScale: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
    noScale.pages[0].scale.ratio = null;
    noScale.pages[0].scaleCheck = null;
    const ns = computePdfTakeoff(noScale);
    assert.strictEqual(ns.pageScales[0].status, "missing");
    assert.strictEqual(ns.qtoResult.qto.summary.concrete.volume_m3, 0, "unscaled sheet not measured");

    const fromDim: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
    fromDim.pages[0].scale.ratio = null;
    assert.strictEqual(resolvePageScale(fromDim.pages[0]).status, "from-dimension");

    const wrong: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
    wrong.pages[0].scale.ratio = 50;
    const ws = computePdfTakeoff(wrong);
    assert.strictEqual(ws.pageScales[0].status, "mismatch");
    assert.strictEqual((ws.qtoResult.metadata as any).unit_confidence, "low");

    // Sheet whose title block claims A1 but is printed on A3
    const reprintPath = path.join(dir, "reprint.pdf");
    execFileSync("python3", [FIXTURE_SCRIPT, reprintPath, "--paper-note", "A1"]);
    const reprint = await extractPdf(reprintPath, path.join(dir, "out2"));
    near(reprint.pages[0].print_scale_factor!, 420 / 841, 0.001, "print factor A3/A1");
    assert.ok(reprint.warnings.some((w) => w.includes("A1")));
    const rLabels = sanitizeSheetLabels(stubModelAnswer(reprint.pages[0]), reprint.pages[0]);
    const rDraft = await buildDraft(reprint, [rLabels], "stub-model", false);
    assert.strictEqual(computePdfTakeoff(rDraft).pageScales[0].status, "mismatch", "dimension check catches reprint mismatch");
    console.log("✓ scale safeguards (missing, from-dimension, mismatch, reprint)");

    console.log("\nAll PDF takeoff fixture tests passed.");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

run().catch((err) => {
  console.error("✗ PDF takeoff fixture test failed:\n", err);
  process.exit(1);
});
