/**
 * Turn the AI's "I can see an element here but it has no outline" answers
 * into measurable geometry.
 *
 * The AI gives a position on the image it was shown (percent of the tile);
 * software converts that to PDF points and snaps it to the drawing:
 *   point -> the unlabelled shape under it, else a rectangle of the scheduled
 *            size centred on the nearest column/shape centre;
 *   line  -> a line whose ends snap to nearby vertices (strip footing, beam);
 *   box   -> a rectangle.
 * Without a known size the element is kept out of totals ("needs size") so the
 * QS can enter it. Nothing is silently invented.
 */

import type {
  PdfDraftPolygon,
  PdfDraftView,
  PdfPageExtraction,
  PdfPlacement,
  PdfReviewElement,
  PdfTagDimension,
} from "../../models/types/pdfTakeoff";
import { pointInPolygon, PT_TO_MM } from "./PdfQuantityCalculator";
import { normTag } from "./setContext";

const SNAP_MM_PAPER = 3;

const rect = (cx: number, cy: number, w: number, h: number): number[][] => [
  [cx - w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2],
  [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2],
];

const shoelace = (pts: number[][]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
};

const bboxOf = (pts: number[][]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

export interface PlacementResult {
  polygons: PdfDraftPolygon[];
  elements: PdfReviewElement[];
  warnings: string[];
}

/**
 * @param page      extraction page (views with tile clip rectangles)
 * @param views     draft views (for the scale)
 * @param polygons  draft polygons so far (snapping targets)
 * @param elements  AI-labelled elements so far (to skip double reports)
 */
export const placeElements = (
  page: PdfPageExtraction,
  views: PdfDraftView[],
  polygons: PdfDraftPolygon[],
  elements: PdfReviewElement[],
  placements: Array<PdfPlacement & { viewId: string }>,
  tagDims: PdfTagDimension[],
  sheetFactor = 1,
): PlacementResult => {
  const out: PlacementResult = { polygons: [], elements: [], warnings: [] };
  const printFactor = page.print_scale_factor && page.print_scale_factor > 0 ? page.print_scale_factor : 1;
  const snapPt = SNAP_MM_PAPER / (PT_TO_MM / printFactor);
  const tags = new Map(tagDims.map((t) => [normTag(t.tag), t]));
  const labelled = new Set(elements.map((e) => e.polygonId));
  let k = 0;

  for (const pl of placements) {
    const view = page.views.find((v) => v.id === pl.viewId);
    const dview = views.find((v) => v.id === pl.viewId);
    if (!view) continue;
    const tile = pl.tile != null ? view.tiles[pl.tile] : view.tiles.length === 1 ? view.tiles[0] : undefined;
    const frame = tile?.clip ?? view.bbox;
    const toPt = (p: number[]) => [frame[0] + (p[0] / 100) * (frame[2] - frame[0]), frame[1] + (p[1] / 100) * (frame[3] - frame[1])];
    const pts = pl.points.map(toPt);
    const ratio = dview?.scale.ratio ? dview.scale.ratio * (dview.scale.source === "user" ? 1 : sheetFactor) : null;
    const mmPerPt = ratio ? (PT_TO_MM / printFactor) * ratio : null;
    const inView = polygons.filter((p) => p.viewId === pl.viewId);
    const tag = pl.tag ? tags.get(normTag(pl.tag)) : undefined;
    const where = `${pl.elementType}${pl.tag ? ` ${pl.tag}` : ""}`;

    // Already labelled by the AI (it reported the same element twice)?
    if (pl.shape === "point") {
      const hit = inView.find(
        (p) => p.kind !== "line" && labelled.has(p.id) && pointInPolygon(pts[0], p.points) &&
          elements.find((e) => e.polygonId === p.id)?.elementType === pl.elementType,
      );
      if (hit) continue;
    }

    const id = `p${page.page_number}-A${++k}`;
    const label = `A${k}`;
    const element: PdfReviewElement = {
      polygonId: id,
      viewId: pl.viewId,
      elementType: pl.elementType,
      tag: pl.tag,
      thicknessMm: pl.thicknessMm,
      heightMm: null,
      widthMm: pl.shape === "line" ? pl.widthMm : null,
      confidence: "medium",
      evidence: `Placed by AI${pl.evidence ? `: ${pl.evidence}` : ""}`.slice(0, 300),
      include: true,
      source: "ai-placed",
    };

    if (pl.shape === "line") {
      const vertices = inView.flatMap((p) => p.points);
      const snap = (p: number[]) => {
        let best = p;
        let bd = snapPt;
        for (const v of vertices) {
          const d = Math.hypot(v[0] - p[0], v[1] - p[1]);
          if (d < bd) {
            bd = d;
            best = v;
          }
        }
        return [best[0], best[1]];
      };
      const [a, b] = [snap(pts[0]), snap(pts[1])];
      const lengthPt = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (lengthPt < 2) continue;
      out.polygons.push({
        id, label, points: [a, b], area_pt2: 0, bbox: bboxOf([a, b]), centroid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        layer: null, viewId: pl.viewId, kind: "line", lengthPt, origin: "ai-placed",
      });
      out.elements.push(element);
      continue;
    }

    if (pl.shape === "box") {
      const [a, b] = pts;
      const points = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
      const area = shoelace(points);
      if (area < 1) continue;
      out.polygons.push({
        id, label, points, area_pt2: area, bbox: bboxOf(points), centroid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        layer: null, viewId: pl.viewId, origin: "ai-placed",
      });
      out.elements.push(element);
      continue;
    }

    // point: footprint from the answer, else the schedule
    const wMm = pl.widthMm ?? tag?.widthMm ?? null;
    const lMm = pl.lengthMm ?? tag?.lengthMm ?? wMm;
    const footprintPt2 = wMm && lMm && mmPerPt ? (wMm / mmPerPt) * (lMm / mmPerPt) : null;
    const maxArea = footprintPt2 ? footprintPt2 * 4 : 0.02 * (view.bbox[2] - view.bbox[0]) * (view.bbox[3] - view.bbox[1]);
    // not a column neck or a dimension dot: at least a quarter of the expected footprint, or 2 x 2 mm of paper
    const minArea = footprintPt2 ? footprintPt2 / 4 : Math.pow(2 / (PT_TO_MM / printFactor), 2);
    const under = inView
      .filter((p) => p.kind !== "line" && !labelled.has(p.id) && p.area_pt2 <= maxArea && p.area_pt2 >= minArea && pointInPolygon(pts[0], p.points))
      .sort((x, y) => x.area_pt2 - y.area_pt2)[0];
    if (under) {
      // an unlabelled shape is there after all: use it
      out.elements.push({ ...element, polygonId: under.id });
      labelled.add(under.id);
      continue;
    }
    // centre on the nearest shape centre (pads sit on columns)
    let c = pts[0];
    let bd = snapPt * 1.5;
    for (const p of inView) {
      if (p.kind === "line") continue;
      const d = Math.hypot(p.centroid[0] - c[0], p.centroid[1] - c[1]);
      if (d < bd) {
        bd = d;
        c = p.centroid;
      }
    }
    if (footprintPt2) {
      const points = rect(c[0], c[1], wMm! / mmPerPt!, lMm! / mmPerPt!);
      out.polygons.push({
        id, label, points, area_pt2: footprintPt2, bbox: bboxOf(points), centroid: [c[0], c[1]],
        layer: null, viewId: pl.viewId, origin: "ai-placed",
      });
      out.elements.push({
        ...element,
        evidence: `${element.evidence}; size ${wMm} x ${lMm} mm${pl.widthMm ? "" : " from schedule"}`.slice(0, 300),
      });
    } else {
      // no size known: a marker the QS completes
      const points = rect(c[0], c[1], 8, 8);
      out.polygons.push({
        id, label, points, area_pt2: 64, bbox: bboxOf(points), centroid: [c[0], c[1]],
        layer: null, viewId: pl.viewId, origin: "ai-placed",
      });
      out.elements.push({ ...element, needs: "size" });
      out.warnings.push(`${where} placed by AI without a size: enter its width/length to count it.`);
    }
  }
  return out;
};

/** How many times each tag-like word (PF1, C2, GB-1) is written in each view. */
export const countViewTags = (page: PdfPageExtraction): Record<string, Record<string, number>> => {
  const out: Record<string, Record<string, number>> = {};
  const re = /\b([A-Z]{1,4}-?\d{1,3}[A-Z]?)\b/g;
  for (const t of page.texts) {
    const region = t.region;
    if (!region || !page.views.some((v) => v.id === region)) continue;
    const bucket = (out[region] ||= {});
    for (const m of t.text.toUpperCase().matchAll(re)) {
      const k = m[1].replace(/\s+/g, "");
      bucket[k] = (bucket[k] || 0) + 1;
    }
  }
  for (const v of Object.keys(out)) {
    const entries = Object.entries(out[v]).sort((a, b) => b[1] - a[1]).slice(0, 200);
    out[v] = Object.fromEntries(entries);
  }
  return out;
};
