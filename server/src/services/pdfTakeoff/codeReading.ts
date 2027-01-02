/**
 * What the AI still has to read. The software reads beams, slabs, columns and footings of a plan
 * from its text, lines and schedules, with sizes and areas. A plan it has covered completely is not
 * sent to the AI at all; one where anything is missing, or where something is drawn that the
 * software does not take off (walls, rafts, piles, a plan for several floors), is read in full.
 */

import type { PdfPageExtraction, PdfPolygon, PdfSheetLabels, PdfViewExtraction } from "../../models/types/pdfTakeoff";
import { floorName, floorsNamed, type ReadView, type SteelElement } from "../steelTakeoff";
import type { SteelForSet } from "./steelForSet";

type CodeResult = Pick<SteelForSet, "concrete" | "concreteGaps" | "repeated">;

/** One plan for several floors: unless its title lists them, how many there are is for the AI to read. */
const SEVERAL_FLOORS = /\bTYP(ICAL|\.)|REPEATED|\bFLOORS\b|\b(TO|THRU|&|AND)\b.*FLOOR|متكرر/i;

/** A hatched shape as long and thin as a wall. */
const wallLike = (p: PdfPolygon, ptPerMm: number): boolean => {
  const [thin, long] = [p.bbox[2] - p.bbox[0], p.bbox[3] - p.bbox[1]].map((v) => v / ptPerMm).sort((a, b) => a - b);
  return !!p.hatched && thin >= 120 && thin <= 600 && long > 1500 && long > 4 * thin;
};

const WALL_MARK = /^(?:SW|RW|W|CORE)\s*-?\d{0,2}$/i;

/** Words and shapes on the plan that the software does not take off. Walls with their own rows in a schedule are taken off. */
const otherElements = (v: ReadView, code: CodeResult): string[] => {
  const marks = [...new Set((v.marks.wall ?? []).map((m) => m.mark))];
  const walls = marks.length > 0 && marks.every((mark) => code.concrete.some((m) => m.element === "wall" && m.mark === mark));
  return (v.other_elements ?? ["unknown"]).filter((x) => !(walls && (WALL_MARK.test(x) || x === "a filled shape as long as a wall")));
};

/** Why the AI has to read this plan; empty when the software covers it. */
export const notCovered = (v: ReadView, at: { sheet: string; page: number }, code: CodeResult | null, polygons: PdfPolygon[] = []): string[] => {
  const here = (x: { sheet?: string; page?: number; view?: string }) => x.sheet === at.sheet && x.page === at.page && x.view === v.view_id;
  if (!code) return ["nothing read"];
  // the second sheet of a floor, with its bars only: beams and thicknesses stand on the first one
  const floor = floorName(v.title);
  const beside = floor !== "-" && !v.beams.length && code.concrete.filter((m) => m.floor === floor && !here(m) && m.element !== "column");
  if (beside && beside.some((m) => m.element === "slab") && !code.concrete.some(here)) return [];
  const out: string[] = [];
  if (!v.scale) out.push("no scale");
  if (!v.title.trim()) out.push("no title");
  if (SEVERAL_FLOORS.test(v.title) && floorsNamed(v.title) === 1) out.push("a plan for several floors");
  if (v.scale && polygons.some((p) => p.view_id === v.view_id && wallLike(p, v.scale!.pt_per_mm))) out.push("also shows: hatched walls");
  const others = otherElements(v, code);
  if (others.length) out.push(`also shows: ${others.join(", ")}`);
  if (code.repeated.some(here)) return out;
  if (!code.concrete.some(here)) out.push("nothing measured");
  const gapOf = (element: SteelElement) => code.concreteGaps.find((g) => g.element === element && (here(g) || (!g.view && (element !== "column" || v.marks.column.length > 0))))?.reason;
  const noColumns = !code.concreteGaps.some((g) => g.element === "column");
  const drawn: [SteelElement, boolean][] = [
    ["footing", v.marks.footing.length > 0],
    // drawn columns without marks count only when no plan of the set has marks for them
    ["column", v.marks.column.length > 0 || (noColumns && !!v.columns?.length)],
    ["tie_beam", v.beams.some((b) => b.tie)],
    ["beam", v.beams.some((b) => !b.tie)],
    ["slab", v.mesh.length > 0 || v.marks.slab.length > 0 || v.thickness.length > 0],
  ];
  for (const [element, on] of drawn) {
    if (!on) continue;
    const gap = gapOf(element);
    if (gap) out.push(gap);
    else if (!code.concrete.some((m) => m.element === element && (element === "column" || here(m)))) out.push(`${element}: not measured`);
  }
  // every column drawn has to have its mark
  if (v.marks.column.length && v.marks.column.length < (v.columns?.length ?? 0)) out.push("columns without a mark");
  return out;
};

const NOT_A_PLAN = /\b(NOTES?|SCHEDULE|SECTION|DETAIL|LEGEND|ELEVATION)\b/i;
const TITLE_BLOCK = /\b(KEY\s*PLAN|SHEET\s(NO|NUMBER|TITLE)|DRAWING\s(NO|NUMBER|TITLE))\b/i;
const PLAN = /\b(PLAN|LAYOUT|GRUNDRISS)\b|مسقط/i;
/** "See plan", "typical part plan", an enlarged corner: the word, but no floor of the building */
const PART_OF_A_PLAN = /\b(SEE|IN|ON|PART|KEY)\s+PLANS?\b|\bTYPICAL\s+(PART|DETAIL)|\bCALL-?OUT\b|\b3D\b/i;
/** A floor is not drawn larger than this; details are. */
const SMALLEST_RATIO = 45;

const strong = (v: PdfViewExtraction) => v.scale_candidates.filter((c) => c.strong ?? c.has_scale_word);
const isTitleBlock = (page: PdfPageExtraction, v: PdfViewExtraction) => page.texts.some((t) => t.region === v.id && TITLE_BLOCK.test(t.text));

/** Could this part of the sheet be a plan the software knows nothing about? */
const maybePlan = (page: PdfPageExtraction, v: PdfViewExtraction): boolean => {
  if (v.title && NOT_A_PLAN.test(v.title)) return false;
  if (v.polygon_count + (v.line_count ?? 0) < 10 && !strong(v).length) return false;
  return !isTitleBlock(page, v);
};

/** A plan by its name: it says so, and it is not drawn as large as a detail. */
const namedPlan = (title: string, ratios: number[]) => PLAN.test(title) && !PART_OF_A_PLAN.test(title) && !(ratios.length && ratios.every((r) => r < SMALLEST_RATIO));

/** A plan without a name shows a floor: a handful of marks is a detail. */
const fullOfMarks = (v: ReadView) => v.mesh.length > 0 || v.beams.length >= 3 || v.marks.column.length + v.marks.footing.length + v.marks.slab.length >= 3;

/** The plans of a sheet by what the drawings themselves say, covered or not, each name once: title blocks repeat it. */
const plansOf = (page: PdfPageExtraction, covered: Set<string>): string[] => {
  const byId = new Map(page.views.map((v) => [v.id, v]));
  const own = (id: string) => !byId.has(id) || !isTitleBlock(page, byId.get(id)!);
  // a part without a name that lies on a plan is that plan
  const onAnother = (id: string) => {
    const b = byId.get(id)?.bbox;
    return !!b && page.views.some((o) => o.id !== id && o.title && Math.max(0, Math.min(b[2], o.bbox[2]) - Math.max(b[0], o.bbox[0])) * Math.max(0, Math.min(b[3], o.bbox[3]) - Math.max(b[1], o.bbox[1])) > 0.7 * (b[2] - b[0]) * (b[3] - b[1]));
  };
  const read = (page.rebar?.views ?? []).filter((v) => own(v.view_id) && (v.title.trim() ? namedPlan(v.title, v.scale ? [v.scale.ratio] : []) : fullOfMarks(v) && !onAnother(v.view_id))).map((v) => ({ id: v.view_id, title: v.title }));
  const named = page.views.filter((v) => v.title && !/\b(SCHEDULE|LEGEND|ELEVATION)\b/i.test(v.title) && v.polygon_count + (v.line_count ?? 0) >= 10 && namedPlan(v.title, strong(v).map((c) => c.ratio)) && own(v.id)).map((v) => ({ id: v.id, title: v.title! }));
  const names = new Map<string, string>();
  for (const { id, title } of [...read, ...named].sort((a, b) => Number(covered.has(b.id)) - Number(covered.has(a.id)))) {
    const name = title.toUpperCase().replace(/^[\d\W]+/, "").replace(/\W+/g, " ").trim() || id;
    if (!names.has(name)) names.set(name, id);
  }
  return [...names.values()];
};

export interface SheetToRead {
  /** the sheet itself: views, schedules, levels, notes */
  sheet: boolean;
  /** plans that need no AI */
  covered: Set<string>;
  /** how many plans on it the AI has to label; 0: notes, details and schedules, which only help to read the plans */
  plans: number;
}

export const whatToRead = (page: PdfPageExtraction, sheet: string, code: CodeResult | null): SheetToRead => {
  const at = { sheet, page: page.page_number };
  const covered = new Set((page.rebar?.views ?? []).filter((v) => !notCovered(v, at, code, page.polygons).length).map((v) => v.view_id));
  const open = plansOf(page, covered).filter((id) => !covered.has(id)).length;
  return { covered, plans: open, sheet: open > 0 || !covered.size || page.views.some((v) => !covered.has(v.id) && maybePlan(page, v)) };
};

/** What the AI costs: a sheet, and a plan on it with everything that follows (labels, links, check). */
export interface ReadingPrices { sheet: number; plan: number }

/**
 * The sheets the AI reads for the money there is. Sheets with plans that are not covered come first,
 * those with nothing measured before the others. Notes, details and schedules are read only to help with
 * such plans, from what is left. A set in which nobody finds a plan is read as it comes.
 * `left`: sheets with plans that were not chosen.
 */
export const chooseSheets = <T>(sheets: { item: T; read: SheetToRead; useful: number }[], limitUsd: number, prices: ReadingPrices, max = Infinity): { chosen: T[]; plans: number; left: number } => {
  const open = sheets.filter((s) => s.read.sheet);
  const anyPlan = sheets.some((s) => s.read.plans || s.read.covered.size);
  const first = (anyPlan ? open.filter((s) => s.read.plans) : open).sort((a, b) => b.useful - a.useful);
  const costOf = (s: (typeof open)[number]) => prices.sheet + Math.max(1, s.read.plans) * prices.plan;
  const chosen: T[] = [];
  let usd = 0;
  let plans = 0;
  for (const s of first) {
    // one sheet is always begun: its own calls are still checked against the limit
    if (chosen.length >= max || (chosen.length && usd + costOf(s) > limitUsd + 1e-9)) continue;
    usd += costOf(s);
    plans += Math.max(1, s.read.plans);
    chosen.push(s.item);
  }
  const left = first.length - chosen.length;
  if (chosen.length && anyPlan)
    for (const s of open.filter((x) => !x.read.plans).sort((a, b) => b.useful - a.useful)) {
      if (chosen.length >= max || usd + prices.sheet > limitUsd + 1e-9) break;
      usd += prices.sheet;
      chosen.push(s.item);
    }
  return { chosen, plans, left };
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
