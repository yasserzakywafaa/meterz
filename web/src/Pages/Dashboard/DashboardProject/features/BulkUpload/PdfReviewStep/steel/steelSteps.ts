/** The steel review without React: which line belongs to which step and plan, its number on the drawing, and edits. */

import type { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import type { SteelBox, SteelEdit, SteelField, SteelKind, SteelLine, SteelTakeoff } from "src/shared/types/steel";

export type SteelStep = "mesh" | "additional" | "beams" | "columns";
export const STEEL_STEPS: SteelStep[] = ["mesh", "additional", "beams", "columns"];

/** Steel drawn only in sections has no place on a plan, so it is in no step but in the list of the total. */
export const stepOf = ({ rule, element }: Pick<SteelLine, "rule" | "element">): SteelStep | null =>
  element === "other" ? null : rule === "MESH" ? "mesh" : rule.startsWith("ADD-") ? "additional" : rule.startsWith("COLUMN-") || rule === "FOOTING" ? "columns" : "beams";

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
  kg: number;
  /** open lines in it */
  open: number;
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
}

const planKey = (l: SteelLine) => `${l.sheet}|${l.page}|${l.view}`;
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
      plan = { key: planKey(l), sheet: l.sheet, page: l.page, view: l.view, floor: l.floor, groups: [], kg: 0, open: 0 };
      plans.set(plan.key, plan);
    }
    const key = `${plan.key}|${l.at ? l.at.join() : l.id}|${l.mark}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, no: plan.groups.length + 1, title: "", lines: [], kg: 0, open: 0, places: l.at ? [l.at, ...(l.also ?? [])] : [] };
      groups.set(key, g);
      plan.groups.push(g);
    }
    g.lines.push(l);
    g.kg += l.kg;
    plan.kg += l.kg;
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

/** Set (or with null, take back) corrections. They are kept in the draft of the file the line is from. */
export const withSteelEdits = (block: PdfTakeoffBlock, steel: SteelTakeoff, edits: Record<string, SteelEdit | null>): PdfTakeoffBlock => {
  const lineOf = new Map(steel.lines.map((l) => [l.id, l]));
  const fileOf = new Map(steel.sheets.map((s, i) => [s.sheet, i]));
  return {
    ...block,
    files: block.files.map((file, i) => {
      const mine = Object.entries(edits).filter(([id]) => fileOf.get(lineOf.get(id)?.sheet ?? "") === i);
      if (!mine.length) return file;
      const next = { ...file.draft.steelEdits };
      for (const [id, e] of mine) {
        if (e) next[id] = e.leave_out ? e : { ...next[id], ...e, leave_out: undefined };
        else delete next[id];
      }
      return { ...file, draft: { ...file.draft, steelEdits: next } };
    }),
  };
};

/** "1200", "1,200.5" or "1.2" as typed; null when it is not a number above 0. */
export const parseValue = (text: string): number | null => {
  const t = text.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".");
  const n = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."));
  return t && Number.isFinite(n) && n > 0 ? n : null;
};
