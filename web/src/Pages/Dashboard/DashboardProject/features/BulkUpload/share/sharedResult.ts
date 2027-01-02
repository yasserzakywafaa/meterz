import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { SharedResult } from "src/shared/types/share";
import { type ConcreteState, steelPartial } from "../resultFacts";

/** As on the server. */
export const SHARE_DAYS = [7, 30, 90];

export interface ShareChoices {
  files: boolean;
  /** one bar per rule, with its note from the drawing */
  examples: boolean;
}

/**
 * What goes into a link: the numbers on the page. Never the drawings, their pictures, positions, notes or
 * corrections; file names and bar notes only when chosen. The server keeps these fields and no others.
 */
export const sharedResultOf = (result: AggregatedBoqResult, concrete: ConcreteState | null, choices: ShareChoices): SharedResult => {
  const { steel, rebarSchedules } = result;
  /** a bar whose storey height rests on a second rule belongs to both */
  const linesOf = (rule: string) => (steel?.lines ?? []).filter((l) => (l.rule === rule || l.rests === rule) && l.status !== "open");
  const kg = (lines: { kg: number }[]) => lines.reduce((a, l) => a + l.kg, 0);
  return {
    steelT: result.totalSteel.weight_tonnes,
    concreteM3: result.totalConcrete.volume_m3,
    partial: steelPartial(result),
    items: (result.mergedBoq?.items ?? []).map(({ item_no, description, quantity, unit, allowance }) => ({ item_no, description, quantity, unit, ...(allowance ? { allowance } : {}) })),
    by_dia: rebarSchedules?.by_dia ?? steel?.by_dia ?? {},
    steel: steel
      ? {
          total_kg: steel.total_kg,
          unconfirmed_kg: steel.unconfirmed_kg,
          assumed_kg: steel.assumed_kg ?? 0,
          allowance_kg: steel.allowance?.kg ?? null,
          // the reason of bars shown only in sections names the sheet, which is the file name
          open: (steel.allowance?.items ?? steel.open.map((o) => ({ ...o, kg: null }))).map((o) => ({ element: o.element, what: o.what, reason: o.check === "sections" ? "sections" : o.reason, count: o.count, kg: o.kg })),
        }
      : null,
    concrete: concrete && { partial: concrete.partial, missing: concrete.missing, unread: concrete.unread, low: concrete.low },
    rules: [...new Set((steel?.lines ?? []).flatMap((l) => (l.rests ? [l.rule, l.rests] : [l.rule])))]
      .map((id) => ({ id, lines: linesOf(id) }))
      .filter((r) => r.lines.length)
      .map(({ id, lines }) => {
        const heaviest = lines.reduce((a, l) => (l.kg > a.kg ? l : a));
        return {
          id,
          counted: kg(lines.filter((l) => l.status !== "assumed")),
          assumed: kg(lines.filter((l) => l.status === "assumed")),
          lines: lines.length,
          ...(choices.examples ? { example: { note: heaviest.evidence, working: heaviest.working, kg: heaviest.kg } } : {}),
        };
      }),
    files: choices.files ? [...new Set(result.fileResults.map((f) => f.fileName))] : [],
  };
};
