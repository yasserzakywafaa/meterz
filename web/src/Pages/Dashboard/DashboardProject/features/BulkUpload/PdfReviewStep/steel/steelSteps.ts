/** The steel lines without React: their kind, their bars, and their weights as shown. */

import { roundToTotal } from "src/shared/utils/roundToTotal";
import type { SteelField, SteelKind, SteelLine, SteelTakeoff } from "src/shared/types/steel";

export type SteelStep = "mesh" | "additional" | "beams" | "columns";

/** What kind of reinforcement a line is. Steel drawn only in sections has no place on a plan, so it has none. */
export const stepOf = ({ rule, element }: Pick<SteelLine, "rule" | "element">): SteelStep | null =>
  element === "other" ? null : rule === "MESH" || rule === "SLAB-TOP" ? "mesh" : rule.startsWith("ADD-") || rule === "STAIR" || rule === "STARTER" ? "additional" : rule.startsWith("COLUMN-") || rule.startsWith("WALL") || rule === "FOOTING" ? "columns" : "beams";

/** The values of each kind of line, in the order of its formula. */
export const FIELDS: Record<SteelKind, SteelField[]> = {
  area: ["area_m2", "spacing_mm"],
  spread: ["width_mm", "spacing_mm", "length_mm"],
  count: ["count", "length_m"],
  links: ["perimeter_m", "run_m", "spacing_mm"],
};

/**
 * The weights as they are shown, to the cent of a kilogram: the total is shared out to the elements,
 * then to the plans, the places on the drawing and the lines, so that the rows of every table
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
    element: (element: string) => of(steel.lines.filter((l) => l.element === element)),
  };
};

export type ShownKg = ReturnType<typeof shownKg>;

const planKey = (l: SteelLine) => `${l.sheet}|${l.page}|${l.view}`;
const groupKey = (l: SteelLine) => `${planKey(l)}|${l.at ? l.at.join() : l.id}|${l.mark}`;
/** What comes before the bars: "B2 (250X600), 4.15 m: 2T16" → "B2 (250X600), 4.15 m". */
export const headOf = (l: SteelLine) => (l.evidence.includes(": ") ? l.evidence.slice(0, l.evidence.indexOf(": ")) : "");
export const barsOf = (l: SteelLine) =>
  l.rule === "MESH" ? l.evidence.split(": ").pop()!.split(" ")[0] : headOf(l) ? l.evidence.slice(headOf(l).length + 2) : l.evidence;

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
