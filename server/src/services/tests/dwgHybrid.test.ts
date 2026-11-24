/**
 * Hybrid DWG takeoff (AI reads, code measures), without calling the AI (replay mode):
 *   calculator maths, sanitiser, and end to end: synthetic DXF -> real Python parser + hybrid
 *   package -> recorded AI answers -> totals and BOQ from the hybrid takeoff.
 *
 * Run: yarn test:dwg-hybrid   (requires python3 + ezdxf + pymupdf + shapely)
 */

import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { computeAll, computeElement, kgPerM, sanitizeElement, type HybridElement, type ViewMeasures } from "../dwgHybrid/calculator";
import { pickViews, viewScore, type HybridPackage } from "../dwgHybrid";

const PY_TESTS = path.resolve(__dirname, "../../../python/dwg_parser/tests");

const el = (over: Partial<HybridElement>): HybridElement => ({
  type: "slab", tag: "", floor: "", count: 1, length_m: 0, width_m: 0, depth_m: 0, height_m: 0, area_m2: 0,
  measure: "none", measure_ref: "", measure_layer: "", deduct_m2: 0, bars: [], evidence: "", ...over,
});
const near = (a: number, b: number, tol: number, msg: string) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const calculator = () => {
  const measures = new Map<string, ViewMeasures>([
    ["P.dwg#V1", { layers: [
      { layer: "SLAB", closed_n: 1, closed_m2: 400, closed_top_m2: [400], open_m: 0 },
      { layer: "BEAM", closed_n: 0, closed_m2: 0, closed_top_m2: [], open_m: 200, lines_area_m2: 0 },
      { layer: "EDGE", closed_n: 0, closed_m2: 0, closed_top_m2: [], open_m: 80, lines_area_m2: 300 },
    ], callout_kg: 5000 }],
  ]);
  // slab: measured 400 m2 - 20 m2 openings, 0.25 thick, T12@200 x4 layers
  const slab = computeElement(el({ depth_m: 0.25, measure: "layer_area", measure_ref: "P.dwg#V1", measure_layer: "SLAB", deduct_m2: 20,
    bars: [{ role: "mesh", dia_mm: 12, count: 0, spacing_mm: 200, layers: 4 }] }), measures);
  near(slab.concrete_m3, 95, 0.01, "slab volume");
  near(slab.steel_kg, 380 * 4 * 5 * kgPerM(12) * 1.1, 1, "slab mesh");
  // outline drawn as lines: enclosed area is used
  const edge = computeElement(el({ depth_m: 0.2, measure: "layer_area", measure_ref: "P.dwg#V1", measure_layer: "EDGE" }), measures);
  near(edge.concrete_m3, 60, 0.01, "slab from linework");
  // beams drawn with two lines: half the length; 10T16 along, links R8@150
  const beam = computeElement(el({ type: "beam", width_m: 0.3, depth_m: 0.5, measure: "layer_length_half", measure_ref: "P.dwg#V1", measure_layer: "BEAM",
    bars: [{ role: "longitudinal", dia_mm: 16, count: 10, spacing_mm: 0, layers: 0 }, { role: "links", dia_mm: 8, count: 0, spacing_mm: 150, layers: 0 }] }), measures);
  near(beam.concrete_m3, 100 * 0.3 * 0.5, 0.01, "beam volume");
  const links = (Math.ceil(100000 / 150) + 1) * (2 * (0.3 + 0.5 - 0.16) + 0.2) * kgPerM(8);
  near(beam.steel_kg, 10 * 100 * kgPerM(16) * 1.08 + links, 1, "beam steel");
  // columns: 5 x 0.25 x 0.9 x 3.6 m, 20T16 + 40d lap
  const col = computeElement(el({ type: "column", count: 5, length_m: 0.9, width_m: 0.25, height_m: 3.6,
    bars: [{ role: "longitudinal", dia_mm: 16, count: 20, spacing_mm: 0, layers: 0 }] }), measures);
  near(col.concrete_m3, 5 * 0.225 * 3.6, 0.01, "column volume");
  near(col.steel_kg, 5 * 20 * (3.6 + 0.64) * kgPerM(16), 1, "column steel");
  // footings: count x L x B x T, mesh both ways
  const ft = computeElement(el({ type: "footing", count: 5, length_m: 2.65, width_m: 2.2, depth_m: 0.5,
    bars: [{ role: "mesh", dia_mm: 12, count: 0, spacing_mm: 143, layers: 2 }] }), measures);
  near(ft.concrete_m3, 5 * 2.65 * 2.2 * 0.5, 0.01, "footing volume");
  // callouts: the software's measured bars for the view, no extra lap
  const co = computeElement(el({ area_m2: 100, depth_m: 0.2, measure_ref: "P.dwg#V1", bars: [{ role: "callouts", dia_mm: 0, count: 0, spacing_mm: 0, layers: 0 }] }), measures);
  assert.strictEqual(co.steel_kg, 5000);
  // missing layer: warning, read sizes used
  const bad = computeElement(el({ depth_m: 0.2, area_m2: 50, measure: "layer_area", measure_ref: "P.dwg#V1", measure_layer: "NOPE" }), measures);
  near(bad.concrete_m3, 10, 0.01, "fallback to read area");
  assert.ok(bad.warnings.some((w) => w.includes("not found")));
  // blinding counts as plain concrete
  const { totals } = computeAll([el({ type: "blinding", count: 2, length_m: 3, width_m: 2, depth_m: 0.25 }), el({ type: "slab", area_m2: 10, depth_m: 0.2 })], measures);
  assert.deepStrictEqual(totals, { concrete_m3: 2, plain_concrete_m3: 3, steel_t: 0 });
  console.log("✓ calculator");
};

const sanitiser = () => {
  assert.strictEqual(sanitizeElement({ type: "spaceship" }), null);
  const e = sanitizeElement({ type: "column", count: -3, height_m: 999, measure: "magic", bars: [{ role: "longitudinal", dia_mm: 3 }, { role: "callouts" }, { role: "x", dia_mm: 12 }] })!;
  assert.strictEqual(e.count, 0);
  assert.strictEqual(e.height_m, 0);
  assert.strictEqual(e.measure, "none");
  assert.deepStrictEqual(e.bars.map((b) => b.role), ["callouts"]);
  console.log("✓ sanitiser");
};

const picking = () => {
  const v = (id: string, texts: string[]) => ({ id, title: id, size_m: [10, 10] as [number, number], tiles: [], tags: [], texts, layers: [] });
  const pkgs: HybridPackage[] = [{ file: "a.dwg", unit_m: 0.001, views: [
    v("V1", ["GENERAL NOTES", "1. All work to code", "2. Verify dimensions"]),
    v("V2", ["COLUMNS REINFORCEMENT TABLE", "C1 | 10T16 | R8-150"]),
    v("V3", ["A", "B"]),
  ] }];
  assert.ok(viewScore(pkgs[0].views[1]) > viewScore(pkgs[0].views[0]));
  const { read, skipped } = pickViews(pkgs, 2);
  assert.strictEqual(skipped, 1);
  assert.deepStrictEqual(read.map((r) => r.view.id), ["V1", "V2"]); // upload order kept
  // a file with a weak view still gets one slot before a strong file gets its second
  const two: HybridPackage[] = [pkgs[0], { file: "b.dwg", unit_m: 0.001, views: [v("V1", ["C1"])] }];
  const r2 = pickViews(two, 2);
  assert.deepStrictEqual(r2.read.map((r) => `${r.pkg.file}#${r.view.id}`), ["a.dwg#V2", "b.dwg#V1"]);
  console.log("✓ view picking");
};

const guard = async () => {
  const { hybridUse } = await import("../QtoService");
  // geometry found little, AI read a lot: hybrid wins (set A: 410 vs 110 m3, 36 vs 2 t)
  assert.deepStrictEqual(hybridUse({ concrete_m3: 410, steel_t: 36 }, { concrete: 110, steel: 2 }), { concrete: true, steel: true });
  // AI found only columns (schedules missing): concrete stays from the geometry, steel from the AI
  assert.deepStrictEqual(hybridUse({ concrete_m3: 31, steel_t: 11.7 }, { concrete: 172, steel: 11.2 }), { concrete: false, steel: true });
  assert.deepStrictEqual(hybridUse({ concrete_m3: 0, steel_t: 0 }, { concrete: 0, steel: 0 }), { concrete: false, steel: false });
  console.log("✓ per-material guard");
};

const endToEnd = async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dwg_hybrid_test_"));
  const replay = path.join(tmp, "replay");
  process.env.PDF_TAKEOFF_REPLAY_DIR = replay;
  try {
    const dxf = path.join(tmp, "plan.dxf");
    execFileSync("python3", ["-c", `
import sys
sys.path.insert(0, ${JSON.stringify(PY_TESTS)})
sys.path.insert(0, ${JSON.stringify(path.dirname(PY_TESTS))})
from test_dwg_review import plan
from test_rebar_annotations import new_doc
doc = new_doc()
plan(doc.modelspace(), 0)
doc.saveas(${JSON.stringify(dxf)})
`]);
    const QtoService = (await import("../QtoService")).default;
    const files = [{ originalname: "plan.dxf", buffer: fs.readFileSync(dxf) }] as Express.Multer.File[];
    const first = await QtoService.processMultipleFiles(files, {});
    assert.ok(first.hybridError?.includes("answer pending"), "first run waits for answers");
    assert.ok(!first.codeOnly, "code-only totals kept while the hybrid pass is pending");
    const reqs = fs.readdirSync(path.join(replay, "requests"));
    assert.strictEqual(reqs.length, 1, "one read call for one view");
    const req = JSON.parse(fs.readFileSync(path.join(replay, "requests", reqs[0]), "utf8"));
    assert.ok(req.images.length >= 1 && req.text.includes("plan.dxf#V1") && req.text.includes("A-FLOR"));

    fs.mkdirSync(path.join(replay, "answers"), { recursive: true });
    const slab = { type: "slab", tag: "", floor: "first", count: 1, length_m: 0, width_m: 0, depth_m: 0.2, height_m: 0, area_m2: 0,
      measure: "layer_area", measure_ref: "plan.dxf#V1", measure_layer: "A-FLOR", deduct_m2: 0,
      bars: [{ role: "mesh", dia_mm: 12, count: 0, spacing_mm: 150, layers: 2 }], evidence: "T12@150 B" };
    fs.writeFileSync(path.join(replay, "answers", reqs[0]),
      JSON.stringify({ view_kind: "floor_plan", title: "Plan", floor: "first", level_m: 3, repeats: 1, elements: [slab], missing: [], notes: "" }));
    const mergeKey = reqs[0].replace(/_read_.*$/, "_merge.json");
    fs.writeFileSync(path.join(replay, "answers", mergeKey), JSON.stringify({ elements: [slab], missing: ["beam schedule"], assumptions: [] }));

    const second = await QtoService.processMultipleFiles(files, {});
    assert.ok(second.hybrid, second.hybridError || "no hybrid result");
    near(second.totalConcrete.volume_m3, 40, 0.01, "200 m2 x 0.2 m");
    near(second.totalSteel.weight_tonnes, (200 * 2 * (1000 / 150) * kgPerM(12) * 1.1) / 1000, 0.01, "mesh steel");
    assert.ok(second.codeOnly, "code-only totals kept for comparison");
    assert.deepStrictEqual(second.hybrid!.missing, ["beam schedule"]);
    assert.ok(second.mergedBoq.items.some((i) => i.unit === "m³" && i.description.includes("suspended slabs")));
    assert.ok(second.fileResults.every((f) => !(f.qtoResult.metadata as any)?.hybrid_package), "local paths removed");
    const left = fs.readdirSync(os.tmpdir()).filter((f) => /^qto_bulk_\d+_plan(_qto\.json|\.dxf)$/.test(f));
    assert.deepStrictEqual(left, [], "parser outputs removed from the temp folder");
    console.log("✓ end to end (replay)");
  } finally {
    delete process.env.PDF_TAKEOFF_REPLAY_DIR;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

(async () => {
  calculator();
  sanitiser();
  picking();
  await guard();
  await endToEnd();
  console.log("All DWG hybrid tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
