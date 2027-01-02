/**
 * BIM model takeoff (.rvt Revit projects and .ifc models).
 *
 * python/bim_takeoff/bim_reader.py reads the model's structural elements (Revit through the
 * open-source rvt reader, so no Revit licence is needed; IFC through IfcOpenShell). Here they are
 * grouped into the hybrid calculator's element groups (same tag, floor and size), so a model and
 * its drawings are measured with the same rules: beams below the slab of their floor, tie beams
 * between the footings, slab on grade billed by area, bar weights from the same factors. No AI.
 *
 * crossCheck() then lists, per BOQ group, the model figure next to the drawing figure with the
 * variance: the comparison a QS wants when both exist.
 */

import { spawn } from "child_process";
import path from "path";
import {
  beamTagsOf,
  boqGroup,
  computeAll,
  elementLabel,
  kgPerM,
  type HybridBar,
  type HybridElement,
  type HybridLine,
  type HybridTotals,
  type ViewMeasures,
} from "../dwgHybrid/calculator";
import type { ElementType } from "../dwgHybrid/schema";
import { plansOfModel } from "../drawings/cad";
import type { Drawing } from "../drawings";

const SCRIPT = path.join(__dirname, "../../../python/bim_takeoff/bim_reader.py");
const TIMEOUT_MS = Number(process.env.BIM_TAKEOFF_TIMEOUT_MS) || 10 * 60 * 1000;

export const isModelFile = (name: string) => /\.(rvt|ifc|ifczip)$/i.test(name);

type BimCategory = ElementType | "excluded";

export interface BimBar {
  role: "mesh" | "mesh_count" | "longitudinal" | "links";
  dia_mm: number;
  count: number;
  spacing_mm: number;
  layers: number;
  source?: string;
}

export interface BimElement {
  id: string;
  ifc_type: string;
  name: string;
  type_name: string;
  mark: string;
  level: string;
  floor: string;
  x: number;
  y: number;
  z: number;
  bbox: number[];
  geometry: string;
  exact_profile: boolean;
  material: string;
  category: BimCategory;
  length: number;
  width: number;
  depth: number;
  height: number;
  area?: number;
  volume?: number;
  tag: string;
  bars: BimBar[];
  note?: string;
}

export interface BimModel {
  file: string;
  format: "rvt" | "ifc";
  source: Record<string, unknown>;
  levels: Array<{ name: string; elevation_m: number }>;
  elements: BimElement[];
  rebar?: Array<{ dia_mm: number; length_m: number; count: number }>;
  warnings: string[];
  tie_beam_clips: Record<string, { total: number; inner: number; outer: number }>;
  counts: Record<string, number>;
  /** sets of bars modelled in a Revit file: they can be counted, their sizes cannot be read */
  rebar_objects?: number;
  error?: string;
}

export interface BimTakeoff {
  file: string;
  format: "rvt" | "ifc";
  source: Record<string, unknown>;
  levels: BimModel["levels"];
  /** elements read per category */
  counts: Record<string, number>;
  lines: HybridLine[];
  totals: HybridTotals;
  /** elements left out, with why (masonry walls, a floor on top of another) */
  excluded: Array<{ tag: string; floor: string; note: string }>;
  /** groups with no reinforcement in the model */
  missing: string[];
  warnings: string[];
  /** sets of bars modelled in a Revit file whose sizes cannot be read */
  modelBars?: number;
  /** a plan of every floor, drawn from the place and size of its elements (moved to the result by QtoService) */
  drawings?: Drawing[];
}

export interface CrossCheckRow {
  item: string;
  unit: string;
  model: number;
  drawings: number;
  /** model − drawings */
  diff: number;
  /** relative to the drawings (null when the drawings have none) */
  diffPct: number | null;
}

/** Run the Python reader on one model file. */
export const readModel = (filePath: string): Promise<BimModel> =>
  new Promise((resolve, reject) => {
    const py = spawn("python3", [SCRIPT, filePath], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => py.kill("SIGKILL"), TIMEOUT_MS);
    py.stdout.on("data", (d) => (out += d.toString()));
    py.stderr.on("data", (d) => (err += d.toString()));
    py.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    py.on("close", (code) => {
      clearTimeout(timer);
      const a = out.indexOf("QTO_JSON_START");
      const b = out.indexOf("QTO_JSON_END");
      if (a < 0 || b < 0) {
        reject(new Error(`Model reader exited with code ${code}: ${err.trim().slice(-300)}`));
        return;
      }
      try {
        const payload = JSON.parse(out.slice(a + "QTO_JSON_START".length, b)) as BimModel;
        if (payload.error) reject(new Error(`Could not read the model: ${payload.error}`));
        else resolve(payload);
      } catch {
        reject(new Error("Could not parse the model reader output"));
      }
    });
  });

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Model bars → calculator bars. A footing's "10T12" (count only) becomes a mesh layer spaced over the footing. */
const toBars = (bars: BimBar[], length: number, width: number): HybridBar[] => {
  let k = 0;
  return bars.map((b) => {
    if (b.role !== "mesh_count") return { role: b.role, dia_mm: b.dia_mm, count: b.count, spacing_mm: b.spacing_mm, layers: b.layers || 1 } as HybridBar;
    // n bars along one side are spaced over the other: first set over the width, second over the length
    const span = k++ % 2 === 0 ? width : length;
    return { role: "mesh", dia_mm: b.dia_mm, count: 0, spacing_mm: span > 0 && b.count > 0 ? (span * 1000) / b.count : 0, layers: 1 } as HybridBar;
  });
};

const base = (type: ElementType, e: BimElement): HybridElement => ({
  type,
  tag: e.tag || e.mark || "",
  floor: e.floor || e.level || "",
  count: 1,
  length_m: 0,
  width_m: 0,
  depth_m: 0,
  height_m: 0,
  area_m2: 0,
  measure: "none",
  measure_ref: "",
  measure_layer: "",
  clip_layer: "",
  deduct_m2: 0,
  bars: [],
  evidence: "",
});

/**
 * Model elements → calculator element groups + the synthetic measurements the tie beam clip needs.
 * Identical members are counted (footings, columns); beams, tie beams and walls add up their lengths
 * per tag and floor; slabs add up their areas per type and floor.
 */
export const modelToElements = (model: BimModel) => {
  const ref = `${model.file}#model`;
  const measures = new Map<string, ViewMeasures>([[ref, { layers: [], callout_kg: 0 }]]);
  const groups = new Map<string, { el: HybridElement; ids: string[]; geometry: Set<string>; volume: number; exact: boolean }>();
  const add = (key: string, make: () => HybridElement, e: BimElement, update: (el: HybridElement) => void) => {
    let g = groups.get(key);
    if (!g) {
      g = { el: make(), ids: [], geometry: new Set(), volume: 0, exact: true };
      g.el.count = 0;
      groups.set(key, g);
    }
    update(g.el);
    g.ids.push(e.id);
    g.geometry.add(e.geometry);
    g.volume += e.volume || 0;
    g.exact = g.exact && !!e.volume;
  };
  const excluded: BimTakeoff["excluded"] = [];
  const cm = (v: number) => Math.round(v * 100);

  for (const e of model.elements) {
    const c = e.category;
    if (c === "excluded") {
      excluded.push({ tag: e.tag || e.name, floor: e.floor, note: e.note || "not measured" });
      continue;
    }
    if (c === "footing" || c === "blinding" || c === "combined_footing" || c === "raft" || c === "strip_footing") {
      const key = `${c}|${e.tag}|${cm(e.length)}x${cm(e.width)}x${cm(e.depth)}`;
      add(key, () => ({ ...base(c, e), length_m: r3(e.length), width_m: r3(e.width), depth_m: r3(e.depth), bars: toBars(e.bars, e.length, e.width) }), e, (el) => (el.count += 1));
    } else if (c === "column") {
      const key = `column|${e.tag}|${cm(e.length)}x${cm(e.width)}|${Math.round(e.height * 20)}|${e.floor}`;
      add(key, () => ({ ...base("column", e), length_m: r3(e.length), width_m: r3(e.width), height_m: r3(e.height), bars: toBars(e.bars, e.length, e.width) }), e, (el) => (el.count += 1));
    } else if (c === "beam" || c === "tie_beam") {
      const key = `${c}|${e.tag}|${e.floor}|${cm(e.width)}x${cm(e.depth)}`;
      add(key, () => ({ ...base(c, e), width_m: r3(e.width), depth_m: r3(e.depth), bars: toBars(e.bars, 0, 0) }), e, (el) => {
        el.count = 1;
        el.length_m = r3(el.length_m + e.length);
      });
    } else if (c === "wall" || c === "core_wall") {
      const key = `${c}|${e.tag}|${e.floor}|${cm(e.width)}|${cm(e.height)}`;
      add(key, () => ({ ...base(c, e), width_m: r3(e.width), height_m: r3(e.height), bars: toBars(e.bars, 0, 0) }), e, (el) => {
        el.count = 1;
        el.length_m = r3(el.length_m + e.length);
      });
    } else if (c === "slab" || c === "slab_on_grade" || c === "drop_panel") {
      const key = `${c}|${e.tag}|${e.floor}|${cm(e.depth)}`;
      add(key, () => ({ ...base(c, e), depth_m: r3(e.depth), bars: toBars(e.bars, e.length, e.width) }), e, (el) => {
        el.count = 1;
        el.area_m2 = r3(el.area_m2 + (e.area || e.length * e.width));
      });
    } else {
      const key = `${c}|${e.tag}|${e.floor}`;
      add(key, () => ({ ...base(c as ElementType, e), length_m: r3(e.length), width_m: r3(e.width), depth_m: r3(e.depth || e.height) }), e, (el) => (el.count += 1));
    }
  }

  // tie beams: measured between the footings like the drawing takeoff (plan geometry from the model)
  for (const g of groups.values()) {
    const el = g.el;
    if (el.type !== "tie_beam") continue;
    const clip = model.tie_beam_clips?.[el.tag || "TB"];
    if (!clip || !clip.total) continue;
    const layer = `tie beams ${el.tag}`;
    measures.get(ref)!.layers.push({
      layer, closed_n: 0, closed_m2: 0, closed_top_m2: [], open_m: clip.total,
      outside: [{ layer: "footings", inner_m: clip.inner, outer_m: clip.outer }],
    });
    Object.assign(el, { measure: "layer_length", measure_ref: ref, measure_layer: layer, clip_layer: "footings" });
  }

  const elements: HybridElement[] = [];
  for (const g of groups.values()) {
    const el = g.el;
    // an IFC with real geometry gives exact volumes; a Revit file read from bounding boxes does not
    if (g.exact && g.volume > 0 && el.type !== "tie_beam") el.model_volume_m3 = r3(g.volume);
    const src = [...g.geometry].join(", ");
    el.evidence = `${g.ids.length} model element(s)${src ? ` (${src})` : ""}`;
    elements.push(el);
  }
  return { elements, measures, excluded };
};

/** Read one model and compute its takeoff. */
export const runBimTakeoff = async (filePath: string, fileName = path.basename(filePath)): Promise<BimTakeoff> => {
  const model = await readModel(filePath);
  model.file = fileName;
  const takeoff = takeoffFromModel(model);
  return { ...takeoff, drawings: plansOfModel(model.file, model.elements, takeoff.lines) };
};

export const takeoffFromModel = (model: BimModel): BimTakeoff => {
  const { elements, measures, excluded } = modelToElements(model);
  const { lines, totals } = computeAll(elements, measures);
  const warnings = [...(model.warnings || [])];
  const bboxSlabs = model.elements.filter((e) => (e.category === "slab" || e.category === "slab_on_grade") && !e.exact_profile && !e.volume);
  if (bboxSlabs.length) {
    warnings.push(
      `${bboxSlabs.length} slab(s) measured from their bounding box (this model's slab outlines could not be read): ` +
        "exact for rectangular slabs, an upper bound for L-shaped or cut ones. Compare with the drawings.",
    );
    for (const l of lines) if (l.type === "slab" || l.type === "slab_on_grade") l.warnings.push("area from the model's bounding box: an upper bound for an L-shaped or cut slab");
  }
  // bars modelled as reinforcement objects (IFC): their own line
  const rebarKg = (model.rebar || []).reduce((s, b) => s + b.count * b.length_m * kgPerM(b.dia_mm), 0);
  if (rebarKg > 0) {
    lines.push({
      type: "other", tag: "", floor: "", description: "Reinforcement modelled as bars", plain: false, concrete_m3: 0, area_m2: 0, depth_m: 0,
      steel_kg: Math.round(rebarKg), basis: `${model.rebar!.length} bars from the model`, evidence: "", warnings: [],
    });
    totals.steel_t = r2(totals.steel_t + rebarKg / 1000);
  }
  const missing = [...new Set(lines.filter((l) => !l.plain && l.concrete_m3 > 0 && l.steel_kg === 0 && l.type !== "slab_on_grade").map((l) => `${elementLabel(l.type)}: no reinforcement in the model`))];
  return {
    file: model.file,
    format: model.format,
    source: model.source,
    levels: model.levels,
    counts: model.counts,
    lines,
    totals,
    excluded,
    missing,
    warnings,
    ...(model.rebar_objects ? { modelBars: model.rebar_objects } : {}),
  };
};

/** Per BOQ group: concrete (m³; slab on grade in m²) and steel (t), model next to drawings. */
export const crossCheck = (model: HybridLine[], drawings: HybridLine[]): CrossCheckRow[] => {
  const sum = (lines: HybridLine[]) => {
    const tags = beamTagsOf(lines);
    const m = new Map<string, { unit: string; v: number }>();
    const steel = new Map<string, number>();
    for (const l of lines) {
      const g = boqGroup(l, tags);
      const sog = l.type === "slab_on_grade";
      const cur = m.get(g) || { unit: sog ? "m²" : "m³", v: 0 };
      cur.v += sog ? l.area_m2 : l.concrete_m3;
      m.set(g, cur);
      if (l.steel_kg) steel.set(g, (steel.get(g) || 0) + l.steel_kg / 1000);
    }
    return { m, steel };
  };
  const a = sum(model);
  const b = sum(drawings);
  const rows: CrossCheckRow[] = [];
  const row = (item: string, unit: string, mv: number, dv: number) => {
    if (!mv && !dv) return;
    rows.push({ item, unit, model: r2(mv), drawings: r2(dv), diff: r2(mv - dv), diffPct: dv ? Math.round(((mv - dv) / dv) * 1000) / 10 : null });
  };
  const concreteKeys = [...new Set([...b.m.keys(), ...a.m.keys()])];
  for (const k of concreteKeys) row(k, (a.m.get(k) || b.m.get(k))!.unit, a.m.get(k)?.v || 0, b.m.get(k)?.v || 0);
  const steelKeys = [...new Set([...b.steel.keys(), ...a.steel.keys()])];
  for (const k of steelKeys) row(`Reinforcement: ${k.toLowerCase()}`, "t", a.steel.get(k) || 0, b.steel.get(k) || 0);
  const rc = (lines: HybridLine[]) => lines.filter((l) => !l.plain && l.type !== "slab_on_grade").reduce((s, l) => s + l.concrete_m3, 0);
  row("Total reinforced concrete (slab on grade apart)", "m³", rc(model), rc(drawings));
  row("Total steel", "t", model.reduce((s, l) => s + l.steel_kg, 0) / 1000, drawings.reduce((s, l) => s + l.steel_kg, 0) / 1000);
  return rows;
};
