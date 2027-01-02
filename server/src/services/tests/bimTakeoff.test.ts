/**
 * BIM model takeoff (.rvt / .ifc): grouping model elements into the calculator's element groups,
 * tie beams between footings, slab bounding-box warnings, model-only BOQ groups, the cross-check
 * against the drawings, and end to end on a generated IFC model (real Python reader).
 *
 * Run: yarn test:bim-takeoff   (requires python3 + ifcopenshell + shapely; rvt for .rvt files)
 */

import AdmZip from "adm-zip";
import assert from "assert";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { crossCheck, isModelFile, runBimTakeoff, takeoffFromModel, type BimElement, type BimModel } from "../bimTakeoff";
import { computeAll, kgPerM, type HybridElement } from "../dwgHybrid/calculator";

const PY = path.resolve(__dirname, "../../../python/bim_takeoff/tests");
const near = (a: number, b: number, tol: number, msg: string) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const e = (over: Partial<BimElement>): BimElement => ({
  id: Math.random().toString(36).slice(2), ifc_type: "", name: "", type_name: "", mark: "", level: "00", floor: "00 FOUNDATION",
  x: 0, y: 0, z: 0, bbox: [1, 1, 1], geometry: "bbox", exact_profile: false, material: "", category: "footing",
  length: 1, width: 1, depth: 0.5, height: 0, tag: "", bars: [], ...over,
});

/** A Revit-like model read from bounding boxes (like a Revit 2020 file). */
const revitLike = (): BimModel => ({
  file: "villa.rvt", format: "rvt", source: { revit_version: 2020 }, levels: [], warnings: [], counts: {},
  tie_beam_clips: { TB1: { total: 12, inner: 8, outer: 7.2 } },
  elements: [
    ...[0, 6, 12].map((x) => e({ x, tag: "F1", category: "footing", length: 2, width: 2, depth: 0.5, bars: [{ role: "mesh_count", dia_mm: 12, count: 10, spacing_mm: 0, layers: 1 }, { role: "mesh_count", dia_mm: 12, count: 10, spacing_mm: 0, layers: 1 }] })),
    ...[0, 6, 12].map((x) => e({ x, tag: "F1", category: "blinding", length: 2.4, width: 2.4, depth: 0.1 })),
    e({ tag: "TB1", category: "tie_beam", length: 6, width: 0.3, depth: 0.6, bars: [{ role: "longitudinal", dia_mm: 16, count: 8, spacing_mm: 0, layers: 0 }] }),
    e({ tag: "TB1", category: "tie_beam", length: 6, width: 0.3, depth: 0.6, bars: [{ role: "longitudinal", dia_mm: 16, count: 8, spacing_mm: 0, layers: 0 }] }),
    ...[0, 6, 12].map((x) => e({ x, tag: "C1", category: "column", length: 0.5, width: 0.3, depth: 0, height: 6 })),
    e({ tag: "S220", category: "slab", floor: "02 FIRST", length: 12, width: 6, depth: 0.22, area: 72 }),
    e({ tag: "B1", category: "beam", floor: "02 FIRST", length: 12, width: 0.25, depth: 0.7 }),
    e({ tag: "parapet", category: "wall", floor: "03 ROOF", length: 30, width: 0.2, height: 0.6 }),
    e({ tag: "CMU-250", category: "excluded", note: "not concrete (masonry/partition): not measured" }),
  ],
});

const grouping = () => {
  const t = takeoffFromModel(revitLike());
  const by = (type: string, tag?: string) => t.lines.find((l) => l.type === type && (!tag || l.tag === tag))!;
  near(by("footing").concrete_m3, 3 * 2 * 2 * 0.5, 0.006, "3 identical footings counted");
  // "10T12" each way on a 2 m footing = 10 bars of 2 m each way (+ mesh lap)
  near(by("footing").steel_kg, Math.round(3 * 2 * 10 * 2 * kgPerM(12) * 1.1), 1, "footing bars from counts");
  near(by("blinding").concrete_m3, 3 * 2.4 * 2.4 * 0.1, 0.006, "plain concrete under footings");
  // tie beams: 8 m between footings at full depth, 4 m inside them above the 0.5 m footing only
  near(by("tie_beam").concrete_m3, 8 * 0.3 * 0.6 + 4 * 0.3 * 0.1, 0.006, "tie beams between footings");
  near(by("column").concrete_m3, 3 * 0.15 * 6, 0.006, "columns");
  near(by("beam").concrete_m3, 12 * 0.25 * (0.7 - 0.22), 0.006, "beam below the slab");
  near(by("wall", "parapet").concrete_m3, 30 * 0.2 * 0.6, 0.006, "parapet along its length");
  assert.ok(t.warnings.some((w) => /bounding box/.test(w)), "slab areas from boxes are flagged");
  assert.ok(by("slab").warnings.some((w) => /upper bound/.test(w)));
  assert.deepStrictEqual(t.excluded, [{ tag: "CMU-250", floor: "00 FOUNDATION", note: "not concrete (masonry/partition): not measured" }]);
  assert.ok(t.missing.some((m) => /Columns: no reinforcement/.test(m)));
  assert.ok(isModelFile("A.RVT") && isModelFile("b.ifc") && !isModelFile("c.dwg"));
  console.log("✓ model elements grouped and measured with the drawing rules");
};

const crossChecking = () => {
  const model = takeoffFromModel(revitLike()).lines;
  const drawingEls: HybridElement[] = [
    { type: "footing", tag: "F1", floor: "", count: 3, length_m: 2, width_m: 2, depth_m: 0.5, height_m: 0, area_m2: 0, measure: "none", measure_ref: "", measure_layer: "", clip_layer: "", deduct_m2: 0, bars: [], evidence: "" },
    { type: "column", tag: "C1", floor: "", count: 3, length_m: 0.5, width_m: 0.3, depth_m: 0, height_m: 5, area_m2: 0, measure: "none", measure_ref: "", measure_layer: "", clip_layer: "", deduct_m2: 0, bars: [], evidence: "" },
  ];
  const rows = crossCheck(model, computeAll(drawingEls, new Map()).lines);
  const row = (item: string) => rows.find((r) => r.item === item)!;
  assert.deepStrictEqual([row("Isolated footings").model, row("Isolated footings").drawings, row("Isolated footings").diffPct], [6, 6, 0]);
  assert.strictEqual(row("Columns").diffPct, 20, "model 6 m vs drawings 5 m columns");
  assert.strictEqual(row("Parapet walls").diffPct, null, "model only");
  assert.ok(rows.some((r) => r.item.startsWith("Total reinforced concrete")));
  console.log("✓ cross-check: model next to drawings with the variance");
};

const endToEnd = async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bim_test_"));
  try {
    const ifc = path.join(tmp, "villa.ifc");
    execFileSync("python3", [path.join(PY, "make_ifc.py"), ifc]);
    const t = await runBimTakeoff(ifc);
    const by = (type: string) => t.lines.filter((l) => l.type === type);
    near(by("footing").reduce((s, l) => s + l.concrete_m3, 0), 8, 0.01, "4 footings 2 x 2 x 0.5 from the model geometry");
    near(by("slab")[0].concrete_m3, 4.8, 0.01, "L-shaped slab: exact area from the model, not its box");
    near(by("tie_beam")[0].concrete_m3, 4 * 0.3 * 0.6 + 2 * 0.3 * 0.1, 0.01, "tie beam between the footings");
    near(by("column").reduce((s, l) => s + l.concrete_m3, 0), 3.6, 0.01, "columns");
    assert.ok(t.lines.some((l) => l.type === "wall" && /parapet/i.test(l.tag)), "parapet read");
    assert.strictEqual(t.excluded.length, 1, "block wall left out");
    assert.ok(!t.warnings.some((w) => /bounding box/.test(w)), "IFC geometry: no box warning");

    // through the upload: a model alone is the takeoff, with a BOQ
    const QtoService = await import("../QtoService");
    const alone = await QtoService.processMultipleFiles([{ originalname: "villa.ifc", buffer: fs.readFileSync(ifc) } as Express.Multer.File], {});
    assert.strictEqual(alone.bim?.length, 1);
    near(alone.totalConcrete.volume_m3, t.totals.concrete_m3, 0.01, "totals from the model");
    assert.ok(alone.mergedBoq.items.some((i) => /parapet walls/.test(i.description)));
    assert.ok(alone.mergedBoq.items.some((i) => /blinding\) under footings/.test(i.description)));
    assert.strictEqual(alone.fileResults[0].qtoResult.metadata?.source, "bim");
    console.log("✓ end to end: generated IFC → model takeoff → BOQ");

    // a rebar schedule with the model: its steel replaces the steel of the groups it covers
    const csv = "Partition,Mark,Quantity,Bar Diameter,Bar Length,NUMBERS OF RFT\nCOLS,C1,8,16,3.5,4\n";
    const withSchedule = await QtoService.processMultipleFiles(
      [
        { originalname: "villa.ifc", buffer: fs.readFileSync(ifc) },
        { originalname: "حصر حديد اعمدة الارضي.csv", buffer: Buffer.from(csv) },
      ] as Express.Multer.File[],
      {},
    );
    const colKg = 8 * 3.5 * 4 * kgPerM(16);
    const colItem = withSchedule.mergedBoq.items.find((i) => i.description === "Reinforcement steel: columns");
    assert.ok(colItem && /rebar schedules/.test(colItem.notes), "column steel from the schedule");
    near(colItem!.quantity, colKg / 1000, 0.01, "schedule weight");
    assert.strictEqual(withSchedule.rebarSchedules?.schedules[0].file, "حصر حديد اعمدة الارضي.csv", "uploaded name kept");
    assert.strictEqual(withSchedule.rebarSchedules?.lines[0].floor, "Ground floor");
    assert.ok(withSchedule.steelGaps?.some((g) => g.group !== "Columns" && !g.floors.length), "elements without bars are named");
    assert.ok(!withSchedule.steelGaps?.some((g) => g.group === "Columns"), "the scheduled columns have theirs");
    console.log("✓ end to end: model + rebar schedule → steel from the schedule");

    const zip = new AdmZip();
    zip.addFile("bars/columns ground.csv", Buffer.from(csv));
    const zipped = await QtoService.processZipFile({ originalname: "bars.zip", buffer: zip.toBuffer() } as Express.Multer.File, {});
    near(zipped.totalSteel.weight_tonnes, colKg / 1000, 0.01, "a ZIP with bar schedules only");
    console.log("✓ end to end: ZIP of rebar schedules");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

(async () => {
  grouping();
  crossChecking();
  await endToEnd();
  console.log("All BIM takeoff tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
