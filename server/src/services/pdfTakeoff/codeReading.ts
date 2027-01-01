/**
 * What the AI still has to read. The software reads beams, slabs, columns and footings of a plan
 * from its text, lines and schedules, with sizes and areas. A plan it has covered completely is not
 * sent to the AI at all; one where anything is missing, or where something is drawn that the
 * software does not take off (walls, rafts, piles, a plan for several floors), is read in full.
 */

import type { PdfPageExtraction, PdfPolygon, PdfSheetLabels, PdfViewExtraction } from "../../models/types/pdfTakeoff";
import type { ReadView, SteelElement } from "../steelTakeoff";
import type { SteelForSet } from "./steelForSet";

type CodeResult = Pick<SteelForSet, "concrete" | "concreteGaps" | "repeated">;

/** One plan for several floors: how many there are is for the AI to read. */
const SEVERAL_FLOORS = /\bTYP(ICAL|\.)|REPEATED|\bFLOORS\b|\b(TO|THRU|&|AND)\b.*FLOOR|متكرر/i;

/** A hatched shape as long and thin as a wall. */
const wallLike = (p: PdfPolygon, ptPerMm: number): boolean => {
  const [thin, long] = [p.bbox[2] - p.bbox[0], p.bbox[3] - p.bbox[1]].map((v) => v / ptPerMm).sort((a, b) => a - b);
  return !!p.hatched && thin >= 120 && thin <= 600 && long > 1500 && long > 4 * thin;
};

/** Why the AI has to read this plan; empty when the software covers it. */
export const notCovered = (v: ReadView, at: { sheet: string; page: number }, code: CodeResult | null, polygons: PdfPolygon[] = []): string[] => {
  const here = (x: { sheet: string; page: number; view: string }) => x.sheet === at.sheet && x.page === at.page && x.view === v.view_id;
  if (!code) return ["nothing read"];
  const out: string[] = [];
  if (!v.scale) out.push("no scale");
  if (!v.title.trim()) out.push("no title");
  if (SEVERAL_FLOORS.test(v.title)) out.push("a plan for several floors");
  if (v.scale && polygons.some((p) => p.view_id === v.view_id && wallLike(p, v.scale!.pt_per_mm))) out.push("also shows: hatched walls");
  // an older reader did not look for them
  if (!v.other_elements || v.other_elements.length) out.push(`also shows: ${v.other_elements?.join(", ") || "unknown"}`);
  if (code.repeated.some(here)) return out;
  if (!code.concrete.some(here)) out.push("nothing measured");
  const gaps = new Map(code.concreteGaps.map((g) => [g.element, g.reason]));
  const drawn: [SteelElement, boolean][] = [
    ["footing", v.marks.footing.length > 0],
    ["column", v.marks.column.length > 0 || !!v.columns?.length],
    ["tie_beam", v.beams.some((b) => b.tie)],
    ["beam", v.beams.some((b) => !b.tie)],
    ["slab", v.mesh.length > 0 || v.marks.slab.length > 0 || v.thickness.length > 0],
  ];
  for (const [element, on] of drawn) {
    if (!on) continue;
    const gap = gaps.get(element);
    if (gap) out.push(gap);
    else if (!code.concrete.some((m) => m.element === element && (element === "column" || here(m)))) out.push(`${element}: not measured`);
  }
  // every column drawn has to have its mark
  if (v.marks.column.length && v.marks.column.length < (v.columns?.length ?? 0)) out.push("columns without a mark");
  return out;
};

const NOT_A_PLAN = /\b(NOTES?|SCHEDULE|SECTION|DETAIL|LEGEND|ELEVATION)\b/i;
const TITLE_BLOCK = /\b(KEY PLAN|SHEET (NO|NUMBER|TITLE)|DRAWING (NO|NUMBER|TITLE))\b/i;

/** Could this part of the sheet be a plan the software knows nothing about? */
const maybePlan = (page: PdfPageExtraction, v: PdfViewExtraction): boolean => {
  if (v.title && NOT_A_PLAN.test(v.title)) return false;
  if (v.polygon_count + (v.line_count ?? 0) < 10 && !v.scale_candidates.some((c) => c.strong ?? c.has_scale_word)) return false;
  return !page.texts.some((t) => t.region === v.id && TITLE_BLOCK.test(t.text));
};

export interface SheetToRead {
  /** the sheet itself: views, schedules, levels, notes */
  sheet: boolean;
  /** plans that need no AI */
  covered: Set<string>;
}

export const whatToRead = (page: PdfPageExtraction, sheet: string, code: CodeResult | null): SheetToRead => {
  const at = { sheet, page: page.page_number };
  const covered = new Set((page.rebar?.views ?? []).filter((v) => !notCovered(v, at, code, page.polygons).length).map((v) => v.view_id));
  return { covered, sheet: !covered.size || page.views.some((v) => !covered.has(v.id) && maybePlan(page, v)) };
};

/** What the software says about the sheet, in the form of an AI answer. */
export const codeLabels = (page: PdfPageExtraction, covered: Set<string>): PdfSheetLabels => {
  const views = (page.rebar?.views ?? []).filter((v) => covered.has(v.view_id));
  return {
    pageIndex: page.index,
    sheetType: "plan",
    title: views.map((v) => v.title).join(" / ") || null,
    views: views.map((v) => ({
      viewId: v.view_id,
      kind: "plan",
      title: v.title,
      measure: false,
      scale: { ratio: v.scale!.ratio, sourceText: null, confidence: "high", system: "metric" },
      scaleCheck: null,
    })),
    elements: [],
    meshReinforcement: [],
    rebarSchedule: [],
    tagDimensions: [],
    warnings: [],
  };
};
