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

import type {
  ConfidenceLevel,
  PdfDraftPage,
  PdfDraftView,
  PdfElementResult,
  PdfElementType,
  PdfPageScaleResult,
  PdfReviewElement,
  PdfTagDimension,
  PdfTakeoffDefaults,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
} from "../../models/types/pdfTakeoff";
import { M2_TO_SF, M3_TO_CY, M_TO_LF, TONNE_TO_US_TON } from "./units";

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

/**
 * Work out the real-world mm per PDF point for one view, cross-checking the
 * stated scale against a written dimension when the AI found one.
 */
export const resolveViewScale = (page: PdfDraftPage, view: PdfDraftView): PdfPageScaleResult => {
  const printFactor = page.printScaleFactor && page.printScaleFactor > 0 ? page.printScaleFactor : 1;
  const paperMmPerPt = PT_TO_MM / printFactor;
  const stated = view.scale?.ratio && view.scale.ratio > 0 ? view.scale.ratio : null;
  const base = { pageIndex: page.pageIndex, viewId: view.id, system: view.scale?.system ?? null };
  const name = view.title ? `"${view.title}"` : `view ${view.id}`;

  let implied: number | null = null;
  if (view.scaleCheck) {
    const poly = page.polygons.find((p) => p.id === view.scaleCheck!.polygonId);
    if (poly && view.scaleCheck.dimensionMm > 0) {
      const lenPt =
        view.scaleCheck.edge === "width" ? poly.bbox[2] - poly.bbox[0] : poly.bbox[3] - poly.bbox[1];
      if (lenPt > 0) implied = view.scaleCheck.dimensionMm / (lenPt * paperMmPerPt);
    }
  }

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

  if (stated && implied) {
    const diff = Math.abs(implied - stated) / stated;
    if (diff <= SCALE_TOLERANCE) {
      return {
        ...base,
        ratioUsed: stated,
        mmPerPt: paperMmPerPt * stated,
        status: "verified",
        impliedRatio: round(implied, 2),
        message: `Stated 1:${stated} for ${name} matches a written dimension (1:${round(implied, 1)}).`,
      };
    }
    return {
      ...base,
      ratioUsed: stated,
      mmPerPt: paperMmPerPt * stated,
      status: "mismatch",
      impliedRatio: round(implied, 2),
      message:
        `Stated scale 1:${stated} for ${name} disagrees with a written dimension (implies 1:${round(implied, 1)}). ` +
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
      message: `Scale of ${name} read from the drawing but not cross-checked against a dimension.`,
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

/**
 * Compute quantities for one draft (one PDF file).
 */
export const computePdfTakeoff = (
  draft: PdfTakeoffDraft,
  options: PdfTakeoffOptions = {},
): PdfComputation => {
  const defaults: PdfTakeoffDefaults = { ...DEFAULT_PDF_TAKEOFF_DEFAULTS, ...(options.defaults || {}) };
  const warnings: string[] = [...(draft.warnings || [])];
  const elementResults: PdfElementResult[] = [];
  const pageScales: PdfPageScaleResult[] = [];
  const overlapWarnings: string[] = [];

  // Schedules on any sheet of the file apply to tagged elements on every sheet.
  const tagDims = new Map<string, PdfTagDimension>();
  for (const page of draft.pages) {
    for (const t of page.tagDimensions || []) {
      const k = normTag(t.tag);
      if (!k) continue;
      const prev = tagDims.get(k);
      tagDims.set(k, prev ? { ...t, ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v != null)) } as PdfTagDimension : t);
    }
  }

  let thicknessFromDrawing = 0;
  let thicknessFromUser = 0;
  let thicknessFromDefault = 0;
  let thicknessFromSchedule = 0;
  let deductionsApplied = 0;
  let scheduleSteelKg = 0;
  let scheduleSteelLengthM = 0;
  const scheduleNotes: string[] = [];
  const meshSteel: Record<string, { kg: number; lengthM: number; notes: string[] }> = {};
  let viewsMeasured = 0;
  let viewsSkipped = 0;

  for (const page of draft.pages) {
    const pageLabel = `p.${page.pageNumber}`;
    for (const w of page.warnings || []) warnings.push(`${draft.fileName} ${pageLabel}: ${w}`);

    // Bar schedules don't need a scale.
    for (const row of page.rebarSchedule || []) {
      if (!(row.diameterMm > 0 && row.numberOfBars > 0 && row.lengthMm > 0)) continue;
      const lengthM = (row.numberOfBars * row.lengthMm) / 1000;
      const kg = lengthM * barKgPerM(row.diameterMm);
      scheduleSteelKg += kg;
      scheduleSteelLengthM += lengthM;
      scheduleNotes.push(
        `${row.barMark ? `mark ${row.barMark} ` : ""}${row.numberOfBars}x${row.diameterMm}mm@${row.lengthMm} (${pageLabel})`,
      );
    }

    const polyById = new Map(page.polygons.map((p) => [p.id, p]));
    const views = viewsOf(page);
    const viewIdOf = (el: PdfReviewElement): string =>
      el.viewId || polyById.get(el.polygonId)?.viewId || views[0].id;

    for (const view of views) {
      const viewElements = (page.elements || []).filter(
        (e) => e.include && polyById.has(e.polygonId) && viewIdOf(e) === view.id,
      );
      const hasElements = viewElements.some((e) => e.elementType !== "other");
      if (!hasElements) continue;

      const scale = resolveViewScale(page, view);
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
          warnings.push(`${where}: opening ${opening.polygonId} is not inside a labelled element; ignored.`);
          continue;
        }
        const host = candidates[0].h;
        deductions.set(host.polygonId, (deductions.get(host.polygonId) || 0) + op.area_pt2);
        deductionsApplied++;
      }

      const viewResults: PdfElementResult[] = [];
      for (const el of hosts) {
        const poly = polyById.get(el.polygonId)!;
        const gross = poly.area_pt2 * areaFactor;
        const deducted = Math.min(gross, (deductions.get(el.polygonId) || 0) * areaFactor);
        const net = gross - deducted;

        const usesThickness = THICKNESS_TYPES.includes(el.elementType);
        const drawn = usesThickness ? el.thicknessMm : el.heightMm;
        let dimensionMm: number;
        let dimensionSource: PdfElementResult["dimensionSource"];
        let note: string | undefined;
        const fromTag = drawn && drawn > 0 ? null : tagDimensionFor(el, tagDims, usesThickness);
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
          note = fromTag.evidence ? `From schedule: ${fromTag.evidence}` : "From schedule";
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
        }

        let confidence = lowerConfidence(el.source === "user" ? "high" : el.confidence, scaleConfidence(scale.status));
        if (dimensionSource === "default") confidence = lowerConfidence(confidence, "low");

        viewResults.push({
          pageIndex: page.pageIndex,
          viewId: view.id,
          polygonId: el.polygonId,
          elementType: el.elementType,
          tag: el.tag,
          grossAreaM2: round(gross),
          deductedAreaM2: round(deducted),
          netAreaM2: round(net),
          dimensionMm,
          dimensionSource,
          volumeM3: round(net * (dimensionMm / 1000)),
          steelKg: 0,
          confidence,
          included: true,
          ...(note ? { note } : {}),
        });
      }

      // Linear elements measured along a dashed run: length x width x depth.
      const keptLines: Array<{ el: PdfReviewElement; pts: number[][]; widthMm: number }> = [];
      for (const el of lineEls) {
        const poly = polyById.get(el.polygonId)!;
        const lengthPt = poly.lengthPt ?? Math.hypot(poly.points[1][0] - poly.points[0][0], poly.points[1][1] - poly.points[0][1]);
        const lengthM = (lengthPt * scale.mmPerPt) / 1000;
        const isWall = el.elementType === "wall";
        // depth (beam/footing) or height (wall)
        const drawnDepth = isWall ? el.heightMm : el.thicknessMm;
        const tagDepth = drawnDepth && drawnDepth > 0 ? null : tagDimensionFor(el, tagDims, !isWall);
        let depthMm: number;
        let dimensionSource: PdfElementResult["dimensionSource"];
        if (drawnDepth && drawnDepth > 0) {
          depthMm = drawnDepth;
          dimensionSource = el.source === "user" ? "user" : "drawing";
          if (el.source === "user") thicknessFromUser++;
          else thicknessFromDrawing++;
        } else if (tagDepth) {
          depthMm = tagDepth.value;
          dimensionSource = "schedule";
          thicknessFromSchedule++;
        } else {
          depthMm = isWall
            ? defaults.storeyHeightMm
            : el.elementType === "beam"
              ? defaults.beamDepthMm
              : defaults.foundationThicknessMm;
          dimensionSource = "default";
          thicknessFromDefault++;
        }
        const drawnWidth = el.widthMm ?? (isWall ? el.thicknessMm : null);
        const widthFromTag = drawnWidth && drawnWidth > 0 ? null : tagWidthFor(el, tagDims);
        const widthMm = drawnWidth && drawnWidth > 0 ? drawnWidth : widthFromTag ?? defaults.beamWidthMm;
        const widthDefaulted = !(drawnWidth && drawnWidth > 0) && !widthFromTag;
        const notes: string[] = [];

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
            notes.push(`Downstand below ${slab.r.dimensionMm} mm slab (${depthMm} - ${slab.r.dimensionMm})`);
          }
        }
        if (widthDefaulted) notes.push(`Width ${widthMm} mm assumed`);
        keptLines.push({ el, pts: poly.points, widthMm });

        let confidence = lowerConfidence(el.source === "user" ? "high" : el.confidence, scaleConfidence(scale.status));
        if (dimensionSource === "default" || widthDefaulted) confidence = lowerConfidence(confidence, "low");
        const planArea = lengthM * (widthMm / 1000);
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
          volumeM3: round(planArea * (effectiveDepth / 1000)),
          steelKg: 0,
          confidence,
          included: true,
          lengthM: round(lengthM),
          widthMm,
          ...(notes.length ? { note: notes.join("; ") } : {}),
        });
      }

      // Mesh reinforcement callouts (estimated; uplift for laps/chairs/waste)
      for (const mesh of page.meshReinforcement || []) {
        const res = viewResults.find((r) => r.polygonId === mesh.polygonId);
        if (!res || !(mesh.diameterMm > 0 && mesh.spacingMm > 0)) continue;
        const layers = Math.max(1, Math.min(2, Math.round(mesh.layers || 1)));
        const directions = Math.max(1, Math.min(2, Math.round(mesh.directions || 1)));
        const lengthM = res.netAreaM2 * (1000 / mesh.spacingMm) * layers * directions;
        const kg = lengthM * barKgPerM(mesh.diameterMm) * (1 + upliftFor(res.elementType, options.upliftMap));
        res.steelKg = round(res.steelKg + kg, 2);
        const bucket = (meshSteel[res.elementType] ||= { kg: 0, lengthM: 0, notes: [] });
        bucket.kg += kg;
        bucket.lengthM += lengthM;
        bucket.notes.push(
          `${res.tag || res.polygonId}: ${mesh.diameterMm}mm@${mesh.spacingMm} x${layers} layer x${directions} way (${pageLabel})`,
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
            overlapWarnings.push(
              `${pageLabel}: ${a.elementType} ${a.tag || a.polygonId} overlaps ${b.elementType} ${b.tag || b.polygonId} — check for double counting`,
            );
          }
        }
      }

      elementResults.push(...viewResults);
    }
  }

  // ---- Summaries and BOQ ----
  const measured = elementResults.filter((r) => r.included);
  const byType = new Map<string, PdfElementResult[]>();
  for (const r of measured) {
    const key = BOQ_DESCRIPTIONS[r.elementType] || r.elementType;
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
      notes:
        `${rows.length} element(s)${tags ? ` [${tags}]` : ""}, net plan area ${area(
          rows.reduce((s, r) => s + r.netAreaM2, 0),
        )}${runLength > 0 ? `, ${len(runLength)} run` : ""}, ${dims}` +
        (low ? `; ${low} low-confidence — review` : "") +
        " (AI PDF takeoff)",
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
        overlap_warnings: overlapWarnings,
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
          warnings,
        },
      },
    },
    elements: elementResults,
    pageScales,
    warnings,
  };
};
