/** The steel review without React: which line belongs to which step and plan, its number on the drawing. */

import { roundToTotal } from "src/shared/utils/roundToTotal";
import type { SteelBox, SteelField, SteelKind, SteelLine, SteelTakeoff } from "src/shared/types/steel";

export type SteelStep = "mesh" | "additional" | "beams" | "columns";
export const STEEL_STEPS: SteelStep[] = ["mesh", "additional", "beams", "columns"];
/** The five steps, the last of them the total. */
export type ReviewView = SteelStep | "total";

/** An open line has no weight, an assumed one has it beside the total. */
export const inTotal = ({ status }: Pick<SteelLine, "status">) => status !== "open" && status !== "assumed";

/** Steel drawn only in sections has no place on a plan, so it is in no step but in the list of the total. */
export const stepOf = ({ rule, element }: Pick<SteelLine, "rule" | "element">): SteelStep | null =>
  element === "other" ? null : rule === "MESH" || rule === "SLAB-TOP" ? "mesh" : rule.startsWith("ADD-") || rule === "STAIR" || rule === "STARTER" ? "additional" : rule.startsWith("COLUMN-") || rule.startsWith("WALL") || rule === "FOOTING" ? "columns" : "beams";

/** The values of each kind of line, in the order of its formula. */
export const FIELDS: Record<SteelKind, SteelField[]> = {
  area: ["area_m2", "spacing_mm"],
  spread: ["width_mm", "spacing_mm", "length_mm"],
  count: ["count", "length_m"],
  links: ["perimeter_m", "run_m", "spacing_mm"],
};

/** Lines read at one place on the drawing: one number there, one row in the table. */
export interface SteelGroup {
  key: string;
  no: number;
  title: string;
  lines: SteelLine[];
  /** in the total */
  kg: number;
  /** open lines in it */
  open: number;
  /** assumed lines in it */
  assumed: number;
  places: SteelBox[];
}

export interface SteelPlan {
  key: string;
  sheet: string;
  page?: number;
  view?: string;
  floor: string;
  groups: SteelGroup[];
  kg: number;
  open: number;
  assumed: number;
}

/**
 * The weights as they are shown, to the cent of a kilogram: the total is shared out to the steps and
 * elements, then to the plans, the numbers on the drawing and the lines, so that the rows of every table
 * add up to the figure above them. Assumed steel is shared out the same way, from its own sum. Only what
 * is shown is rounded; the calculation is not.
 */
export const shownKg = (steel: Pick<SteelTakeoff, "lines" | "total_kg" | "assumed_kg">) => {
  const shown = new Map<string, number>();
  const levels: ((l: SteelLine) => string)[] = [(l) => `${stepOf(l)}|${l.element}`, planKey, groupKey, (l) => l.id];
  const share = (lines: SteelLine[], total: number, level: number) => {
    const parts = new Map<string, SteelLine[]>();
    for (const l of lines) {
      const key = levels[level](l);
      parts.set(key, [...(parts.get(key) ?? []), l]);
    }
    const lists = [...parts.values()];
    const kg = roundToTotal(lists.map((list) => list.reduce((a, l) => a + l.kg, 0)), total);
    lists.forEach((list, i) => (level === levels.length - 1 ? shown.set(list[0].id, kg[i]) : share(list, kg[i], level + 1)));
  };
  share(steel.lines.filter((l) => l.status !== "assumed"), steel.total_kg, 0);
  share(steel.lines.filter((l) => l.status === "assumed"), steel.assumed_kg ?? 0, 0);
  const sum = (lines: SteelLine[]) => Math.round(100 * lines.reduce((a, l) => a + (shown.get(l.id) ?? 0), 0)) / 100;
  /** of any set of lines: what of them is in the total */
  const of = (lines: SteelLine[]) => sum(lines.filter((l) => l.status !== "assumed"));
  return {
    total: Math.round(100 * steel.total_kg) / 100,
    of,
    /** of any set of lines: what of them is assumed */
    assumed: (lines: SteelLine[]) => sum(lines.filter((l) => l.status === "assumed")),
    step: (step: SteelStep) => of(steel.lines.filter((l) => stepOf(l) === step)),
    element: (element: string) => of(steel.lines.filter((l) => l.element === element)),
  };
};

const planKey = (l: SteelLine) => `${l.sheet}|${l.page}|${l.view}`;
const groupKey = (l: SteelLine) => `${planKey(l)}|${l.at ? l.at.join() : l.id}|${l.mark}`;
/** What comes before the bars: "B2 (250X600), 4.15 m: 2T16" → "B2 (250X600), 4.15 m". */
const headOf = (l: SteelLine) => (l.evidence.includes(": ") ? l.evidence.slice(0, l.evidence.indexOf(": ")) : "");
export const barsOf = (l: SteelLine) =>
  l.rule === "MESH" ? l.evidence.split(": ").pop()!.split(" ")[0] : headOf(l) ? l.evidence.slice(headOf(l).length + 2) : l.evidence;

export const plansOf = (steel: SteelTakeoff, step: SteelStep): SteelPlan[] => {
  const plans = new Map<string, SteelPlan>();
  const groups = new Map<string, SteelGroup>();
  for (const l of steel.lines) {
    if (stepOf(l) !== step) continue;
    let plan = plans.get(planKey(l));
    if (!plan) {
      plan = { key: planKey(l), sheet: l.sheet, page: l.page, view: l.view, floor: l.floor, groups: [], kg: 0, open: 0, assumed: 0 };
      plans.set(plan.key, plan);
    }
    const key = groupKey(l);
    let g = groups.get(key);
    if (!g) {
      g = { key, no: plan.groups.length + 1, title: "", lines: [], kg: 0, open: 0, assumed: 0, places: l.at ? [l.at, ...(l.also ?? [])] : [] };
      groups.set(key, g);
      plan.groups.push(g);
    }
    g.lines.push(l);
    if (inTotal(l)) {
      g.kg += l.kg;
      plan.kg += l.kg;
    }
    if (l.status === "assumed") {
      g.assumed++;
      plan.assumed++;
    }
    if (l.status === "open") {
      g.open++;
      plan.open++;
    }
  }
  for (const g of groups.values()) {
    const [first] = g.lines;
    // a column or footing mark stands for all its members, so its name is the mark
    g.title = first.rule === "MESH" && !first.mark ? [...new Set(g.lines.map(barsOf))].join(" / ") : g.lines.length === 1 ? first.evidence || first.mark : first.element === "column" || first.element === "footing" ? first.mark : headOf(first) || first.mark;
  }
  return [...plans.values()];
};

/** What was found: a column or footing mark stands for every place it is printed. */
export const foundIn = (plans: SteelPlan[], step: SteelStep): number =>
  plans.reduce((n, p) => n + (step === "columns" ? p.groups.reduce((m, g) => m + Math.max(1, g.places.length), 0) : p.groups.length), 0);

/** Values as they stand: of the measure, or what is known of an open line. */
export const valueOf = (l: SteelLine, f: SteelField): number | undefined => l.measure?.[f] ?? l.known?.[f];

/** The other open lines that miss the same thing: same mark, bar and reason. */
export const sameOpen = (steel: SteelTakeoff, l: SteelLine): SteelLine[] =>
  l.status === "open"
    ? steel.lines.filter((x) => x.id !== l.id && x.status === "open" && x.rule === l.rule && x.role === l.role && x.mark === l.mark && x.dia_mm === l.dia_mm && x.reason === l.reason)
    : [];

/** "1200", "1,200.5" or "1.2" as typed; null when it is not a number above 0. */
export const parseValue = (text: string): number | null => {
  const t = text.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".");
  const n = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."));
  return t && Number.isFinite(n) && n > 0 ? n : null;
};
