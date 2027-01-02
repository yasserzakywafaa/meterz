/**
 * Deterministic quantity calculator for the PDF + AI takeoff pipeline.
 *
 * Input: a takeoff draft (geometry from the vector PDF + labels from the AI or
 * the reviewing QS). Output: the same QtoResult shape the DWG pipeline returns,
 * so merging, pricing, export and the Confidence Report keep working.
 *
 * The AI never does arithmetic. Everything here is plain geometry:
 *   paper points -> paper mm -> real mm via the drawing scale (and the print
 *   factor when a sheet was printed at another paper size), shoelace areas from
 *   the extractor, opening deduction by centroid-in-polygon, volumes from
 *   thickness/height, steel from bar schedules and mesh callouts.
 */

import { AI_TYPES, type PdfSteelForFile } from "./steelForSet";
import type {
  ConfidenceLevel,
  PdfDraftPage,
  PdfDraftView,
  PdfElementResult,
  PdfElementType,
  PdfPageScaleResult,
  PdfReviewElement,
  PdfSetContext,
  PdfTagDimension,
  PdfTakeoffDefaults,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
} from "../../models/types/pdfTakeoff";
import { M2_TO_SF, M3_TO_CY, M_TO_LF, TONNE_TO_US_TON } from "./units";
import { setContextFromDrafts, uniqueStoreyHeight } from "./setContext";

export const PT_TO_MM = 25.4 / 72;
export const CONCRETE_DENSITY_KG_M3 = 2400;
export const STEEL_DENSITY_KG_M3 = 7850;
/** Relative difference above which a written dimension disagrees with the stated scale. */
export const SCALE_TOLERANCE = 0.03;

export const DEFAULT_PDF_TAKEOFF_DEFAULTS: PdfTakeoffDefaults = {
  slabThicknessMm: 200,
  storeyHeightMm: 3000,
  beamDepthMm: 500,
  foundationThicknessMm: 500,
  beamWidthMm: 300,
  blindingMm: 50,
  workingSpaceMm: 300,
};

/**
 * Typical reinforcement rates (kg/m³) for the provisional steel line when the
 * drawings give no bar schedule or mesh for an element type. Always shown as
 * provisional, never added to the steel measured from drawings.
 */
export const DEFAULT_STEEL_RATES_KG_M3: Record<string, number> = {
  slab: 100,
  beam: 160,
  column: 200,
  wall: 120,
  foundation: 90,
  footing: 90,
  raft: 110,
  pile: 60,
};

/** Same defaults as the DWG parser (server/python/dwg_parser/config.py). */
export const DEFAULT_UPLIFT_FACTORS: Record<string, number> = {
  slab: 0.195,
  wall: 0.22,
  beam: 0.27,
  column: 0.3,
  foundation: 0.22,
  footing: 0.22,
  raft: 0.22,
  pile: 0.22,
  default: 0.25,
};

const THICKNESS_TYPES: PdfElementType[] = ["slab", "raft", "footing", "foundation", "beam"];
const HEIGHT_TYPES: PdfElementType[] = ["wall", "column", "pile"];
const CONCRETE_TYPES: PdfElementType[] = [...THICKNESS_TYPES, ...HEIGHT_TYPES];

const BOQ_DESCRIPTIONS: Record<string, string> = {
  slab: "Reinforced concrete in slabs",
  wall: "Reinforced concrete in walls",
  beam: "Reinforced concrete in beams",
  column: "Reinforced concrete in columns",
  foundation: "Reinforced concrete in foundations",
  footing: "Reinforced concrete in foundations",
  raft: "Reinforced concrete in foundations",
  pile: "Reinforced concrete in piles",
};

/** Two measured shapes of different elements on top of each other: one of them may be counted twice. */
export interface PdfOverlap {
  page: number;
  view: string | null;
  types: [PdfElementType, PdfElementType];
  /** the marks on the drawing; null when a shape has none */
  marks: [string | null, string | null];
}

export interface PdfBoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

export interface PdfQtoResult {
  success: boolean;
  qto: {
    summary: {
      concrete: { volume_m3: number; weight_tonnes: number; area_m2: number };
      steel: { length_m: number; weight_tonnes: number };
    };
  };
  boq: { items: PdfBoqItem[] };
  metadata: Record<string, unknown>;
  error?: string;
}

export interface PdfComputation {
  qtoResult: PdfQtoResult;
  elements: PdfElementResult[];
  pageScales: PdfPageScaleResult[];
  warnings: string[];
}

const round = (v: number, dp = 3): number => {
  const f = Math.pow(10, dp);
  return Math.round(v * f) / f;
};

/** kg per metre of a round bar: pi/4 * d^2 * density. */
export const barKgPerM = (diameterMm: number): number =>
  (Math.PI / 4) * Math.pow(diameterMm / 1000, 2) * STEEL_DENSITY_KG_M3;

/** Ray-casting point-in-polygon test. */
export const pointInPolygon = (pt: number[], poly: number[][]): boolean => {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

const bboxOverlapArea = (a: number[], b: number[]): number => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
};

/** The scales the written dimensions the AI matched to shapes imply for one view. */
const impliedRatios = (page: PdfDraftPage, view: PdfDraftView, paperMmPerPt: number): number[] => {
  const checks = view.scaleChecks?.length ? view.scaleChecks : view.scaleCheck ? [view.scaleCheck] : [];
  const out: number[] = [];
  for (const c of checks) {
    const poly = page.polygons.find((p) => p.id === c.polygonId);
    if (!poly || !(c.dimensionMm > 0)) continue;
    const lenPt =
      c.edge === "length"
        ? poly.lengthPt ?? Math.hypot(poly.points[1][0] - poly.points[0][0], poly.points[1][1] - poly.points[0][1])
        : c.edge === "width"
          ? poly.bbox[2] - poly.bbox[0]
          : poly.bbox[3] - poly.bbox[1];
    if (lenPt > 0) out.push(c.dimensionMm / (lenPt * paperMmPerPt));
  }
  return out;
};

/**
 * A sheet printed at another size than drawn (fit to page): every written dimension on it implies
 * the stated scale times the same factor. With at least 2 dimensions on the sheet agreeing on one
 * factor (within 2%), more than the scale tolerance away from 1, and fewer agreeing with the
 * stated scales, that factor is the sheet's. 1 when there is no such evidence.
 */
export const sheetPrintFactor = (page: PdfDraftPage): number => {
  const printFactor = page.printScaleFactor && page.printScaleFactor > 0 ? page.printScaleFactor : 1;
  const paperMmPerPt = PT_TO_MM / printFactor;
  const factors: number[] = [];
  for (const v of page.views || []) {
    const stated = v.scale?.ratio && v.scale.ratio > 0 ? v.scale.ratio : null;
    if (!stated || v.scale.source === "user") continue;
    for (const r of impliedRatios(page, v, paperMmPerPt)) factors.push(r / stated);
  }
  if (factors.length < 2) return 1;
  const sorted = [...factors].sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  const cluster = factors.filter((f) => Math.abs(f - median) / median <= 0.02);
  const atOne = factors.filter((f) => Math.abs(f - 1) <= SCALE_TOLERANCE);
  if (Math.abs(median - 1) <= SCALE_TOLERANCE || cluster.length < 2 || cluster.length <= atOne.length) return 1;
  return cluster.reduce((a, b) => a + b, 0) / cluster.length;
};

/** So many written dimensions have to agree before they outweigh the scale the sheet states. */
const MIN_READ_DIMENSIONS = 6;

/**
 * Work out the real-world mm per PDF point for one view, cross-checking the
 * stated scale against a written dimension when the AI found one. sheetFactor: the sheet was
 * printed at another size (sheetPrintFactor): the stated scale is corrected by it.
 */
export const resolveViewScale = (page: PdfDraftPage, view: PdfDraftView, sheetFactor = 1): PdfPageScaleResult => {
  const printFactor = page.printScaleFactor && page.printScaleFactor > 0 ? page.printScaleFactor : 1;
  const paperMmPerPt = PT_TO_MM / printFactor;
  const written = view.scale?.ratio && view.scale.ratio > 0 ? view.scale.ratio : null;
  const rescaled = written && view.scale.source !== "user" && sheetFactor !== 1;
  const stated = written && rescaled ? round(written * sheetFactor, 2) : written;
  const base = { pageIndex: page.pageIndex, viewId: view.id, system: view.scale?.system ?? null };
  const name = view.title ? `"${view.title}"` : `view ${view.id}`;
  const note = rescaled
    ? ` The sheet is printed at another size than drawn: the written dimensions give 1:${round(stated!, 1)} for the stated 1:${written}, and quantities use that.`
    : "";

  // Every written dimension the AI matched to a shape implies a scale.
  const impliedAll = impliedRatios(page, view, paperMmPerPt);
  const sorted = [...impliedAll].sort((a, b) => a - b);
  const implied: number | null = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null;

  // A user-entered scale always wins.
  if (stated && view.scale.source === "user") {
    return {
      ...base,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "verified",
      impliedRatio: implied ? round(implied, 2) : null,
      message: `Scale of ${name} confirmed by user.`,
    };
  }

  // The dimensions the software found on their own lines: with this many agreeing they say how large the plan is
  // printed, also where the sheet says something else and nobody matched a dimension to a shape.
  const read = page.rebar?.views.find((v) => v.view_id === view.id)?.scale;
  if (read && !read.from && read.agreeing >= MIN_READ_DIMENSIONS) {
    const mmPerPt = 1 / read.pt_per_mm;
    const ratio = round(mmPerPt / paperMmPerPt, 2);
    const differs = !!written && Math.abs(ratio - written) / written > SCALE_TOLERANCE;
    return {
      ...base,
      ratioUsed: ratio,
      mmPerPt,
      status: written || impliedAll.length ? "verified" : "from-dimension",
      impliedRatio: ratio,
      message: `${read.agreeing} written dimensions show that ${name} is printed at 1:${round(ratio, 1)}${differs ? `, not at the stated 1:${written}; quantities use the measured scale` : ""}.`,
    };
  }

  if (stated && impliedAll.length) {
    // majority vote: a dimension that is not full length should not fail the check
    const agreeing = impliedAll.filter((r) => Math.abs(r - stated) / stated <= SCALE_TOLERANCE);
    const disagreeing = impliedAll.length - agreeing.length;
    if (agreeing.length > 0 && agreeing.length >= disagreeing) {
      return {
        ...base,
        ratioUsed: stated,
        mmPerPt: paperMmPerPt * stated,
        status: "verified",
        impliedRatio: round(agreeing[0], 2),
        message:
          `Stated 1:${stated} for ${name} matches ${agreeing.length} written dimension(s) (1:${round(agreeing[0], 1)})` +
          (disagreeing ? `; ${disagreeing} other dimension(s) disagree — probably not full length, check.` : ".") +
          note,
      };
    }
    const off = impliedAll.filter((r) => Math.abs(r - stated) / stated > SCALE_TOLERANCE).sort((x, y) => x - y);
    const shown = off[Math.floor((off.length - 1) / 2)];
    return {
      ...base,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "mismatch",
      impliedRatio: round(shown, 2),
      message:
        `Stated scale 1:${stated} for ${name} disagrees with ${off.length} of ${impliedAll.length} written dimension(s) (implies 1:${round(shown, 1)}). ` +
        `Quantities use 1:${stated}; confirm the scale before relying on them.`,
    };
  }

  if (stated) {
    return {
      ...base,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "stated",
      impliedRatio: null,
      message: rescaled
        ? `Scale of ${name} read from the drawing (1:${written}) and corrected like the rest of the sheet.${note}`
        : `Scale of ${name} read from the drawing but not cross-checked against a dimension.`,
    };
  }

  if (implied) {
    return {
      ...base,
      ratioUsed: round(implied, 2),
      mmPerPt: paperMmPerPt * implied,
      status: "from-dimension",
      impliedRatio: round(implied, 2),
      message: `No scale found for ${name}; derived 1:${round(implied, 1)} from a written dimension.`,
    };
  }

  return {
    ...base,
    ratioUsed: null,
    mmPerPt: null,
    status: "missing",
    impliedRatio: null,
    message: `No drawing scale found for ${name}; it cannot be measured. Enter the scale to include it.`,
  };
};

const lowerConfidence = (a: ConfidenceLevel, b: ConfidenceLevel): ConfidenceLevel => {
  const order: ConfidenceLevel[] = ["low", "medium", "high"];
  return order[Math.min(order.indexOf(a), order.indexOf(b))];
};

const scaleConfidence = (status: PdfPageScaleResult["status"]): ConfidenceLevel => {
  switch (status) {
    case "verified":
      return "high";
    case "stated":
    case "from-dimension":
      return "medium";
    default:
      return "low";
  }
};

const upliftFor = (elementType: string, upliftMap?: Record<string, number>): number => {
  const map = { ...DEFAULT_UPLIFT_FACTORS, ...(upliftMap || {}) };
  return map[elementType] ?? map.default ?? 0.25;
};

const normTag = (t: string | null | undefined) => (t || "").toUpperCase().replace(/\s+/g, "");

/** Length of a closed polygon outline (pt). */
export const polygonPerimeter = (pts: number[][]): number => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += Math.hypot(x2 - x1, y2 - y1);
  }
  return s;
};

const ON_GRADE = /ON\s*GRADE|GROUND[\s-]*BEARING|\bSOG\b|ON\s*GROUND|GROUND\s*SLAB|SLAB\s*ON\s*FILL/i;

const FAMILY: Record<string, string> = { footing: "foundation", foundation: "foundation", raft: "foundation" };
/** A schedule entry applies when its type matches the element (footing = foundation = raft). */
const typeMatches = (tagType: PdfElementType | null, elType: PdfElementType) =>
  !tagType || tagType === "other" || tagType === elType || (FAMILY[tagType] && FAMILY[tagType] === FAMILY[elType]);

/** Dimension for an element from schedules/notes, matched by tag. */
const tagDimensionFor = (
  el: PdfReviewElement,
  tags: Map<string, PdfTagDimension>,
  usesThickness: boolean,
): { value: number; evidence: string | null } | null => {
  const t = tags.get(normTag(el.tag));
  if (!t) return null;
  if (!typeMatches(t.elementType, el.elementType)) return null;
  const value = usesThickness
    ? el.elementType === "beam"
      ? t.depthMm ?? t.thicknessMm
      : t.thicknessMm ?? t.depthMm
    : t.heightMm;
  return value && value > 0 ? { value, evidence: t.evidence } : null;
};

/** Width of a linear element from its schedule entry (walls: thickness). */
const tagWidthFor = (el: PdfReviewElement, tags: Map<string, PdfTagDimension>): number | null => {
  const t = tags.get(normTag(el.tag));
  if (!t) return null;
  if (!typeMatches(t.elementType, el.elementType)) return null;
  const v = el.elementType === "wall" ? t.thicknessMm ?? t.widthMm : t.widthMm;
  return v && v > 0 ? v : null;
};

const isLine = (p: { kind?: string } | undefined) => p?.kind === "line";

/** Angle (deg, 0-180) and perpendicular distance helpers for line de-duplication. */
const lineAngle = (pts: number[][]) =>
  ((Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) * 180) / Math.PI + 180) % 180;

const sameRun = (a: number[][], b: number[][], maxGapPt: number): boolean => {
  const da = Math.abs(lineAngle(a) - lineAngle(b));
  if (Math.min(da, 180 - da) > 3) return false;
  const [ax, ay] = a[0];
  const dx = a[1][0] - ax;
  const dy = a[1][1] - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const perp = (p: number[]) => Math.abs(-(p[0] - ax) * uy + (p[1] - ay) * ux);
  if ((perp(b[0]) + perp(b[1])) / 2 > maxGapPt) return false;
  const proj = (p: number[]) => (p[0] - ax) * ux + (p[1] - ay) * uy;
  const [b0, b1] = [proj(b[0]), proj(b[1])].sort((x, y) => x - y);
  const overlap = Math.min(len, b1) - Math.max(0, b0);
  return overlap > 0.5 * Math.min(len, b1 - b0);
};

/** The views of a page; a page without views is treated as one view. */
const viewsOf = (page: PdfDraftPage): PdfDraftView[] =>
  page.views && page.views.length > 0
    ? page.views
    : [
        {
          id: "v1",
          title: page.title,
          kind: "plan",
          measure: true,
          bbox: [0, 0, page.widthPt, page.heightPt],
          scale: { ratio: null, sourceText: null, confidence: "low", source: "ai" },
          scaleCheck: null,
        },
      ];

/** What a row of concrete the software measured rests on, in one line. */
const codeNote = (rows: PdfElementResult[]): string => {
  const n = rows.reduce((s, r) => s + (r.count ?? 1), 0);
  const assumed = [...new Set(rows.flatMap((r) => (r.note ? [r.note] : [])))];
  const basis: Partial<Record<PdfElementType, string>> = {
    slab: "Floor less openings and stairs, at the printed thicknesses",
    beam: rows[0].polygonId.startsWith("code:tie_beam") ? `${n} tie beams, size from the schedule` : `${n} beams, depth below the slab`,
    column: `${n} column lengths, size from the schedule, height from the levels`,
    footing: `${n} footings, size from the schedule`,
  };
  return [basis[rows[0].elementType] ?? `${n} elements`, ...assumed.map((a) => `assumed: ${a}`)].join("; ");
};

/** Concrete the software measured, added to the results, the formwork and the foundation rows. Returns the plain concrete under footings. */
const codeConcrete = (
  draft: PdfTakeoffDraft,
  members: NonNullable<PdfSteelForFile["concrete"]>,
  out: {
    elementResults: PdfElementResult[];
    formwork: Record<string, { m2: number; n: number }>;
    foundationRows: Array<{ areaM2: number; perimeterM: number; depthMm: number; volumeM3: number; plain?: { depthMm: number; volumeM3: number } }>;
  },
): { volumeM3: number; depths: number[] } => {
  const indexOf = new Map(draft.pages.map((p) => [p.pageNumber, p.pageIndex]));
  const plainOf = (m: (typeof members)[number]) => members.find((x) => x.plain && x.mark === m.mark && x.page === m.page && x.view === m.view);
  const beamsOver = new Map<string, number>();
  for (const m of members) if (m.element === "beam") beamsOver.set(`${m.page}|${m.view}`, (beamsOver.get(`${m.page}|${m.view}`) ?? 0) + ((m.length_mm ?? 0) * (m.width_mm ?? 0) * m.count) / 1e6);
  const slabArea = new Map<string, number>();
  for (const m of members) if (m.element === "slab") slabArea.set(`${m.page}|${m.view}`, (slabArea.get(`${m.page}|${m.view}`) ?? 0) + (m.area_m2 ?? 0) * m.count);

  members.forEach((m, i) => {
    const elementType = m.element === "tie_beam" ? "beam" : m.element;
    if (m.plain || elementType === "stair" || elementType === "other") return;
    const key = `${m.page}|${m.view}`;
    const [l, w, d] = [(m.length_mm ?? 0) / 1000, (m.width_mm ?? 0) / 1000, m.depth_mm / 1000];
    const areaM2 = (m.area_m2 ?? l * w) * m.count;
    // the soffit of a beam is formed with the beam, not with the slab above it
    const clearOfBeams = slabArea.get(key) ? Math.max(0, 1 - (beamsOver.get(key) ?? 0) / slabArea.get(key)!) : 1;
    const fw = {
      slab: areaM2 * clearOfBeams + (m.edge_m ?? 0) * d * m.count,
      beam: l * (2 * d + (m.element === "tie_beam" ? 0 : w)) * m.count,
      column: 2 * (l + w) * d * m.count,
      wall: 2 * Math.max(l, w) * d * m.count,
      footing: 2 * (l + w) * d * m.count,
    }[elementType];
    const kind = m.element === "footing" ? FAMILY.footing : m.element;
    const b = (out.formwork[kind] ||= { m2: 0, n: 0 });
    b.m2 += fw;
    b.n += m.count;
    if (m.element === "footing") {
      const p = plainOf(m);
      const [pl, pw] = p ? [p.length_mm! / 1000, p.width_mm! / 1000] : [l, w];
      for (let k = 0; k < m.count; k++)
        out.foundationRows.push({
          areaM2: pl * pw, perimeterM: 2 * (pl + pw), depthMm: m.depth_mm, volumeM3: m.m3 / m.count,
          ...(p ? { plain: { depthMm: p.depth_mm, volumeM3: p.m3 / p.count } } : {}),
        });
    }
    out.elementResults.push({
      pageIndex: indexOf.get(m.page) ?? 0, viewId: m.view, polygonId: `code:${m.element}:${i}`, elementType, tag: m.mark || null,
      grossAreaM2: round(areaM2), deductedAreaM2: 0, netAreaM2: round(areaM2), dimensionMm: m.depth_mm,
      dimensionSource: m.element === "slab" || m.element === "beam" ? "drawing" : "schedule",
      volumeM3: m.m3, formworkM2: round(fw, 2), steelKg: 0, confidence: m.assumed ? "medium" : "high", included: true, byCode: true, count: m.count,
      ...(elementType === "beam" ? { lengthM: round(l * m.count), widthMm: m.width_mm } : {}),
      ...(m.assumed ? { note: m.assumed } : {}),
    });
  });
  const plain = members.filter((m) => m.plain);
  return { volumeM3: plain.reduce((a, m) => a + m.m3, 0), depths: [...new Set(plain.map((m) => m.depth_mm))] };
};

/**
 * Compute quantities for one draft (one PDF file).
 */
export const computePdfTakeoff = (
  draft: PdfTakeoffDraft,
  options: PdfTakeoffOptions = {},
  context?: PdfSetContext,
  /** Steel of this file by the Meterz steel rules; the older steel of the elements it covers is left out. */
  steelByRules?: PdfSteelForFile,
): PdfComputation => {
  const replaced = new Set<string>(steelByRules?.replaces ?? []);
  const countedByRules = new Set<string>([...replaced, ...(steelByRules?.counted ?? [])]);
  const knownKg = new Map<string, number>();
  for (const [type, kg] of Object.entries(steelByRules?.known ?? {})) knownKg.set(FAMILY[type] || type, (knownKg.get(FAMILY[type] || type) ?? 0) + (kg ?? 0));
  let barListsNotUsedKg = 0;
  const defaults: PdfTakeoffDefaults = { ...DEFAULT_PDF_TAKEOFF_DEFAULTS, ...(options.defaults || {}) };
  const warnings: string[] = [...(draft.warnings || [])];
  const elementResults: PdfElementResult[] = [];
  const pageScales: PdfPageScaleResult[] = [];
  const overlaps: PdfOverlap[] = [];

  // Schedules, levels and notes on any sheet of any file of the job apply to
  // elements on every sheet (the caller passes the context of all files).
  const ctx = context ?? setContextFromDrafts([draft]);
  for (const w of ctx.warnings) if (!warnings.includes(w)) warnings.push(w);
  const notes = ctx.projectData.generalNotes;
  const tagDims = new Map<string, PdfTagDimension>();
  for (const t of ctx.tagDimensions) {
    const k = normTag(t.tag);
    if (k) tagDims.set(k, t);
  }
  const excludedView = (pageIndex: number, viewId: string) =>
    ctx.excludedViews.find((x) => x.fileName === draft.fileName && x.pageIndex === pageIndex && x.viewId === viewId);
  // measured tag counts for the schedule-quantity check
  const measuredByTag = new Map<string, number>();
  // full-BOQ accumulators
  const formwork: Record<string, { m2: number; n: number }> = {};
  const foundationRows: Array<{ areaM2: number; perimeterM: number; depthMm: number; volumeM3: number; lengthM?: number; widthMm?: number | null; plain?: { depthMm: number; volumeM3: number } }> = [];

  // what the software measured itself goes before what the AI labelled in the same plans
  const byCode = steelByRules?.concrete ?? [];
  const inView = new Map<string, { types: Set<string>; marks: Set<string> }>();
  for (const m of byCode) {
    const key = `${m.page}|${m.view}`;
    const x = inView.get(key) ?? { types: new Set(), marks: new Set() };
    for (const t of AI_TYPES[m.element] ?? []) x.types.add(t);
    if (m.mark) x.marks.add(normTag(m.mark));
    inView.set(key, x);
  }
  const measuredByCode = (page: number, view: string, el: PdfReviewElement) => {
    if (el.elementType === "column") return !!steelByRules?.columns;
    const x = inView.get(`${page}|${view}`);
    return !!x && el.elementType !== "opening" && (x.types.has(el.elementType) || (!!el.tag && x.marks.has(normTag(el.tag))));
  };

  let thicknessFromDrawing = 0;
  let thicknessFromUser = 0;
  let thicknessFromDefault = 0;
  let thicknessFromSchedule = 0;
  let deductionsApplied = 0;
  let scheduleSteelKg = 0;
  let scheduleSteelLengthM = 0;
  const scheduleNotes: string[] = [];
  const scheduleTypes = new Set<string>();
  let scheduleUntyped = false;
  const meshSteel: Record<string, { kg: number; lengthM: number; notes: string[] }> = {};
  let viewsMeasured = 0;
  let viewsSkipped = 0;

  for (const page of draft.pages) {
    const pageLabel = `p.${page.pageNumber}`;
    const pageFactor = sheetPrintFactor(page);
    if (pageFactor !== 1) {
      warnings.push(
        `${draft.fileName} ${pageLabel}: printed at another size than drawn — the written dimensions put every scale ` +
          `×${round(pageFactor, 3)} (e.g. 1:100 → 1:${round(100 * pageFactor, 1)}); quantities use the corrected scales.`,
      );
    }
    for (const w of page.warnings || []) warnings.push(`${draft.fileName} ${pageLabel}: ${w}`);

    // Bar schedules don't need a scale.
    for (const row of page.rebarSchedule || []) {
      if (!(row.diameterMm > 0 && row.numberOfBars > 0 && row.lengthMm > 0)) continue;
      const lengthM = (row.numberOfBars * row.lengthMm) / 1000;
      const kg = lengthM * barKgPerM(row.diameterMm);
      const typed = row.elementType && row.elementType !== "other";
      // a bar list for elements already taken off bar by bar, or for no element in particular
      if (countedByRules.size && (!typed || countedByRules.has(row.elementType!))) {
        barListsNotUsedKg += kg;
        continue;
      }
      if (row.elementType && row.elementType !== "other") scheduleTypes.add(FAMILY[row.elementType] || row.elementType);
      else scheduleUntyped = true;
      scheduleSteelKg += kg;
      scheduleSteelLengthM += lengthM;
      scheduleNotes.push(
        `${row.barMark ? `mark ${row.barMark} ` : ""}${row.numberOfBars}x${row.diameterMm}mm@${row.lengthMm} (${pageLabel})`,
      );
    }

    const polyById = new Map(page.polygons.map((p) => [p.id, p]));
    const labelOf = (id: string) => polyById.get(id)?.label ?? id;
    for (const i of page.reviewIssues || []) {
      if (i.dismissed) continue;
      warnings.push(
        `${draft.fileName} ${pageLabel}: AI review${i.severity === "error" ? " (error)" : ""}: ${i.polygonId ? `[${labelOf(i.polygonId)}] ` : ""}${i.message}`,
      );
    }
    const views = viewsOf(page);
    const viewIdOf = (el: PdfReviewElement): string =>
      el.viewId || polyById.get(el.polygonId)?.viewId || views[0].id;

    for (const view of views) {
      const viewElements = (page.elements || []).filter(
        (e) => e.include && polyById.has(e.polygonId) && viewIdOf(e) === view.id && !measuredByCode(page.pageNumber, view.id, e),
      );
      const hasElements = viewElements.some((e) => e.elementType !== "other");
      if (!hasElements) continue;
      const dup = excludedView(page.pageIndex, view.id);
      if (dup) {
        for (const el of viewElements) {
          if (el.elementType === "other" || el.elementType === "opening") continue;
          elementResults.push({
            pageIndex: page.pageIndex, viewId: view.id, polygonId: el.polygonId, elementType: el.elementType, tag: el.tag,
            grossAreaM2: 0, deductedAreaM2: 0, netAreaM2: 0, dimensionMm: null, dimensionSource: "none",
            volumeM3: 0, steelKg: 0, confidence: el.confidence, included: false, note: dup.reason,
          });
        }
        continue;
      }
      const repeat = Math.max(1, Math.round(view.repeat || 1));
      const issues = (page.reviewIssues || []).filter((i) => !i.dismissed && i.polygonId);

      const scale = resolveViewScale(page, view, pageFactor);
      pageScales.push(scale);
      const where = `${draft.fileName} ${pageLabel}${view.title ? ` ${view.title}` : ""}`;
      if (scale.message && scale.status !== "verified") warnings.push(`${where}: ${scale.message}`);

      if (!scale.mmPerPt) {
        viewsSkipped++;
        for (const el of viewElements) {
          if (el.elementType === "other") continue;
          elementResults.push({
            pageIndex: page.pageIndex,
            viewId: view.id,
            polygonId: el.polygonId,
            elementType: el.elementType,
            tag: el.tag,
            grossAreaM2: 0,
            deductedAreaM2: 0,
            netAreaM2: 0,
            dimensionMm: null,
            dimensionSource: "none",
            volumeM3: 0,
            steelKg: 0,
            confidence: "low",
            included: false,
            note: "View has no scale; not measured.",
          });
        }
        continue;
      }
      viewsMeasured++;

      const areaFactor = Math.pow(scale.mmPerPt, 2) / 1e6; // pt^2 -> m^2

      // Opening deduction: centroid of opening inside host polygon (same view).
      const concrete = viewElements.filter((e) => CONCRETE_TYPES.includes(e.elementType));
      const hosts = concrete.filter((e) => !isLine(polyById.get(e.polygonId)));
      const lineEls = concrete.filter((e) => isLine(polyById.get(e.polygonId)));
      const deductions = new Map<string, number>(); // host polygonId -> pt^2
      for (const opening of viewElements.filter((e) => e.elementType === "opening")) {
        const op = polyById.get(opening.polygonId)!;
        const candidates = hosts
          .map((h) => ({ h, poly: polyById.get(h.polygonId)! }))
          .filter(({ poly }) => poly.area_pt2 > op.area_pt2 && pointInPolygon(op.centroid, poly.points))
          .sort((a, b) => a.poly.area_pt2 - b.poly.area_pt2); // smallest enclosing host
        if (candidates.length === 0) {
          warnings.push(`${where}: an opening is not inside a labelled element; ignored.`);
          continue;
        }
        const host = candidates[0].h;
        deductions.set(host.polygonId, (deductions.get(host.polygonId) || 0) + op.area_pt2);
        deductionsApplied++;
      }

      const viewResults: PdfElementResult[] = [];
      const needsHeight: string[] = [];
      const onGradeText = `${view.title || ""} ${page.title || ""}`;
      const viewHeight = view.storeyHeight?.heightMm ? view.storeyHeight : null;

      /** Height of a wall/column/pile not written on the element or its schedule. */
      const heightFallback = (type: PdfElementType) => {
        if (viewHeight) {
          return { value: viewHeight.heightMm, source: "section" as const, note: `Height from levels/sections${viewHeight.evidence ? `: ${viewHeight.evidence}` : ""}` };
        }
        const u = uniqueStoreyHeight(ctx, type);
        return u ? { value: u.heightMm, source: "section" as const, note: `Height from sections${u.evidence ? `: ${u.evidence}` : ""}` } : null;
      };
      /** Slab/footing thickness from the general notes of the set. */
      const thicknessFallback = (type: PdfElementType) => {
        const v = type === "slab" ? notes.slabThicknessMm : FAMILY[type] ? notes.footingDepthMm : null;
        return v ? { value: v, source: "notes" as const, note: `From general notes${notes.evidence ? `: ${notes.evidence}` : ""}` } : null;
      };
      const reviewNote = (polygonId: string) => {
        const mine = issues.filter((i) => i.polygonId === polygonId);
        return {
          error: mine.some((i) => i.severity === "error"),
          text: mine.map((i) => `AI review: ${i.message}`),
        };
      };

      for (const el of hosts) {
        const poly = polyById.get(el.polygonId)!;
        const base = { pageIndex: page.pageIndex, viewId: view.id, polygonId: el.polygonId, elementType: el.elementType, tag: el.tag };
        // AI pointed at it but no size is known yet: the QS enters W x L.
        const sizeFromUser = el.needs === "size" && el.widthMm && el.widthMm > 0;
        if (el.needs === "size" && !sizeFromUser) {
          viewResults.push({
            ...base, grossAreaM2: 0, deductedAreaM2: 0, netAreaM2: 0, dimensionMm: null, dimensionSource: "none",
            volumeM3: 0, steelKg: 0, confidence: "low", included: false, needs: "size",
            note: "Placed by AI; size not on the drawing. Enter width (and length) to count it.",
          });
          continue;
        }
        let gross = sizeFromUser
          ? (el.widthMm! * (el.lengthMm && el.lengthMm > 0 ? el.lengthMm : el.widthMm!)) / 1e6
          : poly.area_pt2 * areaFactor;
        let perimeterM = sizeFromUser
          ? (2 * (el.widthMm! + (el.lengthMm && el.lengthMm > 0 ? el.lengthMm : el.widthMm!))) / 1000
          : (polygonPerimeter(poly.points) * scale.mmPerPt) / 1000;
        // Footprint check: a pad/pier outline that doesn't match its scheduled
        // plan size is usually a symbol, a baseplate or part of the outline.
        // The schedule is the written size, so it wins (flagged for review).
        const footprintNotes: string[] = [];
        let footprintFlag = false;
        const sched = tagDims.get(normTag(el.tag));
        if (
          sched?.widthMm && !sizeFromUser && el.source !== "user" &&
          ["footing", "foundation", "pile"].includes(el.elementType) && typeMatches(sched.elementType, el.elementType)
        ) {
          const w = sched.widthMm;
          const l = sched.lengthMm || sched.widthMm;
          const expected = (w * l) / 1e6;
          const ratio = gross / expected;
          if (ratio < 0.7 || ratio > 1.3) {
            const msg = `outline ${round(gross, 2)} m² ≠ schedule ${w}x${l}; schedule size used`;
            footprintNotes.push(msg);
            footprintFlag = true;
            warnings.push(`${where}: ${el.tag} #${labelOf(el.polygonId)}: ${msg} — check.`);
            gross = expected;
            perimeterM = (2 * (w + l)) / 1000;
          }
        }
        const deducted = Math.min(gross, (deductions.get(el.polygonId) || 0) * areaFactor);
        const net = gross - deducted;

        const usesThickness = THICKNESS_TYPES.includes(el.elementType);
        const drawn = usesThickness ? el.thicknessMm : el.heightMm;
        let dimensionMm: number;
        let dimensionSource: PdfElementResult["dimensionSource"];
        const notesOut: string[] = [];
        const fromTag = drawn && drawn > 0 ? null : tagDimensionFor(el, tagDims, usesThickness);
        const fallback = drawn && drawn > 0 || fromTag ? null : usesThickness ? thicknessFallback(el.elementType) : heightFallback(el.elementType);
        let needs: PdfElementResult["needs"];
        if (drawn && drawn > 0) {
          dimensionMm = drawn;
          dimensionSource = el.source === "user" ? "user" : "drawing";
          if (usesThickness) {
            if (el.source === "user") thicknessFromUser++;
            else thicknessFromDrawing++;
          }
        } else if (fromTag) {
          dimensionMm = fromTag.value;
          dimensionSource = "schedule";
          notesOut.push(fromTag.evidence ? `From schedule: ${fromTag.evidence}` : "From schedule");
          if (usesThickness) thicknessFromSchedule++;
        } else if (fallback) {
          dimensionMm = fallback.value;
          dimensionSource = fallback.source;
          notesOut.push(fallback.note);
          if (usesThickness) thicknessFromSchedule++;
        } else {
          dimensionMm =
            el.elementType === "slab"
              ? defaults.slabThicknessMm
              : el.elementType === "beam"
                ? defaults.beamDepthMm
                : usesThickness
                  ? defaults.foundationThicknessMm
                  : defaults.storeyHeightMm;
          dimensionSource = "default";
          if (usesThickness) thicknessFromDefault++;
          else if (!options.includeDefaultHeights) needs = "height";
        }

        const review = reviewNote(el.polygonId);
        let confidence = lowerConfidence(el.source === "user" ? "high" : el.confidence, scaleConfidence(scale.status));
        if (dimensionSource === "default" || review.error) confidence = lowerConfidence(confidence, "low");
        if (footprintFlag) confidence = lowerConfidence(confidence, "medium");
        notesOut.push(...footprintNotes, ...review.text);
        if (el.source === "ai-placed") notesOut.push("Placed by AI where the drawing had no outline — check");

        const volume = net * (dimensionMm / 1000);
        if (needs) {
          needsHeight.push(el.tag || labelOf(el.polygonId));
          viewResults.push({
            ...base, grossAreaM2: round(gross), deductedAreaM2: round(deducted), netAreaM2: round(net),
            dimensionMm: null, dimensionSource: "none", volumeM3: 0, steelKg: 0, confidence: "low", included: false, needs,
            note: `Needs height: not in totals (at ${dimensionMm} mm it would be ${round(volume, 2)} m³)`,
          });
          continue;
        }

        const t = dimensionMm / 1000;
        let fw = 0;
        switch (el.elementType) {
          case "slab": {
            const onGrade = ON_GRADE.test(`${el.tag || ""} ${el.evidence || ""} ${onGradeText}`);
            fw = perimeterM * t + (onGrade ? 0 : net);
            if (onGrade) notesOut.push("Slab on grade: edge formwork only");
            break;
          }
          case "beam":
            fw = perimeterM * t + net;
            break;
          case "column":
          case "wall":
            fw = perimeterM * t;
            break;
          case "footing":
          case "foundation":
          case "raft":
            fw = perimeterM * t;
            foundationRows.push({ areaM2: net * repeat, perimeterM, depthMm: dimensionMm, volumeM3: volume * repeat });
            break;
          default:
            fw = 0;
        }

        viewResults.push({
          ...base,
          grossAreaM2: round(gross),
          deductedAreaM2: round(deducted),
          netAreaM2: round(net),
          dimensionMm,
          dimensionSource,
          volumeM3: round(volume),
          formworkM2: round(fw, 2),
          steelKg: 0,
          confidence,
          included: true,
          ...(notesOut.length ? { note: notesOut.join("; ") } : {}),
        });
      }

      // Linear elements measured along a dashed run: length x width x depth.
      const keptLines: Array<{ el: PdfReviewElement; pts: number[][]; widthMm: number }> = [];
      for (const el of lineEls) {
        const poly = polyById.get(el.polygonId)!;
        const lengthPt = poly.lengthPt ?? Math.hypot(poly.points[1][0] - poly.points[0][0], poly.points[1][1] - poly.points[0][1]);
        const lengthM = (lengthPt * scale.mmPerPt) / 1000;
        const isWall = el.elementType === "wall";
        const isHeightType = HEIGHT_TYPES.includes(el.elementType);
        // depth (beam/footing) or height (wall)
        const drawnDepth = isHeightType ? el.heightMm : el.thicknessMm;
        const tagDepth = drawnDepth && drawnDepth > 0 ? null : tagDimensionFor(el, tagDims, !isHeightType);
        const fallback = drawnDepth && drawnDepth > 0 || tagDepth ? null : isHeightType ? heightFallback(el.elementType) : thicknessFallback(el.elementType);
        let depthMm: number;
        let dimensionSource: PdfElementResult["dimensionSource"];
        const notesOut: string[] = [];
        let needs: PdfElementResult["needs"];
        if (drawnDepth && drawnDepth > 0) {
          depthMm = drawnDepth;
          dimensionSource = el.source === "user" ? "user" : "drawing";
          if (el.source === "user") thicknessFromUser++;
          else thicknessFromDrawing++;
        } else if (tagDepth) {
          depthMm = tagDepth.value;
          dimensionSource = "schedule";
          thicknessFromSchedule++;
        } else if (fallback) {
          depthMm = fallback.value;
          dimensionSource = fallback.source;
          notesOut.push(fallback.note);
          thicknessFromSchedule++;
        } else {
          depthMm = isHeightType
            ? defaults.storeyHeightMm
            : el.elementType === "beam"
              ? defaults.beamDepthMm
              : defaults.foundationThicknessMm;
          dimensionSource = "default";
          thicknessFromDefault++;
          if (isHeightType && !options.includeDefaultHeights) needs = "height";
        }
        const drawnWidth = el.widthMm ?? (isWall ? el.thicknessMm : null);
        const widthFromTag = drawnWidth && drawnWidth > 0 ? null : tagWidthFor(el, tagDims);
        const widthMm = drawnWidth && drawnWidth > 0 ? drawnWidth : widthFromTag ?? defaults.beamWidthMm;
        const widthDefaulted = !(drawnWidth && drawnWidth > 0) && !widthFromTag;

        // A beam drawn on two parallel dashed lines, both labelled: count once.
        const mmPerPt = scale.mmPerPt;
        const widthPt = widthMm / mmPerPt;
        const dup = keptLines.find(
          (k) =>
            k.el.elementType === el.elementType &&
            normTag(k.el.tag) === normTag(el.tag) &&
            sameRun(k.pts, poly.points, Math.max(widthPt, k.widthMm / mmPerPt) + 1),
        );
        if (dup) {
          viewResults.push({
            pageIndex: page.pageIndex,
            viewId: view.id,
            polygonId: el.polygonId,
            elementType: el.elementType,
            tag: el.tag,
            grossAreaM2: 0,
            deductedAreaM2: 0,
            netAreaM2: 0,
            dimensionMm: depthMm,
            dimensionSource,
            volumeM3: 0,
            steelKg: 0,
            confidence: el.confidence,
            included: false,
            lengthM: round(lengthM),
            widthMm,
            note: `Same beam/footing as ${dup.el.polygonId} (other edge line); counted once.`,
          });
          continue;
        }
        if (needs) {
          needsHeight.push(el.tag || labelOf(el.polygonId));
          const planArea = lengthM * (widthMm / 1000);
          viewResults.push({
            pageIndex: page.pageIndex, viewId: view.id, polygonId: el.polygonId, elementType: el.elementType, tag: el.tag,
            grossAreaM2: round(planArea), deductedAreaM2: 0, netAreaM2: round(planArea), dimensionMm: null, dimensionSource: "none",
            volumeM3: 0, steelKg: 0, confidence: "low", included: false, needs, lengthM: round(lengthM), widthMm,
            note: `Needs height: not in totals (at ${depthMm} mm it would be ${round(planArea * depthMm / 1000, 2)} m³)`,
          });
          keptLines.push({ el, pts: poly.points, widthMm });
          continue;
        }

        // Downstand: a beam under a slab is measured below the slab only.
        let effectiveDepth = depthMm;
        if (el.elementType === "beam") {
          const mid = [(poly.points[0][0] + poly.points[1][0]) / 2, (poly.points[0][1] + poly.points[1][1]) / 2];
          const slab = viewResults
            .filter((r) => r.elementType === "slab" && r.included && r.dimensionMm)
            .map((r) => ({ r, p: polyById.get(r.polygonId)! }))
            .filter(({ p }) => p.points.length >= 3 && pointInPolygon(mid, p.points))
            .sort((a, b) => a.p.area_pt2 - b.p.area_pt2)[0];
          if (slab && slab.r.dimensionMm! < depthMm) {
            effectiveDepth = depthMm - slab.r.dimensionMm!;
            notesOut.push(`Downstand below ${slab.r.dimensionMm} mm slab (${depthMm} - ${slab.r.dimensionMm})`);
          }
        }
        if (widthDefaulted) notesOut.push(`Width ${widthMm} mm assumed`);
        keptLines.push({ el, pts: poly.points, widthMm });

        const review = reviewNote(el.polygonId);
        notesOut.push(...review.text);
        if (el.source === "ai-placed") notesOut.push("Placed by AI where the drawing had no line — check");
        let confidence = lowerConfidence(el.source === "user" ? "high" : el.confidence, scaleConfidence(scale.status));
        if (dimensionSource === "default" || widthDefaulted || review.error) confidence = lowerConfidence(confidence, "low");
        const planArea = lengthM * (widthMm / 1000);
        const volume = planArea * (effectiveDepth / 1000);
        const d = effectiveDepth / 1000;
        const fw =
          el.elementType === "beam"
            ? lengthM * (2 * d + widthMm / 1000)
            : el.elementType === "pile"
              ? 0
              : 2 * lengthM * d; // walls: both faces; strip footings: both sides
        if (FAMILY[el.elementType]) {
          foundationRows.push({ areaM2: planArea * repeat, perimeterM: 2 * lengthM, depthMm: effectiveDepth, volumeM3: volume * repeat, lengthM: lengthM * repeat, widthMm });
        }
        viewResults.push({
          pageIndex: page.pageIndex,
          viewId: view.id,
          polygonId: el.polygonId,
          elementType: el.elementType,
          tag: el.tag,
          grossAreaM2: round(planArea),
          deductedAreaM2: 0,
          netAreaM2: round(planArea),
          dimensionMm: effectiveDepth,
          dimensionSource,
          volumeM3: round(volume),
          formworkM2: round(fw, 2),
          steelKg: 0,
          confidence,
          included: true,
          lengthM: round(lengthM),
          widthMm,
          ...(notesOut.length ? { note: notesOut.join("; ") } : {}),
        });
      }

      if (needsHeight.length) {
        const shown = Array.from(new Set(needsHeight)).slice(0, 8).join(", ");
        warnings.push(
          `${where}: ${needsHeight.length} column(s)/wall(s) need a height (${shown}${needsHeight.length > 8 ? ", …" : ""}); not in totals until entered.`,
        );
      }

      // Plan drawn once for several identical floors.
      if (repeat > 1) {
        for (const r of viewResults) {
          if (!r.included) continue;
          r.repeat = repeat;
          r.grossAreaM2 = round(r.grossAreaM2 * repeat);
          r.deductedAreaM2 = round(r.deductedAreaM2 * repeat);
          r.netAreaM2 = round(r.netAreaM2 * repeat);
          r.volumeM3 = round(r.volumeM3 * repeat);
          if (r.formworkM2) r.formworkM2 = round(r.formworkM2 * repeat, 2);
          if (r.lengthM) r.lengthM = round(r.lengthM * repeat);
          r.note = `${r.note ? `${r.note}; ` : ""}x${repeat} floors`;
        }
      }
      for (const r of viewResults) {
        if (!r.included || !r.formworkM2) continue;
        // footings, foundations and rafts share one formwork line
        const b = (formwork[FAMILY[r.elementType] || r.elementType] ||= { m2: 0, n: 0 });
        b.m2 += r.formworkM2;
        b.n += 1;
      }

      // Count check: tags written on the plan vs elements measured with that tag.
      const tagCounts = page.viewTagCounts?.[view.id] || {};
      const measuredHere = new Map<string, number>();
      for (const r of viewResults) {
        const k = normTag(r.tag);
        if (!k || isLine(polyById.get(r.polygonId)) || r.note?.startsWith("Same beam")) continue;
        measuredHere.set(k, (measuredHere.get(k) || 0) + 1);
        measuredByTag.set(k, (measuredByTag.get(k) || 0) + repeat);
      }
      const checkTags = new Set<string>([
        ...measuredHere.keys(),
        ...ctx.tagDimensions
          .filter((t) => t.elementType && ["column", "footing", "foundation", "pile"].includes(t.elementType))
          .map((t) => normTag(t.tag)),
      ]);
      for (const k of checkTags) {
        const written = tagCounts[k] || 0;
        const measured = measuredHere.get(k) || 0;
        if (written >= 2 && written > measured && (written - measured >= 2 || written >= 1.2 * measured)) {
          warnings.push(
            `${where}: ${k} written ${written} times on the plan but ${measured} measured — check for missing elements.`,
          );
        }
      }

      // Mesh reinforcement callouts (estimated; uplift for laps/chairs/waste)
      for (const mesh of page.meshReinforcement || []) {
        const res = viewResults.find((r) => r.polygonId === mesh.polygonId);
        if (!res || !(mesh.diameterMm > 0 && mesh.spacingMm > 0) || replaced.has(res.elementType)) continue;
        const layers = Math.max(1, Math.min(2, Math.round(mesh.layers || 1)));
        const directions = Math.max(1, Math.min(2, Math.round(mesh.directions || 1)));
        const lengthM = res.netAreaM2 * (1000 / mesh.spacingMm) * layers * directions;
        const kg = lengthM * barKgPerM(mesh.diameterMm) * (1 + upliftFor(res.elementType, options.upliftMap));
        res.steelKg = round(res.steelKg + kg, 2);
        const bucket = (meshSteel[res.elementType] ||= { kg: 0, lengthM: 0, notes: [] });
        bucket.kg += kg;
        bucket.lengthM += lengthM;
        bucket.notes.push(
          `${res.tag || res.elementType}: ${mesh.diameterMm}mm@${mesh.spacingMm} x${layers} layer x${directions} way (${pageLabel})`,
        );
      }

      // Overlap warnings between different concrete element types in the view
      for (let i = 0; i < hosts.length; i++) {
        for (let j = i + 1; j < hosts.length; j++) {
          const a = hosts[i];
          const b = hosts[j];
          if (a.elementType === b.elementType) continue;
          const pa = polyById.get(a.polygonId)!;
          const pb = polyById.get(b.polygonId)!;
          const ov = bboxOverlapArea(pa.bbox, pb.bbox);
          if (ov > 0.5 * Math.min(pa.area_pt2, pb.area_pt2)) {
            // always the same way round, so that the app can group them
            const [x, y] = [a, b].sort((p, q) => p.elementType.localeCompare(q.elementType));
            overlaps.push({ page: page.pageNumber, view: view.title || null, types: [x.elementType, y.elementType], marks: [x.tag || null, y.tag || null] });
          }
        }
      }

      elementResults.push(...viewResults);
    }
  }

  const plain = codeConcrete(draft, byCode, { elementResults, formwork, foundationRows });
  viewsMeasured += new Set(byCode.map((m) => `${m.page}|${m.view}`)).size;

  // ---- Summaries and BOQ ----
  const measured = elementResults.filter((r) => r.included);
  const byType = new Map<string, PdfElementResult[]>();
  const tieBeams = new Set(elementResults.filter((r) => r.polygonId.startsWith("code:tie_beam")));
  for (const r of measured) {
    const key = tieBeams.has(r) ? "Reinforced concrete in tie beams" : BOQ_DESCRIPTIONS[r.elementType] || r.elementType;
    if (!byType.has(key)) byType.set(key, []);
    byType.get(key)!.push(r);
  }

  // Units follow the drawings unless the project says otherwise.
  const imperial =
    options.unitSystem === "imperial" ||
    ((options.unitSystem ?? "auto") === "auto" &&
      pageScales.length > 0 &&
      pageScales.filter((s) => s.mmPerPt).every((s) => s.system === "imperial"));
  const vol = (m3: number) => (imperial ? { q: round(m3 * M3_TO_CY, 2), u: "CY" } : { q: round(m3, 2), u: "m³" });
  const area = (m2: number) => (imperial ? `${round(m2 * M2_TO_SF, 1)} SF` : `${round(m2, 2)} m²`);
  const len = (m: number) => (imperial ? `${round(m * M_TO_LF, 1)} LF` : `${round(m, 2)} m`);
  const dim = (mm: number) => (imperial ? `${round(mm / 25.4, 1)}"` : `${mm} mm`);
  const steel = (t: number) =>
    imperial ? { q: round(t * TONNE_TO_US_TON, 3), u: "tons" } : { q: round(t, 3), u: "tonnes" };

  const items: PdfBoqItem[] = [];
  let n = 1;
  let totalVolume = 0;
  let totalPlanArea = 0;
  for (const [description, rows] of byType) {
    const volume = rows.reduce((s, r) => s + r.volumeM3, 0);
    if (volume <= 0) continue;
    totalVolume += volume;
    totalPlanArea += rows.reduce((s, r) => s + r.netAreaM2, 0);
    const low = rows.filter((r) => r.confidence === "low").length;
    const dims = Array.from(new Set(rows.map((r) => r.dimensionMm).filter((d): d is number => d != null)))
      .map(dim)
      .join("/");
    const tags = Array.from(new Set(rows.map((r) => r.tag).filter(Boolean))).join(", ");
    const runLength = rows.reduce((s, r) => s + (r.lengthM || 0), 0);
    const v = vol(volume);
    items.push({
      item_no: `C-${n++}`,
      description,
      quantity: v.q,
      unit: v.u,
      notes: [
        rows.every((r) => r.byCode) ? codeNote(rows) : `${rows.reduce((s, r) => s + (r.count ?? 1), 0)} elements${tags ? ` (${tags})` : ""}, ${runLength > 0 ? `${len(runLength)} long` : area(rows.reduce((s, r) => s + r.netAreaM2, 0))}, ${dims}`,
        low ? `${low} to check` : "",
      ].filter(Boolean).join("; "),
    });
  }

  let steelKg = scheduleSteelKg;
  let steelLengthM = scheduleSteelLengthM;
  if (scheduleSteelKg > 0) {
    const st = steel(scheduleSteelKg / 1000);
    items.push({
      item_no: `S-${n++}`,
      description: "Reinforcement steel bars (from bar schedules)",
      quantity: st.q,
      unit: st.u,
      notes: `${scheduleNotes.slice(0, 6).join("; ")}${scheduleNotes.length > 6 ? "; …" : ""}`.slice(0, 200),
    });
  }
  if (barListsNotUsedKg > 0) {
    warnings.push(
      `${draft.fileName}: a bar list of ${round(barListsNotUsedKg / 1000, 2)} t is not counted, because the steel of these elements is taken off from the drawings and schedules.`,
    );
  }
  for (const item of steelByRules?.items ?? []) {
    steelKg += item.kg;
    steelLengthM += item.metres;
    const st = steel(item.kg / 1000);
    items.push({ item_no: `S-${n++}`, description: item.description, quantity: st.q, unit: st.u, notes: item.notes });
  }
  for (const [elementType, bucket] of Object.entries(meshSteel)) {
    steelKg += bucket.kg;
    steelLengthM += bucket.lengthM;
    const st = steel(bucket.kg / 1000);
    items.push({
      item_no: `S-${n++}`,
      description: `Reinforcement steel in ${elementType}s (estimated from callouts)`,
      quantity: st.q,
      unit: st.u,
      notes: `Incl. ${round(upliftFor(elementType, options.upliftMap) * 100, 1)}% uplift; ${bucket.notes
        .slice(0, 4)
        .join("; ")}`.slice(0, 200),
    });
  }

  // Schedule quantities ("PF1 ... No. 12") vs elements measured with that tag.
  for (const t of ctx.tagDimensions) {
    if (!t.count) continue;
    const k = normTag(t.tag);
    const got = measuredByTag.get(k);
    if (got == null || got === t.count) continue;
    warnings.push(`${draft.fileName}: schedule says ${t.count} x ${t.tag}, ${got} measured — check for missing or extra elements.`);
  }

  // ---- Full BOQ: formwork, blinding, earthworks, provisional steel ----
  const fullBoq = options.fullBoq !== false;
  const areaQ = (m2: number) => (imperial ? { q: round(m2 * M2_TO_SF, 1), u: "SF" } : { q: round(m2, 2), u: "m²" });
  const extraItems: PdfBoqItem[] = [];
  if (fullBoq) {
    for (const [type, b] of Object.entries(formwork)) {
      if (b.m2 <= 0) continue;
      const a = areaQ(b.m2);
      extraItems.push({
        item_no: `F-${n++}`,
        description: `Formwork to ${type === "slab" ? "slabs (soffits and edges)" : type === "tie_beam" ? "tie beams (sides)" : type === "beam" ? "beams (sides and soffits)" : type === "column" ? "columns" : type === "wall" ? "walls (both faces)" : "foundations (sides)"}`,
        quantity: a.q,
        unit: a.u,
        notes: "Contact area of the concrete above",
      });
    }
    if (foundationRows.length) {
      const blindMm = notes.blindingMm ?? defaults.blindingMm;
      const blindFlag = notes.blindingMm ? "from general notes" : "assumed — not on drawings";
      if (plain.volumeM3 > 0) {
        const pv = vol(plain.volumeM3);
        extraItems.push({ item_no: `E-${n++}`, description: "Plain concrete under foundations", quantity: pv.q, unit: pv.u, notes: `Sizes from the footing schedule, ${plain.depths.map(dim).join("/")} thick` });
      }
      const fArea = foundationRows.reduce((s2, r) => s2 + (r.plain ? 0 : r.areaM2), 0);
      const blindM3 = fArea * (blindMm / 1000);
      if (fArea > 0) {
        const bv = vol(blindM3);
        extraItems.push({
          item_no: `E-${n++}`,
          description: `Plain concrete blinding ${dim(blindMm)} under foundations`,
          quantity: bv.q,
          unit: bv.u,
          notes: `${area(fArea)} at ${dim(blindMm)} (${blindFlag})`,
        });
      }
      const ws = defaults.workingSpaceMm / 1000;
      let excM3 = 0;
      let flaggedDepth = 0;
      for (const r of foundationRows) {
        const under = r.plain?.depthMm ?? blindMm;
        const footDepth = (r.depthMm + under) / 1000;
        const depth = notes.foundingDepthMm ? Math.max(footDepth, (notes.foundingDepthMm + under) / 1000) : footDepth;
        if (!notes.foundingDepthMm) flaggedDepth++;
        const plan = r.lengthM != null && r.widthMm != null
          ? r.lengthM * (r.widthMm / 1000 + 2 * ws)
          : r.areaM2 + r.perimeterM * ws + Math.PI * ws * ws;
        excM3 += plan * depth;
      }
      const concreteM3 = foundationRows.reduce((s2, r) => s2 + r.volumeM3, 0);
      const ev = vol(excM3);
      extraItems.push({
        item_no: `E-${n++}`,
        description: "Excavation for foundations",
        quantity: ev.q,
        unit: ev.u,
        notes: notes.foundingDepthMm
          ? `To founding depth ${dim(notes.foundingDepthMm)} from notes + blinding; ${dim(defaults.workingSpaceMm)} working space`
          : `Only to the underside of the blinding: the founding depth is not on the drawings; ${dim(defaults.workingSpaceMm)} working space`,
      });
      const backfill = Math.max(0, excM3 - concreteM3 - blindM3 - plain.volumeM3);
      const fv = vol(backfill);
      extraItems.push({
        item_no: `E-${n++}`,
        description: "Backfill around foundations with excavated material",
        quantity: fv.q,
        unit: fv.u,
        notes: "Excavation less the concrete in it",
      });
    }
    if (!scheduleUntyped) {
      const rates = { ...DEFAULT_STEEL_RATES_KG_M3, ...(options.steelRatesKgPerM3 || {}) };
      const volByType = new Map<string, number>();
      for (const r of measured) {
        if (!CONCRETE_TYPES.includes(r.elementType) || replaced.has(r.elementType)) continue;
        const key = FAMILY[r.elementType] || r.elementType;
        volByType.set(key, (volByType.get(key) || 0) + r.volumeM3);
      }
      for (const [type, v] of volByType) {
        if (v <= 0) continue;
        if (scheduleTypes.has(type) || Object.keys(meshSteel).some((t) => (FAMILY[t] || t) === type)) continue;
        const rate = rates[type] ?? rates.foundation ?? 100;
        // the rate covers all bars of the element: what is counted or assumed already is not in the line
        const known = knownKg.get(type) ?? 0;
        if (v * rate <= known) continue;
        const st = steel((v * rate - known) / 1000);
        extraItems.push({
          item_no: `P-${n++}`,
          description: `Reinforcement in ${type}s — PROVISIONAL`,
          quantity: st.q,
          unit: st.u,
          notes: `${rate} kg/m³, not from the drawings${known ? `; less ${round(known / 1000, 2)} t taken off` : ""}`,
        });
      }
    }
  }
  items.push(...extraItems);

  // Overall scale confidence = worst scale among measured views.
  const worstScale = pageScales.reduce<ConfidenceLevel>(
    (acc, s) => lowerConfidence(acc, scaleConfidence(s.status)),
    "high",
  );
  const edited = (r: PdfElementResult) =>
    draft.pages
      .find((p) => p.pageIndex === r.pageIndex)
      ?.elements.find((e: PdfReviewElement) => e.polygonId === r.polygonId)?.source === "user";
  const aiElements = measured.filter((r) => !edited(r)).length;

  return {
    qtoResult: {
      success: true,
      qto: {
        summary: {
          concrete: {
            volume_m3: round(totalVolume, 2),
            weight_tonnes: round((totalVolume * CONCRETE_DENSITY_KG_M3) / 1000, 2),
            area_m2: round(totalPlanArea, 2),
          },
          steel: {
            length_m: round(steelLengthM, 2),
            weight_tonnes: round(steelKg / 1000, 3),
          },
        },
      },
      boq: { items },
      metadata: {
        source: "pdf-ai",
        unit_system: imperial ? "imperial" : "metric",
        unit_confidence: worstScale,
        thickness_from_layer_name: thicknessFromDrawing + thicknessFromSchedule, // "from drawing" for PDFs
        thickness_from_user_override: thicknessFromUser,
        thickness_from_default: thicknessFromDefault,
        diameter_from_layer_name: 0,
        diameter_from_user_override: 0,
        diameter_from_default_16mm: 0,
        reclassified_count: 0,
        reclassified_elements: [],
        deductions_applied: deductionsApplied,
        overlap_warnings: overlaps.map((o) => `p.${o.page}: ${o.types.map((t, i) => `${t} ${o.marks[i] || "without a mark"}`).join(" overlaps ")} — check for double counting`),
        overlaps,
        text_annotations_found: [],
        text_steel_pending_review: null,
        user_mapped_layers: measured.length - aiElements,
        auto_detected_layers: aiElements,
        pdf_takeoff: {
          model: draft.model,
          views_measured: viewsMeasured,
          views_skipped: viewsSkipped,
          thickness_from_schedule: thicknessFromSchedule,
          low_confidence_elements: measured.filter((r) => r.confidence === "low").length,
          view_scales: pageScales,
          needs_height: elementResults.filter((r) => r.needs === "height").length,
          needs_size: elementResults.filter((r) => r.needs === "size").length,
          formwork_m2: round(Object.values(formwork).reduce((s2, b) => s2 + b.m2, 0), 2),
          set_context: { levels: ctx.projectData.levels.length, storey_heights: ctx.projectData.storeyHeights.length, excluded_views: ctx.excludedViews.length },
          warnings,
        },
      },
    },
    elements: elementResults,
    pageScales,
    warnings,
  };
};
