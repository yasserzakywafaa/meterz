/**
 * Hybrid DWG takeoff: the deterministic part. Takes the elements the AI read (sizes, counts, bars,
 * which layer to measure) and the layer measurements from the CAD geometry, and computes concrete
 * volumes and reinforcement weights. No AI here; every line says how it was computed.
 */

import { BAR_ROLES, ELEMENT_TYPES, MEASURES, type BarRole, type ElementType, type Measure } from "./schema";

export interface LayerOutside {
  /** the layer whose outlines cut the linework */
  layer: string;
  /** linework length outside the outer outlines (e.g. outside the plain concrete under footings) */
  outer_m: number;
  /** linework length outside the innermost outlines (e.g. outside the RC footings) */
  inner_m: number;
}

export interface LayerMeasure {
  layer: string;
  closed_n: number;
  closed_m2: number;
  closed_top_m2: number[];
  open_m: number;
  /** area enclosed by loose lines on the layer (outlines not drawn as closed polylines) */
  lines_area_m2?: number;
  /** outlines its loose lines form once gaps hidden under crossing members are bridged */
  outline_n?: number;
  outline_m2?: number;
  /** the innermost of those outlines: RC footings inside their plain concrete, panels between beams */
  inner_m2?: number;
  /** its linework length outside the outlines of other layers */
  outside?: LayerOutside[];
}

/** What the software measured in one view: per-layer geometry and the bars read from callouts. */
export interface ViewMeasures {
  layers: LayerMeasure[];
  callout_kg: number;
}

export interface HybridBar {
  role: BarRole;
  dia_mm: number;
  count: number;
  spacing_mm: number;
  layers: number;
}

export interface HybridElement {
  type: ElementType;
  tag: string;
  floor: string;
  count: number;
  length_m: number;
  width_m: number;
  depth_m: number;
  height_m: number;
  area_m2: number;
  measure: Measure;
  measure_ref: string;
  measure_layer: string;
  /** with a length measure: the layer whose outlines cut the linework (footings for tie beams) */
  clip_layer: string;
  deduct_m2: number;
  bars: HybridBar[];
  evidence: string;
  /** volume of the whole group from a BIM model's geometry (m³): used instead of the sizes when given */
  model_volume_m3?: number;
}

export interface HybridLine {
  type: ElementType;
  tag: string;
  floor: string;
  description: string;
  plain: boolean;
  concrete_m3: number;
  /** plan area of the group (m²): what a slab on grade is billed by */
  area_m2: number;
  /** thickness / depth used (m) */
  depth_m: number;
  steel_kg: number;
  basis: string;
  evidence: string;
  warnings: string[];
  /** the view and layer it was measured on, to show it there */
  on?: { ref: string; layer: string };
}

export interface HybridTotals {
  /** all reinforced concrete, slab on grade included */
  concrete_m3: number;
  plain_concrete_m3: number;
  steel_t: number;
  /** slab on grade: billed by area; its volume is part of concrete_m3 */
  slab_on_grade_m2?: number;
  slab_on_grade_m3?: number;
}

/** What one element needs to know about the others. */
export interface CalcContext {
  /** slab thickness (m) per floor (floorKey): beam volumes are measured below the slab */
  slabDepth: Map<string, number>;
  /** depth (m) of the footings: a tie beam inside a footing counts only above it */
  footingDepth: number;
}

const EMPTY_CONTEXT: CalcContext = { slabDepth: new Map(), footingDepth: 0 };

/** "First Floor", "1st floor slab", "FIRST" → "first". */
export const floorKey = (s: string): string => {
  const ORD: Record<string, string> = { "1st": "first", "2nd": "second", "3rd": "third", "4th": "fourth", "5th": "fifth", gf: "ground", ff: "first" };
  const STOP = new Set(["floor", "level", "slab", "slabs", "plan", "framing", "the", "toc", "tos", "ffl", "fl", "lvl"]);
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => ORD[w] || w)
    .join(" ");
};

/** Steel factors; the defaults match common practice and can be tuned per project later. */
export const FACTORS = {
  /** extra on mesh for laps and anchorage */
  meshLap: 0.1,
  /** extra on beam main bars for laps and anchorage */
  beamLap: 0.08,
  /** column/wall bars: lap per storey, in bar diameters */
  lapDiameters: 40,
  /** concrete cover used for link perimeters (m) */
  cover: 0.04,
  /** hooks per link (m) */
  linkHooks: 0.2,
} as const;

/** kg per metre of a bar of diameter d mm (steel density 7850 kg/m3). */
export const kgPerM = (d: number) => (d * d) / 162.2;

const num = (v: unknown, lo = 0, hi = 1e6): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : 0;
};
const txt = (v: unknown, max = 160): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Clamp what the model returned into a valid element (bad values become 0 / ""). */
export const sanitizeElement = (raw: unknown): HybridElement | null => {
  const e = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const type = (ELEMENT_TYPES as readonly string[]).includes(e.type) ? (e.type as ElementType) : null;
  if (!type) return null;
  const bars: HybridBar[] = (Array.isArray(e.bars) ? e.bars : [])
    .map((b: any) => ({
      role: (BAR_ROLES as readonly string[]).includes(b?.role) ? (b.role as BarRole) : null,
      dia_mm: num(b?.dia_mm, 0, 60),
      count: num(b?.count, 0, 500),
      spacing_mm: num(b?.spacing_mm, 0, 1000),
      layers: num(b?.layers, 0, 8),
    }))
    .filter((b: any): b is HybridBar => !!b.role && (b.role === "callouts" || b.dia_mm >= 6))
    .slice(0, 12);
  return {
    type,
    tag: txt(e.tag, 40),
    floor: txt(e.floor, 40),
    count: Math.round(num(e.count, 0, 5000)),
    length_m: num(e.length_m, 0, 1000),
    width_m: num(e.width_m, 0, 1000),
    depth_m: num(e.depth_m, 0, 20),
    height_m: num(e.height_m, 0, 50),
    area_m2: num(e.area_m2, 0, 1e6),
    measure: (MEASURES as readonly string[]).includes(e.measure) ? (e.measure as Measure) : "none",
    measure_ref: txt(e.measure_ref, 200),
    measure_layer: txt(e.measure_layer, 200),
    clip_layer: txt(e.clip_layer, 200),
    deduct_m2: num(e.deduct_m2, 0, 1e6),
    bars,
    evidence: txt(e.evidence),
  };
};

const VERTICAL: ElementType[] = ["column", "wall", "core_wall"];
const LINEAR: ElementType[] = ["tie_beam", "beam", "strip_footing"];
const PLAIN: ElementType[] = ["blinding"];

const LABEL: Record<ElementType, string> = {
  footing: "Isolated footings",
  combined_footing: "Combined footings",
  strip_footing: "Strip footings",
  raft: "Raft",
  blinding: "Plain concrete (blinding)",
  tie_beam: "Tie beams",
  slab_on_grade: "Slab on grade",
  slab: "Suspended slabs",
  drop_panel: "Drop panels",
  beam: "Beams",
  column: "Columns",
  wall: "Walls",
  core_wall: "Core walls",
  stair: "Stairs",
  other: "Other concrete",
};

export const elementLabel = (t: ElementType) => LABEL[t];

/** Tags of the members a plain concrete strip can sit under. */
export const beamTagsOf = (lines: Array<Pick<HybridLine, "type" | "tag">>) =>
  new Set(lines.filter((l) => ["tie_beam", "beam", "strip_footing"].includes(l.type) && l.tag).map((l) => l.tag));

/**
 * The BOQ group of a line: its element type, with plain concrete billed apart under footings and
 * under tie beams (a strip tagged like a beam), and parapets apart from walls.
 */
export const boqGroup = (l: Pick<HybridLine, "type" | "tag">, beamTags: Set<string>): string => {
  if (l.type === "blinding") return `${LABEL.blinding} under ${beamTags.has(l.tag) ? "tie beams" : "footings"}`;
  if (l.type === "wall" && /parapet|parpt|upstand/i.test(l.tag)) return "Parapet walls";
  return LABEL[l.type];
};

/**
 * One element → concrete and steel. `measures` maps measure_ref ("file#view") to that view's
 * layer measurements.
 */
export const computeElement = (el: HybridElement, measures: Map<string, ViewMeasures>, ctx: CalcContext = EMPTY_CONTEXT): HybridLine => {
  const warnings: string[] = [];
  const n = el.count || 1;
  let planArea = 0; // per member (m2), for slabs/rafts/footings
  let run = 0; // per member (m), for bars along the member
  let vol = 0;
  let basis = "";
  let depthUsed = el.depth_m;

  const isLength = el.measure === "layer_length" || el.measure === "layer_length_half";
  let measured: number | null = null;
  let inside = 0; // length inside the clip outlines (m), counted above the footing only
  let lengthNote = "";
  let areaNote = "";
  if (el.measure !== "none") {
    const row = measures.get(el.measure_ref)?.layers.find((l) => l.layer === el.measure_layer);
    if (!row) warnings.push(`layer "${el.measure_layer}" not found in ${el.measure_ref || "?"}: used the read sizes`);
    else if (el.measure === "layer_area") {
      const gross = row.closed_m2 || row.lines_area_m2 || 0;
      // a slab on grade measured on the ground beam linework: the panels between the beams
      if (el.type === "slab_on_grade" && !row.closed_m2 && row.inner_m2 && row.inner_m2 < gross - 0.01) {
        measured = row.inner_m2;
        areaNote = ` between the beams (${r2(gross)} m² gross)`;
      } else measured = gross;
    } else {
      const half = el.measure === "layer_length_half" ? 0.5 : 1;
      let len = row.open_m;
      if (el.clip_layer) {
        const o = row.outside?.find((x) => x.layer === el.clip_layer);
        if (!o) warnings.push(`no outlines on "${el.clip_layer}" cut "${el.measure_layer}": measured the full length`);
        else {
          // blinding stops at the plain concrete under the footings; members at the footing / column faces
          len = el.type === "blinding" ? o.outer_m : o.inner_m;
          inside = Math.max(0, row.open_m - o.inner_m) * half;
          lengthNote = ` between ${el.clip_layer} outlines`;
        }
      }
      measured = len * half;
    }
    if (measured === 0) {
      warnings.push(`nothing measured on "${el.measure_layer}": used the read sizes`);
      measured = null;
      inside = 0;
    }
  }

  if (VERTICAL.includes(el.type) && !(isLength && measured != null)) {
    const section = el.length_m * el.width_m;
    run = el.height_m;
    vol = n * section * el.height_m;
    basis = `${n} × ${r2(el.length_m)} × ${r2(el.width_m)} m × ${r2(el.height_m)} m high`;
    if (!el.height_m) warnings.push("no height read");
  } else if (VERTICAL.includes(el.type)) {
    // a wall or parapet measured along its linework: length × thickness × height
    const len = measured as number;
    run = el.height_m;
    planArea = len * el.width_m;
    vol = n * len * el.width_m * el.height_m;
    basis = `${n > 1 ? `${n} × ` : ""}${r2(len)} m (measured${lengthNote}) × ${r2(el.width_m)} m thick × ${r2(el.height_m)} m high`;
    if (!el.height_m) warnings.push("no height read");
    if (!el.width_m) warnings.push("no thickness read");
  } else if (LINEAR.includes(el.type) || (isLength && measured != null)) {
    // beams, tie beams, strip footings, and blinding strips measured along linework
    const len = measured != null && isLength ? measured : el.length_m;
    let depthNote = "";
    if (el.type === "beam") {
      const slab = ctx.slabDepth.get(floorKey(el.floor)) || 0;
      if (slab > 0 && el.depth_m > slab) {
        depthUsed = el.depth_m - slab;
        depthNote = ` (${r2(el.depth_m)} − ${r2(slab)} slab)`;
      }
    }
    run = len + inside;
    planArea = len * el.width_m;
    vol = n * len * el.width_m * depthUsed;
    basis = `${n > 1 ? `${n} × ` : ""}${r2(len)} m${measured != null && isLength ? ` (measured${lengthNote})` : ""} × ${r2(el.width_m)} × ${r2(depthUsed)} m${depthNote}`;
    if (inside > 0 && el.type === "tie_beam") {
      // inside a footing the tie beam's lower part is footing concrete: count only the part above it
      const above = Math.max(0, el.depth_m - ctx.footingDepth);
      if (above > 0) {
        vol += n * inside * el.width_m * above;
        basis += ` + ${r2(inside)} m inside footings × ${r2(el.width_m)} × ${r2(above)} m above the footing`;
      }
    }
  } else {
    // area elements: slabs, rafts, footings, blinding, drop panels, stairs
    let area: number;
    let src: string;
    if (measured != null && el.measure === "layer_area") {
      area = Math.max(0, measured - el.deduct_m2);
      src = `${r2(measured)} m² measured${areaNote}${el.deduct_m2 ? ` − ${r2(el.deduct_m2)} m² openings` : ""}`;
    } else if (el.area_m2) {
      area = Math.max(0, el.area_m2 - el.deduct_m2);
      src = `${r2(area)} m² read`;
    } else {
      area = el.length_m * el.width_m;
      src = `${r2(el.length_m)} × ${r2(el.width_m)} m`;
    }
    planArea = area;
    run = el.length_m;
    vol = n * area * el.depth_m;
    basis = `${n > 1 ? `${n} × ` : ""}${src} × ${r2(el.depth_m)} m`;
    if (!area) warnings.push("no plan area");
  }
  if (el.model_volume_m3 && el.model_volume_m3 > 0) {
    // a BIM model gave the group's volume from its geometry (already joined and cut): it wins
    vol = el.model_volume_m3;
    basis = `${r2(vol)} m³ from the model geometry (${basis})`;
  }
  if (!el.depth_m && !VERTICAL.includes(el.type) && !el.model_volume_m3) warnings.push("no thickness/depth read");

  // reinforcement
  let kg = 0;
  const parts: string[] = [];
  for (const b of el.bars) {
    const kgm = kgPerM(b.dia_mm);
    if (b.role === "mesh") {
      if (!b.spacing_mm) continue;
      const layers = b.layers || 2;
      const wallLen = isLength && measured != null ? measured : el.length_m;
      const face = VERTICAL.includes(el.type) ? wallLen * el.height_m : planArea;
      const w = n * face * layers * (1000 / b.spacing_mm) * kgm * (1 + FACTORS.meshLap);
      kg += w;
      parts.push(`T${b.dia_mm}@${b.spacing_mm}×${layers}`);
    } else if (b.role === "longitudinal") {
      if (!b.count || !run) continue;
      const extra = VERTICAL.includes(el.type) ? (FACTORS.lapDiameters * b.dia_mm) / 1000 : 0;
      const factor = LINEAR.includes(el.type) ? 1 + FACTORS.beamLap : 1;
      kg += n * b.count * (run + extra) * kgm * factor;
      parts.push(`${b.count}T${b.dia_mm}`);
    } else if (b.role === "callouts") {
      const v = measures.get(el.measure_ref);
      if (!v) {
        warnings.push(`no callout measurement for ${el.measure_ref || "?"}`);
        continue;
      }
      // callout bars carry their own lengths (L = …), laps included: no extra factor
      kg += (el.count || 1) * v.callout_kg;
      parts.push(`callouts measured ${Math.round(v.callout_kg)} kg`);
    } else if (b.role === "links") {
      if (!b.spacing_mm || !run) continue;
      const a = VERTICAL.includes(el.type) ? el.length_m : el.width_m;
      const c = VERTICAL.includes(el.type) ? el.width_m : el.depth_m;
      const perim = Math.max(0, 2 * (a + c - 4 * FACTORS.cover)) + FACTORS.linkHooks;
      const nLinks = Math.ceil((run * 1000) / b.spacing_mm) + 1;
      kg += n * nLinks * perim * kgm;
      parts.push(`links T${b.dia_mm}@${b.spacing_mm}`);
    }
  }
  if (!el.bars.length && !PLAIN.includes(el.type) && el.type !== "slab_on_grade") warnings.push("no reinforcement read");

  return {
    type: el.type,
    tag: el.tag,
    floor: el.floor,
    description: [LABEL[el.type], el.tag, el.floor && `(${el.floor})`].filter(Boolean).join(" "),
    plain: PLAIN.includes(el.type),
    concrete_m3: r2(vol),
    area_m2: r2(n * planArea),
    depth_m: r2(depthUsed),
    steel_kg: Math.round(kg),
    basis: parts.length ? `${basis}; ${parts.join(", ")}` : basis,
    evidence: el.evidence,
    warnings,
    ...(el.measure !== "none" && measured != null ? { on: { ref: el.measure_ref, layer: el.measure_layer } } : {}),
  };
};

/**
 * What elements need from each other: the slab thickness per floor (beams are measured below the
 * slab, the slab through the beams) and the footing depth (a tie beam inside a footing is counted
 * only above it). The main slab of a floor = the one with the largest plan area.
 */
export const calcContext = (elements: HybridElement[], measures: Map<string, ViewMeasures>): CalcContext => {
  const slabDepth = new Map<string, number>();
  const best = new Map<string, number>();
  for (const e of elements) {
    if (e.type !== "slab" || !e.depth_m) continue;
    const area = computeElement(e, measures).area_m2 || 1e-6;
    const k = floorKey(e.floor);
    if (area > (best.get(k) ?? -1)) {
      best.set(k, area);
      slabDepth.set(k, e.depth_m);
    }
  }
  let w = 0;
  let sum = 0;
  for (const e of elements) {
    if ((e.type === "footing" || e.type === "combined_footing") && e.depth_m > 0) {
      const c = e.count || 1;
      w += c;
      sum += c * e.depth_m;
    }
  }
  return { slabDepth, footingDepth: w ? sum / w : 0 };
};

export const computeAll = (elements: HybridElement[], measures: Map<string, ViewMeasures>) => {
  const ctx = calcContext(elements, measures);
  const lines = elements.map((e) => computeElement(e, measures, ctx));
  const sog = lines.filter((l) => l.type === "slab_on_grade");
  const totals: HybridTotals = {
    concrete_m3: r2(lines.filter((l) => !l.plain).reduce((s, l) => s + l.concrete_m3, 0)),
    plain_concrete_m3: r2(lines.filter((l) => l.plain).reduce((s, l) => s + l.concrete_m3, 0)),
    steel_t: r2(lines.reduce((s, l) => s + l.steel_kg, 0) / 1000),
    ...(sog.length
      ? { slab_on_grade_m2: r2(sog.reduce((s, l) => s + l.area_m2, 0)), slab_on_grade_m3: r2(sog.reduce((s, l) => s + l.concrete_m3, 0)) }
      : {}),
  };
  return { lines, totals };
};
