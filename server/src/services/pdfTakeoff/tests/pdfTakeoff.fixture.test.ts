/**
 * End-to-end tests of the PDF takeoff pipeline without calling the AI.
 *
 *   1. Generates synthetic vector sheets with known quantities
 *      - simple:  python/pdf_takeoff/tests/make_fixture.py (one A3 plan)
 *      - dense:   python/pdf_takeoff/tests/make_dense_fixture.py (A1 sheet with
 *                 border, title block, plan + section + detail at 1:100/1:50/1:20,
 *                 walls drawn as hatched line pairs, dashed grids, dimension
 *                 chains, notes, wall/column and bar schedules as tables)
 *      - imperial: python/pdf_takeoff/tests/make_imperial_fixture.py (US sheet
 *                 at 1/8" = 1'-0", slab on grade, grade beam drawn as two
 *                 exploded dashed lines, dash-dot grids, a 3/4" detail)
 *   2. Runs the real Python extractor
 *   3. Replaces the AI with stub answers in the real response format, passed
 *      through the same sanitisers as real model output
 *   4. Checks quantities against hand-calculated values
 *
 * Run: yarn test:pdf-takeoff   (requires python3 + pymupdf + shapely)
 */

import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { extractPdf, isExtractionCached } from "../pdfExtractor";
import {
  buildSheetContext,
  buildViewContext,
  combineLabels,
  sanitizeSheetPass,
  sanitizeViewPass,
  SHEET_SCHEMA,
  VIEW_SCHEMA,
} from "../sheetLabeller";
import CONFIG from "../../../config";
import { barKgPerM, computePdfTakeoff, DEFAULT_STEEL_RATES_KG_M3, polygonPerimeter, resolveViewScale, sheetPrintFactor } from "../PdfQuantityCalculator";
import { buildSetContext, setContextFromDrafts } from "../setContext";
import { sanitizeProjectData } from "../sheetLabeller";
import { M3_TO_CY, parseScales, usBarDiameterMm } from "../units";
import { sanitizeScale } from "../sheetLabeller";
import { buildDraft, processPdfFiles, recomputeFromDrafts } from "../../PdfTakeoffService";
import type { PdfPageExtraction, PdfSheetLabels, PdfTakeoffDraft } from "../../../models/types/pdfTakeoff";

const PY_TESTS = path.resolve(__dirname, "../../../../python/pdf_takeoff/tests");
const M100 = (10 * 72) / 25.4; // points per metre at 1:100

const near = (actual: number, expected: number, tol: number, what: string) => {
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: expected ${expected} ±${tol}, got ${actual}`);
};

const idsByArea = (page: PdfPageExtraction, m2: number, viewId?: string) =>
  page.polygons
    .filter((p) => Math.abs(p.area_pt2 / (M100 * M100) - m2) < 0.01 && (!viewId || p.view_id === viewId))
    .map((p) => p.id);

/** Stub "model" answers for one sheet in the two-pass format. */
const label = (page: PdfPageExtraction, sheetRaw: unknown, viewRaws: Record<string, unknown>): PdfSheetLabels => {
  const sheet = sanitizeSheetPass(sheetRaw, page);
  const views = Object.entries(viewRaws).map(([viewId, raw]) => ({ viewId, ...sanitizeViewPass(raw, page, viewId) }));
  return combineLabels(sheet, views);
};

// ---------------------------------------------------------------------------

const simpleSheet = async (dir: string) => {
  const pdfPath = path.join(dir, "fixture.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_fixture.py"), pdfPath]);
  const extraction = await extractPdf(pdfPath, path.join(dir, "out"));
  const page = extraction.pages[0];
  assert.ok(await isExtractionCached(pdfPath), "extraction cached");
  const t0 = Date.now();
  const again = await extractPdf(pdfPath, path.join(dir, "out_again"));
  assert.ok(Date.now() - t0 < 500 && again.pages[0].polygons.length === page.polygons.length, "second run served from cache");
  assert.strictEqual(extraction.pages.length, 1);
  assert.ok(page.is_vector, "fixture is a vector sheet");
  assert.strictEqual(page.paper_size, "A3");
  assert.strictEqual(page.scale_candidates[0]?.ratio, 100, "scale text detected");
  assert.strictEqual(page.views.length, 1, "one view");
  assert.strictEqual(page.polygons.length, 9, "slab (joined from 4 lines) + void + wall + 6 columns");
  assert.ok(page.views[0].tiles.every((t) => fs.existsSync(t.path)), "tiles rendered");
  assert.ok(buildSheetContext(page, 24000).includes("SCALE 1:100"), "sheet context includes scale text");
  assert.ok(SHEET_SCHEMA.required.length === 7 && VIEW_SCHEMA.required.length === 6);
  console.log("✓ simple: extraction");

  // the same sheet saved with /Rotate 90 (common in CAD exports): one coordinate space, same shapes
  const rotatedPath = path.join(dir, "fixture_rotated.pdf");
  execFileSync("python3", ["-c", `
import sys
try:
    import pymupdf as fitz
except ImportError:
    import fitz
d = fitz.open(sys.argv[1]); d[0].set_rotation(90); d.save(sys.argv[2])`, pdfPath, rotatedPath]);
  const rot = (await extractPdf(rotatedPath, path.join(dir, "out_rot"))).pages[0];
  assert.strictEqual(rot.views.length, 1, "rotated: one view");
  const areas = (p: typeof page) => p.polygons.map((x) => Math.round(x.area_pt2)).sort((a, b) => a - b);
  assert.deepStrictEqual(areas(rot), areas(page), "rotated: same shapes");
  assert.ok(rot.width_pt > rot.height_pt === page.height_pt > page.width_pt, "rotated: page size turned");
  assert.ok(rot.polygons.every((x) => x.bbox[2] <= rot.width_pt + 1 && x.bbox[3] <= rot.height_pt + 1), "rotated: shapes inside the page");
  const vb = rot.views[0].bbox;
  assert.ok(rot.polygons.every((x) => x.bbox[0] >= vb[0] - 1 && x.bbox[2] <= vb[2] + 1), "rotated: shapes inside their view");
  console.log("✓ rotated sheet: same shapes in one coordinate space");

  const [slab] = idsByArea(page, 96);
  const [voidId] = idsByArea(page, 6);
  const [wall] = idsByArea(page, 1.2);
  const columns = idsByArea(page, 0.16);
  const v = page.views[0].id;
  const labels = label(
    page,
    {
      sheetType: "plan",
      title: "GROUND FLOOR SLAB - GENERAL ARRANGEMENT",
      views: [{ viewId: v, kind: "plan", title: "GROUND FLOOR SLAB", measure: true, scale: { ratio: 100, sourceText: "SCALE 1:100 @ A3", confidence: "high" } }],
      rebarSchedule: [
        { barMark: "01", diameterMm: 16, numberOfBars: 24, lengthMm: 3200, member: "C1 COLUMNS", elementType: "column" },
        { barMark: "02", diameterMm: 10, numberOfBars: 96, lengthMm: 1100, member: "C1 LINKS", elementType: "column" },
      ],
      tagDimensions: [],
      warnings: [],
    },
    {
      [v]: {
        scaleCheck: { polygonId: slab, edge: "width", dimensionMm: 12000 },
        elements: [
          { polygonId: slab, elementType: "slab", tag: "S1", thicknessMm: 200, heightMm: null, confidence: "high", evidence: "SLAB S1 THICKNESS 200mm" },
          { polygonId: voidId, elementType: "opening", tag: null, thicknessMm: null, heightMm: null, confidence: "high", evidence: "STAIR VOID" },
          { polygonId: wall, elementType: "wall", tag: "W1", thicknessMm: null, heightMm: 3000, confidence: "high", evidence: "WALL W1" },
          ...columns.map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: 3000, confidence: "high", evidence: "C1" })),
          { polygonId: "p1-999", elementType: "slab", tag: null, thicknessMm: 200, heightMm: null, confidence: "high", evidence: null },
        ],
        meshReinforcement: [{ polygonId: slab, diameterMm: 12, spacingMm: 200, layers: 2, directions: 2, evidence: "T12@200 B1 & T1 BOTH WAYS" }],
        warnings: [],
      },
    },
  );
  assert.strictEqual(labels.elements.length, 9, "unknown polygon id dropped");
  assert.ok(labels.warnings.some((w) => w.includes("p1-999")));
  const draft = await buildDraft(extraction, [labels], "stub-model");
  assert.ok(draft.pages[0].previewImage?.startsWith("data:image/jpeg;base64,"), "preview embedded");

  const result = computePdfTakeoff(draft);
  assert.strictEqual(result.pageScales[0].status, "verified", result.pageScales[0].message || "");
  near(result.pageScales[0].impliedRatio!, 100, 0.5, "implied scale from 12000 dimension");
  const slabRes = result.elements.find((e) => e.elementType === "slab")!;
  near(slabRes.grossAreaM2, 96, 0.01, "slab gross area");
  near(slabRes.deductedAreaM2, 6, 0.01, "void deducted");
  near(slabRes.volumeM3, 18, 0.01, "slab volume");
  near(result.elements.filter((e) => e.elementType === "column").reduce((s, c) => s + c.volumeM3, 0), 2.88, 0.01, "columns");
  near(result.elements.find((e) => e.elementType === "wall")!.volumeM3, 3.6, 0.01, "wall");
  const summary = result.qtoResult.qto.summary;
  near(summary.concrete.volume_m3, 24.48, 0.02, "total concrete");
  const scheduleKg = 24 * 3.2 * barKgPerM(16) + 96 * 1.1 * barKgPerM(10);
  const meshKg = 90 * 5 * 2 * 2 * barKgPerM(12) * 1.195;
  near(summary.steel.weight_tonnes, (scheduleKg + meshKg) / 1000, 0.002, "total steel");
  assert.strictEqual((result.qtoResult.metadata as any).unit_confidence, "high");
  assert.strictEqual((result.qtoResult.metadata as any).deductions_applied, 1);
  console.log("✓ simple: quantities", JSON.stringify(summary));

  // review edits + recompute
  const edited: PdfTakeoffDraft = JSON.parse(JSON.stringify(draft));
  delete edited.pages[0].previewImage;
  const slabEl = edited.pages[0].elements.find((e) => e.elementType === "slab")!;
  slabEl.thicknessMm = 250;
  slabEl.source = "user";
  edited.pages[0].elements.filter((e) => e.elementType === "column").forEach((c) => (c.include = false));
  const re = recomputeFromDrafts([edited], {});
  near(re.fileResults[0].qtoResult.qto.summary.concrete.volume_m3, 90 * 0.25 + 3.6, 0.02, "recompute after edits");
  assert.strictEqual((re.fileResults[0].qtoResult.metadata as any).thickness_from_user_override, 1);
  console.log("✓ simple: recompute after review");

  // scale safeguards
  const view0 = (d: PdfTakeoffDraft) => d.pages[0].views[0];
  const noScale: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
  view0(noScale).scale.ratio = null;
  view0(noScale).scaleCheck = null;
  view0(noScale).scaleChecks = [];
  const ns = computePdfTakeoff(noScale);
  assert.strictEqual(ns.pageScales[0].status, "missing");
  assert.strictEqual(ns.qtoResult.qto.summary.concrete.volume_m3, 0, "unscaled view not measured");
  const fromDim: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
  view0(fromDim).scale.ratio = null;
  assert.strictEqual(resolveViewScale(fromDim.pages[0], view0(fromDim)).status, "from-dimension");
  const wrong: PdfTakeoffDraft = JSON.parse(JSON.stringify(edited));
  view0(wrong).scale.ratio = 50;
  const ws = computePdfTakeoff(wrong);
  assert.strictEqual(ws.pageScales[0].status, "mismatch");
  assert.strictEqual((ws.qtoResult.metadata as any).unit_confidence, "low");

  // sheet whose title block claims A1 but is printed on A3
  const reprintPath = path.join(dir, "reprint.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_fixture.py"), reprintPath, "--paper-note", "A1"]);
  const reprint = await extractPdf(reprintPath, path.join(dir, "out2"));
  near(reprint.pages[0].print_scale_factor!, 420 / 841, 0.001, "print factor A3/A1");
  const rp = reprint.pages[0];
  const rLabels = label(
    rp,
    { sheetType: "plan", title: null, views: [{ viewId: rp.views[0].id, kind: "plan", title: null, measure: true, scale: { ratio: 100, sourceText: "SCALE 1:100 @ A1", confidence: "high" } }], rebarSchedule: [], tagDimensions: [], warnings: [] },
    { [rp.views[0].id]: { scaleCheck: { polygonId: idsByArea(rp, 96)[0], edge: "width", dimensionMm: 12000 }, elements: [{ polygonId: idsByArea(rp, 96)[0], elementType: "slab", tag: "S1", thicknessMm: 200, heightMm: null, confidence: "high", evidence: null }], meshReinforcement: [], warnings: [] } },
  );
  const rDraft = await buildDraft(reprint, [rLabels], "stub-model", false);
  assert.strictEqual(computePdfTakeoff(rDraft).pageScales[0].status, "mismatch", "dimension check catches reprint mismatch");
  console.log("✓ simple: scale safeguards (missing, from-dimension, mismatch, reprint)");
};

// ---------------------------------------------------------------------------

const denseSheet = async (dir: string) => {
  const pdfPath = path.join(dir, "dense.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_dense_fixture.py"), pdfPath]);
  const extraction = await extractPdf(pdfPath, path.join(dir, "dense_out"));
  const page = extraction.pages[0];
  assert.strictEqual(page.paper_size, "A1");
  assert.ok(page.title_block, "title block detected");
  const tb = page.title_block!;
  assert.ok(
    !page.polygons.some((p) => p.bbox[0] >= tb[0] - 1 && p.bbox[2] <= tb[2] + 1 && p.bbox[1] >= tb[1] - 1 && p.bbox[3] <= tb[3] + 1),
    "nothing inside the title block is a candidate",
  );
  assert.ok(!page.polygons.some((p) => p.area_pt2 > 0.5 * page.width_pt * page.height_pt), "border excluded");

  const byTitle = (re: RegExp) => page.views.find((v) => v.title && re.test(v.title));
  const plan = byTitle(/FLOOR PLAN/);
  const section = byTitle(/SECTION A-A/);
  const detail = byTitle(/DETAIL 1/);
  assert.ok(plan && section && detail, `plan/section/detail views found: ${page.views.map((v) => v.title).join(" | ")}`);
  assert.deepStrictEqual(
    [plan!, section!, detail!].map((v) => v.scale_candidates[0]?.ratio),
    [100, 50, 20],
    "each view has its own scale",
  );
  assert.ok(plan!.tiles.every((t) => t.width_px <= 2100 && t.height_px <= 2100), "tiles are model-sized");

  const [slab] = idsByArea(page, 240, plan!.id);
  const [voidId] = idsByArea(page, 6, plan!.id);
  const [w1] = idsByArea(page, 2.0, plan!.id);
  const [w2] = idsByArea(page, 1.6, plan!.id);
  const columns = idsByArea(page, 0.16, plan!.id);
  assert.ok(slab, "slab outline recovered from loose lines despite crossing grid lines");
  assert.ok(w1 && w2, "walls drawn as parallel line pairs recovered as faces");
  const poly = (id: string) => page.polygons.find((p) => p.id === id)!;
  assert.ok(poly(w1).hatched && poly(w2).hatched, "walls flagged as hatched");
  assert.ok(!poly(slab).hatched, "slab not flagged (hatch belongs to the walls)");
  assert.strictEqual(columns.length, 3, "three columns");
  assert.ok(voidId, "void found");
  assert.strictEqual(idsByArea(page, 30, plan!.id).length, 0, "grid cells are not shapes");
  assert.ok(page.hatch_segment_count! > 50, "hatch strokes detected");

  const wallTable = page.tables.find((t) => t.rows[0].join(" ").includes("HEIGHT"));
  const barTable = page.tables.find((t) => t.rows[0].join(" ").includes("LENGTH"));
  assert.ok(wallTable && barTable, "both schedules parsed as tables");
  assert.deepStrictEqual(wallTable!.rows[1], ["W1", "RC WALL", "200", "3000"]);
  assert.ok(!page.tables.some((t) => t.bbox[0] < plan!.bbox[2] && t.bbox[2] > plan!.bbox[0] && t.bbox[1] < plan!.bbox[3] && t.bbox[3] > plan!.bbox[1]), "plan grid is not mistaken for a table");
  const sheetCtx = buildSheetContext(page, 24000);
  assert.ok(sheetCtx.includes("W1 | RC WALL | 200 | 3000"), "tables reach the sheet context");
  assert.ok(sheetCtx.includes("SLAB REINFORCEMENT T12@200"), "notes reach the sheet context");
  console.log(`✓ dense: extraction (${page.views.length} views, ${page.polygons.length} shapes, ${page.tables.length} tables)`);

  const sectionPoly = page.polygons.find((p) => p.view_id === section!.id)!;
  const labels = label(
    page,
    {
      sheetType: "plan",
      title: "GROUND FLOOR GA",
      views: [
        { viewId: plan!.id, kind: "plan", title: "GROUND FLOOR PLAN", measure: true, scale: { ratio: 100, sourceText: "SCALE 1:100", confidence: "high" } },
        { viewId: section!.id, kind: "section", title: "SECTION A-A", measure: true, scale: { ratio: 50, sourceText: "SCALE 1:50", confidence: "high" } },
        { viewId: detail!.id, kind: "detail", title: "DETAIL 1 - BEAM B1", measure: false, scale: { ratio: 20, sourceText: "SCALE 1:20", confidence: "high" } },
      ],
      rebarSchedule: [
        { barMark: "01", diameterMm: 16, numberOfBars: 12, lengthMm: 3200, member: "C1 MAIN", elementType: "column" },
        { barMark: "02", diameterMm: 10, numberOfBars: 48, lengthMm: 1100, member: "C1 LINKS", elementType: "column" },
      ],
      tagDimensions: [
        { tag: "S1", elementType: "slab", thicknessMm: 200, depthMm: null, widthMm: null, heightMm: null, evidence: "ALL SLABS S1 200mm THICK" },
        { tag: "W1", elementType: "wall", thicknessMm: 200, depthMm: null, widthMm: null, heightMm: 3000, evidence: "W1 RC WALL 200 3000" },
        { tag: "W2", elementType: "wall", thicknessMm: 200, depthMm: null, widthMm: null, heightMm: 3000, evidence: "W2 RC WALL 200 3000" },
        { tag: "C1", elementType: "column", thicknessMm: null, depthMm: null, widthMm: null, heightMm: 3000, evidence: "C1 RC COLUMN 400x400 3000" },
      ],
      warnings: ["DO NOT SCALE note present"],
    },
    {
      [plan!.id]: {
        scaleCheck: { polygonId: slab, edge: "width", dimensionMm: 20000 },
        elements: [
          { polygonId: slab, elementType: "slab", tag: "S1", thicknessMm: null, heightMm: null, confidence: "high", evidence: "S1 (200)" },
          { polygonId: voidId, elementType: "opening", tag: null, thicknessMm: null, heightMm: null, confidence: "high", evidence: "STAIR VOID" },
          { polygonId: w1, elementType: "wall", tag: "W1", thicknessMm: null, heightMm: null, confidence: "high", evidence: "W1" },
          { polygonId: w2, elementType: "wall", tag: "W2", thicknessMm: null, heightMm: null, confidence: "high", evidence: "W2" },
          ...columns.map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: null, confidence: "high", evidence: "C1" })),
          // a section shape must not be accepted in the plan view
          { polygonId: sectionPoly.id, elementType: "slab", tag: null, thicknessMm: 200, heightMm: null, confidence: "low", evidence: null },
        ],
        meshReinforcement: [{ polygonId: slab, diameterMm: 12, spacingMm: 200, layers: 2, directions: 2, evidence: "T12@200 B1 & T1" }],
        warnings: [],
      },
    },
  );
  assert.ok(!labels.views.find((v) => v.viewId === section!.id)!.measure, "sections are never measured");
  assert.ok(!labels.elements.some((e) => e.polygonId === sectionPoly.id), "shape from another view rejected");
  assert.strictEqual(labels.tagDimensions.length, 4);
  assert.ok(buildViewContext(page, plan!, labels, 24000).includes("Tag dimensions"), "view context carries tag dimensions");

  const draft = await buildDraft(extraction, [labels], "stub-model", false);
  const dv = (id: string) => draft.pages[0].views.find((v) => v.id === id)!;
  assert.deepStrictEqual(
    [plan!, section!, detail!].map((v) => [dv(v.id).kind, dv(v.id).scale.ratio, dv(v.id).measure]),
    [["plan", 100, true], ["section", 50, false], ["detail", 20, false]],
    "draft views carry kind, own scale and measure flag",
  );
  const result = computePdfTakeoff(draft);
  assert.strictEqual(result.pageScales.length, 1, "only the plan view is measured");
  assert.strictEqual(result.pageScales[0].status, "verified", result.pageScales[0].message || "");
  const els = result.elements;
  near(els.find((e) => e.elementType === "slab")!.volumeM3, 234 * 0.2, 0.02, "slab volume (tag S1 = 200)");
  near(els.filter((e) => e.elementType === "wall").reduce((s, e) => s + e.volumeM3, 0), 3.6 * 3, 0.02, "wall volume (schedule height)");
  near(els.filter((e) => e.elementType === "column").reduce((s, e) => s + e.volumeM3, 0), 1.44, 0.01, "column volume");
  assert.ok(els.every((e) => e.dimensionSource === "schedule"), "dimensions from schedules, not defaults");
  near(result.qtoResult.qto.summary.concrete.volume_m3, 46.8 + 10.8 + 1.44, 0.03, "total concrete");
  const steel = (12 * 3.2 * barKgPerM(16) + 48 * 1.1 * barKgPerM(10) + 234 * 5 * 4 * barKgPerM(12) * 1.195) / 1000;
  near(result.qtoResult.qto.summary.steel.weight_tonnes, steel, 0.003, "total steel");
  assert.strictEqual((result.qtoResult.metadata as any).thickness_from_default, 0);
  console.log("✓ dense: quantities", JSON.stringify(result.qtoResult.qto.summary));

  // QS overrides the plan scale in review
  const edited: PdfTakeoffDraft = JSON.parse(JSON.stringify(draft));
  const pv = edited.pages[0].views.find((v) => v.id === plan!.id)!;
  pv.scale = { ...pv.scale, ratio: 100, source: "user" };
  pv.scaleCheck = null;
  assert.strictEqual(computePdfTakeoff(edited).pageScales[0].status, "verified");
  console.log("✓ dense: per-view scale, tag dimensions, review override");
};

const scaleParsing = () => {
  const r = (t: string) => parseScales(t).map((s) => [s.ratio, s.system]);
  assert.deepStrictEqual(r(`SCALE: 1/8" = 1'-0"`), [[96, "imperial"]]);
  assert.deepStrictEqual(r(`3/16"=1'-0"`), [[64, "imperial"]]);
  assert.deepStrictEqual(r(`1 1/2" = 1'-0"`), [[8, "imperial"]]);
  assert.deepStrictEqual(r(`SCALE: 1/4”=1’-0”`), [[48, "imperial"]]);
  assert.deepStrictEqual(r(`1" = 20'`), [[240, "imperial"]]);
  assert.deepStrictEqual(r(`1"=10'-0"`), [[120, "imperial"]]);
  assert.deepStrictEqual(r("SCALE 1:100 @ A1"), [[100, "metric"]]);
  assert.deepStrictEqual(r("ÉCHELLE 1/50"), [[50, "metric"]]);
  assert.deepStrictEqual(r(`#5 @ 12" O.C.`), []);
  assert.deepStrictEqual(r(`FOR 1/2" GAP`), []);
  assert.deepStrictEqual(r("1/4 POINTS"), []);
  // The AI copies the text; code computes the ratio (a wrong AI ratio is ignored).
  const s = sanitizeScale({ ratio: 8, sourceText: `SCALE: 1/8" = 1'-0"`, confidence: "high" });
  assert.strictEqual(s.ratio, 96);
  assert.strictEqual(s.system, "imperial");
  assert.strictEqual(usBarDiameterMm("#5"), 15.88);
  console.log("✓ scale text: metric + imperial, false positives rejected");
};

const imperialSheet = async (dir: string) => {
  const pdfPath = path.join(dir, "imperial.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_imperial_fixture.py"), pdfPath]);
  const extraction = await extractPdf(pdfPath, path.join(dir, "imperial_out"));
  const page = extraction.pages[0];
  const FT = 9; // pt per foot at 1/8" = 1'-0"
  const plan = page.views.find((v) => v.title === "FOUNDATION PLAN");
  const detail = page.views.find((v) => v.title === "DETAIL 1");
  assert.ok(plan && detail, `views titled from their labels: ${page.views.map((v) => v.title).join(" | ")}`);
  assert.strictEqual(page.views.length, 2, "grids, bubbles and notes do not create extra views");
  assert.deepStrictEqual([plan!.scale_candidates[0].ratio, plan!.scale_candidates[0].system], [96, "imperial"]);
  assert.ok(plan!.scale_candidates.filter((c) => c.ratio === 6).every((c) => !c.strong), "1 : 6 slope is not a scale");
  assert.strictEqual(detail!.scale_candidates[0].ratio, 16);
  const slab = page.polygons.find((p) => p.kind !== "line" && Math.abs(p.area_pt2 / (FT * FT) - 3200) < 1);
  assert.ok(slab, "slab 80' x 40' found");
  const beamLines = page.polygons.filter(
    (p) => p.kind === "line" && Math.abs((p.length_pt ?? 0) / FT - 80) < 1 && Math.abs(p.points[0][1] - p.points[1][1]) < 0.5,
  );
  assert.strictEqual(beamLines.length, 2, "both dashed edge lines of GB1 joined into runs");
  assert.ok(!page.polygons.some((p) => p.kind !== "line" && Math.abs(p.area_pt2 - Math.PI * 100) < 30), "grid bubbles are not shapes");
  console.log("✓ imperial: extraction (1:96 plan, 1:16 detail, dashed runs)");

  const labels = label(
    page,
    {
      sheetType: "plan",
      title: "FOUNDATION PLAN",
      views: [
        { viewId: plan!.id, kind: "plan", title: "FOUNDATION PLAN", measure: true, scale: { ratio: 8, sourceText: `SCALE: 1/8" = 1'-0"`, confidence: "high" } },
        { viewId: detail!.id, kind: "detail", title: "DETAIL 1", measure: false, scale: { ratio: 16, sourceText: `SCALE: 3/4" = 1'-0"`, confidence: "high" } },
      ],
      rebarSchedule: [],
      tagDimensions: [],
      warnings: [],
    },
    {
      [plan!.id]: {
        scaleCheck: { polygonId: null, edge: "width", dimensionMm: null },
        elements: [
          { polygonId: slab!.id, elementType: "slab", tag: null, thicknessMm: 203.2, heightMm: null, widthMm: null, confidence: "high", evidence: `8" THICK` },
          ...beamLines.map((l) => ({
            polygonId: l.id, elementType: "beam", tag: "GB1", thicknessMm: 609.6, heightMm: null, widthMm: 304.8, confidence: "high", evidence: `GB1 24" DEEP x 12" WIDE`,
          })),
        ],
        meshReinforcement: [],
        missedElements: ["thickened slab edge at grid 1 not outlined"],
        warnings: [],
      },
    },
  );
  assert.ok(labels.warnings.some((w) => w.includes("thickened slab edge")), "missed elements reach the QS");
  const draft = await buildDraft(extraction, [labels], "stub-model", false);
  assert.strictEqual(draft.pages[0].views.find((v) => v.id === plan!.id)!.scale.ratio, 96, "code-parsed scale wins");
  const result = computePdfTakeoff(draft);
  const els = result.elements;
  const slabEl = els.find((e) => e.elementType === "slab")!;
  near(slabEl.volumeM3 * M3_TO_CY, 79.012, 0.05, "slab CY");
  const beams = els.filter((e) => e.elementType === "beam");
  assert.strictEqual(beams.filter((b) => b.included).length, 1, "GB1 counted once");
  const beam = beams.find((b) => b.included)!;
  assert.ok(beam.note?.includes("Downstand"), "beam measured below the slab");
  near(beam.volumeM3 * M3_TO_CY, 3.951, 0.04, "GB1 downstand CY");
  const conc = result.qtoResult.boq.items.filter((i) => i.unit === "CY");
  assert.strictEqual(conc.length, 2, "BOQ in cubic yards for an imperial drawing");
  near(conc.reduce((s, i) => s + i.quantity, 0), 82.963, 0.1, "total CY");
  assert.strictEqual((result.qtoResult.metadata as any).unit_system, "imperial");
  const metric = computePdfTakeoff(draft, { unitSystem: "metric" });
  assert.ok(metric.qtoResult.boq.items.filter((i) => i.item_no.startsWith("C-")).every((i) => i.unit === "m³"), "metric override");
  console.log("✓ imperial: quantities", conc.map((i) => `${i.quantity} ${i.unit}`).join(" + "));
};


// ---------------------------------------------------------------------------
// Heights, whole-set context, AI placement, self-checks, full BOQ
// ---------------------------------------------------------------------------

const roadmapFeatures = async (dir: string) => {
  const pdfPath = path.join(dir, "fixture_r.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_fixture.py"), pdfPath]);
  const extraction = await extractPdf(pdfPath, path.join(dir, "out_r"));
  const page = extraction.pages[0];
  const v = page.views[0];
  const [slab] = idsByArea(page, 96);
  const [voidId] = idsByArea(page, 6);
  const [wall] = idsByArea(page, 1.2);
  const columns = idsByArea(page, 0.16);
  const poly = (id: string) => page.polygons.find((p) => p.id === id)!;
  const clip = v.tiles[0].clip;
  const pct = (pt: number[]) => [((pt[0] - clip[0]) / (clip[2] - clip[0])) * 100, ((pt[1] - clip[1]) / (clip[3] - clip[1])) * 100];
  const slabPts = poly(slab).points;
  const xs = slabPts.map((p) => p[0]);
  const ys = slabPts.map((p) => p[1]);
  const [x0, y0, x1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs)];
  const sheetRaw = {
    sheetType: "plan",
    title: "GROUND FLOOR SLAB",
    views: [{ viewId: v.id, kind: "plan", title: "GROUND FLOOR SLAB", measure: true, repeat: 1, scale: { ratio: 100, sourceText: "SCALE 1:100", confidence: "high" } }],
    rebarSchedule: [],
    tagDimensions: [
      { tag: "PF1", elementType: "footing", thicknessMm: 500, depthMm: null, widthMm: 1000, lengthMm: 1000, heightMm: null, count: 2, evidence: "PF1 1000x1000x500 No. 2" },
    ],
    projectData: { levels: [], storeyHeights: [], generalNotes: { slabThicknessMm: null, footingDepthMm: null, foundingDepthMm: null, blindingMm: null, concreteGrade: "N32", coverMm: null, evidence: null } },
    warnings: [],
  };
  const viewRaw = {
    scaleChecks: [
      { polygonId: slab, edge: "width", dimensionMm: 12000, evidence: "12000" },
      { polygonId: slab, edge: "height", dimensionMm: 8000, evidence: "8000" },
    ],
    storeyHeight: { heightMm: null, evidence: null },
    elements: [
      { polygonId: slab, elementType: "slab", tag: "S1", thicknessMm: 200, heightMm: null, widthMm: null, confidence: "high", evidence: "200 THK" },
      { polygonId: voidId, elementType: "opening", tag: null, thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: null },
      { polygonId: wall, elementType: "wall", tag: "W1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "W1" },
      ...columns.map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "C1" })),
    ],
    meshReinforcement: [{ polygonId: slab, diameterMm: 12, spacingMm: 200, layers: 2, directions: 2, evidence: "T12@200" }],
    missedElements: [
      // pad under the first column, size from the PF1 schedule
      { elementType: "footing", tag: "PF1", shape: "point", tile: 0, points: [pct(poly(columns[0]).centroid)], count: 1, widthMm: null, lengthMm: null, thicknessMm: null, evidence: "PF1 under C1" },
      // strip footing along the top slab edge, ends a little off the corners (snapped)
      { elementType: "footing", tag: "SF1", shape: "line", tile: 0, points: [pct([x0 + 2, y0 + 1.5]), pct([x1 - 1.5, y0 - 2])], count: 1, widthMm: 600, lengthMm: null, thicknessMm: 400, evidence: "SF1 600x400 solid line" },
      // a pier with no size anywhere
      { elementType: "footing", tag: "P9", shape: "point", tile: 0, points: [pct([x0 + 30, y0 + 30])], count: 1, widthMm: null, lengthMm: null, thicknessMm: 600, evidence: "pier P9" },
      // too many to place
      { elementType: "pile", tag: "BP1", shape: "point", tile: null, points: [], count: 24, widthMm: null, lengthMm: null, thicknessMm: null, evidence: "24 bored piles" },
      "old-style text answer",
    ],
    warnings: [],
  };
  const labels = label(page, sheetRaw, { [v.id]: viewRaw });
  assert.strictEqual(labels.placements!.length, 3, "three placeable elements");
  assert.ok(labels.warnings.some((w) => w.includes("24 x pile BP1")), "unplaceable group goes to warnings");
  assert.ok(labels.warnings.some((w) => w.includes("old-style text answer")), "older string answers still accepted");
  assert.strictEqual(labels.views[0].scaleChecks!.length, 2);

  const set = buildSetContext([{ fileName: "a.pdf", pageIndex: 0, title: null, tagDimensions: labels.tagDimensions, projectData: labels.projectData }]);
  const draft = await buildDraft(extraction, [labels], "stub-model", false, set);
  draft.fileName = "a.pdf";
  const placed = draft.pages[0].polygons.filter((p) => p.origin === "ai-placed");
  assert.strictEqual(placed.length, 3, "AI positions became geometry");
  const pf1 = draft.pages[0].elements.find((e) => e.tag === "PF1")!;
  const pf1Poly = draft.pages[0].polygons.find((p) => p.id === pf1.polygonId)!;
  near(pf1Poly.centroid[0], poly(columns[0]).centroid[0], 0.01, "pad centred on the column");
  near(pf1Poly.area_pt2 / (M100 * M100), 1.0, 0.001, "pad sized from the schedule (1 m x 1 m)");
  const sf1Poly = draft.pages[0].polygons.find((p) => p.id === draft.pages[0].elements.find((e) => e.tag === "SF1")!.polygonId)!;
  near(sf1Poly.lengthPt! / M100, 12, 0.001, "strip footing ends snapped to the slab corners");
  assert.strictEqual(draft.pages[0].elements.find((e) => e.tag === "P9")!.needs, "size");
  assert.ok(draft.pages[0].viewTagCounts, "tag counts recorded");
  console.log("✓ placement: point -> schedule-sized pad on column, line snapped, unsized marker");

  const r = computePdfTakeoff(draft);
  const by = (pred: (e: (typeof r.elements)[number]) => boolean) => r.elements.filter(pred);
  // 1. no invented heights
  const cols = by((e) => e.elementType === "column");
  assert.ok(cols.every((c) => !c.included && c.needs === "height" && c.volumeM3 === 0), "columns without height not counted");
  assert.ok(r.warnings.some((w) => w.includes("need a height")), "needs-height warning");
  assert.strictEqual((r.qtoResult.metadata as any).pdf_takeoff.needs_height, 7);
  assert.strictEqual(r.pageScales[0].status, "verified");
  assert.ok(r.pageScales[0].message!.includes("2 written dimension"), "two scale checks agree");
  const counted = r.qtoResult.qto.summary.concrete.volume_m3;
  near(counted, 18 + 0.5 + 12 * 0.6 * 0.4, 0.02, "slab + pad + strip (columns, wall and unsized pier excluded)");
  assert.ok(by((e) => e.tag === "P9")[0].needs === "size");
  assert.ok(r.warnings.some((w) => w.includes("schedule says 2 x PF1, 1 measured")), "schedule count check");
  console.log("✓ heights: default heights kept out of totals; scale checks; schedule count check");

  // heights from the AI (view) and from sections elsewhere in the set
  const withView: PdfTakeoffDraft = JSON.parse(JSON.stringify(draft));
  withView.pages[0].views[0].storeyHeight = { heightMm: 3000, evidence: "GF RL 0.000 / L1 RL 3.000" };
  const rv = computePdfTakeoff(withView);
  near(rv.qtoResult.qto.summary.concrete.volume_m3, counted + 2.88 + 3.6, 0.02, "view height applies to columns and wall");
  assert.ok(rv.elements.filter((e) => e.elementType === "column").every((c) => c.dimensionSource === "section"));
  const sections: PdfTakeoffDraft = JSON.parse(JSON.stringify(draft));
  sections.fileName = "sections.pdf";
  sections.pages[0].elements = [];
  sections.pages[0].tagDimensions = [{ tag: "W1", elementType: "wall", thicknessMm: 200, depthMm: null, widthMm: null, heightMm: 2500, evidence: "W1 2500 HIGH" }];
  sections.pages[0].projectData = sanitizeProjectData({ storeyHeights: [{ appliesTo: "column", fromLevel: "GF", toLevel: "L1", heightMm: 3000, evidence: "SECTION 1" }], generalNotes: { blindingMm: 75, foundingDepthMm: 1200 } });
  const both = recomputeFromDrafts([draft, sections], {});
  const a = both.pdfTakeoff.files[0];
  assert.ok(a.elements.filter((e) => e.elementType === "column").every((c) => c.included && c.dimensionMm === 3000), "column height from another file's section");
  assert.strictEqual(a.elements.find((e) => e.elementType === "wall")!.dimensionMm, 2500, "wall schedule from another file");
  const boqA = both.fileResults[0].qtoResult.boq.items;
  assert.ok(boqA.find((i) => i.description.startsWith("Plain concrete blinding"))!.description.includes("75 mm"), "blinding from notes of another file");
  console.log("✓ set context: heights/schedules/notes from other files apply");

  // duplicate plan in another file counted once; repeat floors
  const copy: PdfTakeoffDraft = JSON.parse(JSON.stringify(withView));
  copy.fileName = "copy.pdf";
  const dup = recomputeFromDrafts([withView, copy], {});
  near(dup.fileResults[1].qtoResult.qto.summary.concrete.volume_m3, 0, 0.001, "duplicate plan not counted twice");
  assert.ok(setContextFromDrafts([withView, copy]).excludedViews.length === 1);
  const rep: PdfTakeoffDraft = JSON.parse(JSON.stringify(withView));
  rep.pages[0].views[0].repeat = 3;
  near(computePdfTakeoff(rep).qtoResult.qto.summary.concrete.volume_m3, rv.qtoResult.qto.summary.concrete.volume_m3 * 3, 0.05, "typical floor x3");
  console.log("✓ duplicates counted once; typical floors repeated");

  // QS completes the unsized pier
  const sized: PdfTakeoffDraft = JSON.parse(JSON.stringify(withView));
  const p9 = sized.pages[0].elements.find((e) => e.tag === "P9")!;
  p9.widthMm = 800;
  p9.source = "user";
  near(computePdfTakeoff(sized).qtoResult.qto.summary.concrete.volume_m3, rv.qtoResult.qto.summary.concrete.volume_m3 + 0.8 * 0.8 * 0.6, 0.01, "pier counted once sized");

  // pad outline that is really a symbol: schedule footprint wins
  const sym: PdfTakeoffDraft = JSON.parse(JSON.stringify(withView));
  const c0 = sym.pages[0].elements.find((e) => e.polygonId === columns[0])!;
  Object.assign(c0, { elementType: "footing", tag: "PF1", heightMm: null });
  const rs = computePdfTakeoff(sym);
  const padRes = rs.elements.find((e) => e.polygonId === columns[0])!;
  near(padRes.netAreaM2, 1.0, 0.001, "0.16 m² outline replaced by the 1 m x 1 m schedule footprint");
  assert.ok(rs.warnings.some((w) => w.includes("schedule size used")));

  // 4. self-checks: disagreeing dimensions, tag counts, AI review issues
  const bad: PdfTakeoffDraft = JSON.parse(JSON.stringify(withView));
  bad.pages[0].views[0].scaleChecks = [
    { polygonId: slab, edge: "width", dimensionMm: 12000 },
    { polygonId: slab, edge: "height", dimensionMm: 16000 },
    { polygonId: wall, edge: "width", dimensionMm: 99000 },
  ];
  assert.strictEqual(resolveViewScale(bad.pages[0], bad.pages[0].views[0]).status, "mismatch", "most dimensions disagree");
  bad.pages[0].viewTagCounts = { [v.id]: { C1: 9 } };
  bad.pages[0].reviewIssues = [{ polygonId: slab, severity: "error", message: "slab overlaps the raft" }];
  const rb = computePdfTakeoff(bad);
  assert.ok(rb.warnings.some((w) => w.includes("C1 written 9 times on the plan but 6 measured")), "tag count check");
  assert.strictEqual(rb.elements.find((e) => e.polygonId === slab)!.confidence, "low", "review error lowers confidence");
  assert.ok(rb.warnings.some((w) => w.includes("AI review (error)")));
  console.log("✓ self-checks: scale dimensions, tag counts, AI review issues");

  // 5. full BOQ on the version with heights
  const items = rv.qtoResult.boq.items;
  const q = (start: string) => items.find((i) => i.description.startsWith(start))!.quantity;
  const slabPerim = polygonPerimeter(slabPts) / M100;
  near(q("Formwork to slabs"), 90 + slabPerim * 0.2, 0.05, "slab soffit + edges");
  near(q("Formwork to columns"), 6 * 1.6 * 3, 0.05, "column formwork");
  near(q("Formwork to walls"), (polygonPerimeter(poly(wall).points) / M100) * 3, 0.05, "wall formwork");
  near(q("Formwork to foundations"), 4 * 1 * 0.5 + 2 * 12 * 0.4, 0.05, "pad sides + strip sides");
  near(q("Plain concrete blinding"), (1 + 12 * 0.6) * 0.05, 0.005, "blinding 50 mm (assumed, flagged)");
  const exc = (1 + 4 * 0.3 + Math.PI * 0.09) * 0.55 + 12 * 1.2 * 0.45;
  near(q("Excavation for foundations"), exc, 0.02, "excavation with working space");
  near(q("Backfill"), exc - (0.5 + 2.88) - (8.2 * 0.05), 0.02, "backfill");
  near(q("Reinforcement in walls — PROVISIONAL"), (3.6 * DEFAULT_STEEL_RATES_KG_M3.wall) / 1000, 0.002, "provisional wall steel");
  assert.ok(!items.some((i) => i.description.startsWith("Reinforcement in slabs — PROVISIONAL")), "slab has mesh steel: no provisional line");
  near(rv.qtoResult.qto.summary.steel.weight_tonnes, (90 * 5 * 4 * barKgPerM(12) * 1.195) / 1000, 0.002, "provisional steel not in measured tonnage");
  assert.ok(computePdfTakeoff(withView, { fullBoq: false }).qtoResult.boq.items.every((i) => i.item_no.startsWith("C-") || i.item_no.startsWith("S-")));
  console.log("✓ full BOQ: formwork, blinding, excavation, backfill, provisional steel");
};

/** The whole pipeline with stub AI steps: two files read as one set, review pass on the overlay. */
const wholeSet = async (dir: string) => {
  // by default only sheets with a sign of trouble are checked again (reviewChoice.ts); here every one
  CONFIG.PDF_TAKEOFF.REVIEW_PASS = "all";
  const plan = path.join(dir, "set_plan.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_fixture.py"), plan]);
  const seen: { viewContext: string[]; reviewImage?: string; reviewTable?: string } = { viewContext: [] };
  const result = await processPdfFiles(
    [
      { buffer: fs.readFileSync(plan), originalname: "plan.pdf" } as Express.Multer.File,
      { buffer: fs.readFileSync(plan), originalname: "sections.pdf" } as Express.Multer.File,
    ],
    {},
    {},
    {
      readSheet: async (page, fileName) =>
        sanitizeSheetPass(
          fileName === "sections.pdf"
            ? {
                sheetType: "section", title: "SECTIONS", views: [{ viewId: page.views[0].id, kind: "section", title: "SECTION 1", measure: false, repeat: 1, scale: { ratio: 50, sourceText: "1:50", confidence: "high" } }],
                rebarSchedule: [], warnings: [],
                tagDimensions: [{ tag: "C1", elementType: "column", thicknessMm: null, depthMm: null, widthMm: null, lengthMm: null, heightMm: 3200, count: null, evidence: "C1 3200" }],
                projectData: { levels: [{ name: "GF", elevationMm: 0, evidence: null }, { name: "L1", elevationMm: 3200, evidence: null }], storeyHeights: [], generalNotes: {} },
              }
            : {
                sheetType: "plan", title: "GA", views: [{ viewId: page.views[0].id, kind: "plan", title: "GROUND FLOOR SLAB", measure: true, repeat: 1, scale: { ratio: 100, sourceText: "SCALE 1:100", confidence: "high" } }],
                rebarSchedule: [], tagDimensions: [], projectData: null, warnings: [],
              },
          page,
        ),
      labelViews: async (page, sheet, set) => {
        const ctx = buildViewContext(page, page.views[0], { ...sheet, elements: [], meshReinforcement: [] }, 24000, set);
        seen.viewContext.push(ctx);
        const views = sheet.views[0].measure
          ? [{
              viewId: page.views[0].id,
              ...sanitizeViewPass(
                {
                  scaleChecks: [], storeyHeight: { heightMm: null, evidence: null }, meshReinforcement: [], missedElements: [], warnings: [],
                  elements: idsByArea(page, 0.16).map((id) => ({ polygonId: id, elementType: "column", tag: "C1", thicknessMm: null, heightMm: null, widthMm: null, confidence: "high", evidence: "C1" })),
                },
                page,
                page.views[0].id,
              ),
            }]
          : [];
        return combineLabels(sheet, views);
      },
      review: async (img, table) => {
        seen.reviewImage = img;
        seen.reviewTable = table;
        assert.ok(fs.existsSync(img) && fs.statSync(img).size > 10000, "overlay image rendered");
        return [{ polygonId: null, severity: "warning", message: "check column C1 at grid B2" }];
      },
    },
  );
  assert.ok(seen.viewContext.some((c) => c.includes("Tag dimensions from other sheets") && c.includes("3200")), "view pass sees the other file's schedule");
  assert.ok(seen.viewContext.some((c) => c.includes("Levels from sections")), "view pass sees levels from another file");
  assert.ok(seen.reviewTable!.includes("column") && seen.reviewTable!.includes("3200 mm (schedule)"), "review gets the computed table");
  const plan0 = result.pdfTakeoff.files.find((f) => f.fileName === "plan.pdf")!;
  near(plan0.elements.filter((e) => e.included).reduce((s2, e) => s2 + e.volumeM3, 0), 6 * 0.16 * 3.2, 0.01, "column height from the sections file");
  assert.ok(plan0.warnings.some((w) => w.includes("AI review") && w.includes("grid B2")), "review issue reaches the QS");
  assert.strictEqual(plan0.draft.pages[0].reviewIssues!.length, 1, "review issues stored on the draft for recompute");
  console.log("✓ whole set: two files share schedules and levels; review pass on the overlay");
};

/** A schedule the software does not recognise, on a sheet where the bar reader finds nothing: the AI copies the cells, code counts. */
const copiedSchedule = async (dir: string) => {
  const pdf = path.join(dir, "copied.pdf");
  execFileSync("python3", [path.join(PY_TESTS, "make_copied_schedule_fixture.py"), pdf]);
  const file = () => [{ buffer: fs.readFileSync(pdf), originalname: "set.pdf" } as Express.Multer.File];
  const nothing = {
    readSheet: async (page: PdfPageExtraction) => sanitizeSheetPass({}, page),
    labelViews: async (_: PdfPageExtraction, sheet: ReturnType<typeof sanitizeSheetPass>) => combineLabels(sheet, []),
  };
  const without = await processPdfFiles(file(), {}, {}, nothing);
  assert.strictEqual(without.steel!.total_kg, 0);
  assert.strictEqual(without.steel!.partial, true, "the bars stay open");

  const rows = [["TYPE", "RC LENGTH", "RC WIDTH", "RC DEPTH", "BOTTOM", "BOTTOM"], ["F1", "1400", "1200", "400", "T12-200", "T12-150"], ["F2", "2000", "1800", "500", "T16-200", "T25-100"]];
  const asked: unknown[] = [];
  const r = await processPdfFiles(file(), {}, {}, { ...nothing, copySchedules: async (page, kinds) => (asked.push([page.page_number, kinds]), { tables: [{ kind: "footing", rows }] }) });
  assert.deepStrictEqual(asked, [[2, ["footing"]]]);
  // three footings 1.40 × 1.20 m: T12-200 and T12-150, each way
  near(r.steel!.total_kg, 3 * ((1.2 / 0.2) * 1.4 + (1.4 / 0.15) * 1.2) * 0.888, 0.01, "steel from the copied schedule");
  assert.ok(r.steel!.lines.every((l) => l.reason?.includes("linked by the AI")), "every line says where its row comes from");
  assert.ok(r.pdfTakeoff.files[0].warnings.some((w) => w.includes("1 schedule cell(s)")), "the invented T25-100 is refused");
  const again = recomputeFromDrafts(r.pdfTakeoff.files.map((f) => f.draft!), {});
  near(again.steel!.total_kg, r.steel!.total_kg, 1e-6, "the same after a recalculation");
  console.log("✓ schedule copied by the AI: only printed cells, counted by code");
};

/** A sheet printed at another size (fit to page): the written dimensions all say 1:110 for a stated 1:100. */
const rescaledSheet = () => {
  const PT = 25.4 / 72;
  // a 100 pt wide shape per view, dimensioned 3880.8 mm → 1:110 at 100 pt
  const view = (id: string, dim: number | null) => ({
    id, title: id, scale: { ratio: 100, source: "ai", system: "metric" }, repeat: 1,
    scaleChecks: dim ? [{ polygonId: `p-${id}`, edge: "width", dimensionMm: dim }] : [],
  });
  const poly = (id: string) => ({ id: `p-${id}`, label: id, points: [[0, 0], [100, 0], [100, 50], [0, 50]], area_pt2: 5000, bbox: [0, 0, 100, 50], centroid: [50, 25], layer: null, viewId: id });
  const page = (dims: Array<number | null>) =>
    ({ pageIndex: 0, pageNumber: 1, views: dims.map((d, i) => view(`v${i + 1}`, d)), polygons: dims.map((_, i) => poly(`v${i + 1}`)) }) as any;
  const d110 = 110 * 100 * PT;
  const two = page([d110, d110, null]);
  near(sheetPrintFactor(two), 1.1, 0.001, "two dimensions agree on x1.10");
  const s3 = resolveViewScale(two, two.views[2], sheetPrintFactor(two));
  near(s3.ratioUsed!, 110, 0.01, "a view without its own dimension is corrected like the sheet");
  const s1 = resolveViewScale(two, two.views[0], sheetPrintFactor(two));
  assert.strictEqual(s1.status, "verified", s1.message || "");
  assert.strictEqual(sheetPrintFactor(page([d110, null])), 1, "one dimension is not enough");
  assert.strictEqual(sheetPrintFactor(page([d110, 100 * 100 * PT, 100 * 100 * PT])), 1, "most dimensions confirm the stated scale");
  // the reader measured the scale on the dimension lines themselves: no shape has to be matched to a dimension
  const readScale = (agreeing: number) => {
    const p = page([null]);
    p.rebar = { views: [{ view_id: "v1", scale: { pt_per_mm: 1 / (164.8 * PT), ratio: 164.8, agreeing, stated: 100, differs: true } }] };
    return resolveViewScale(p, p.views[0]);
  };
  near(readScale(38).ratioUsed!, 164.8, 0.01, "38 dimensions outweigh the stated 1:100");
  assert.match(readScale(38).message || "", /not at the stated 1:100/);
  near(readScale(3).ratioUsed!, 100, 0.01, "three do not");
  console.log("✓ rescaled sheet: written dimensions correct the stated scale for the whole sheet");
};

const run = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_takeoff_test_"));
  try {
    scaleParsing();
    rescaledSheet();
    await simpleSheet(dir);
    await denseSheet(dir);
    await imperialSheet(dir);
    await roadmapFeatures(dir);
    await wholeSet(dir);
    await copiedSchedule(dir);
    console.log("\nAll PDF takeoff fixture tests passed.");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

run().catch((err) => {
  console.error("✗ PDF takeoff fixture test failed:\n", err);
  process.exit(1);
});
