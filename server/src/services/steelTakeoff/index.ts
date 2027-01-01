export * from "./rulebook";
export * from "./records";
export * from "./facts";
export * from "./calculator";
export * from "./assemble";
export * from "./rulesDoc";
export * from "./links";
export * from "./edits";

import { assembleRecords, type Assembled } from "./assemble";
import { computeSteel, type SteelResult } from "./calculator";
import { applyEdits, type SteelEdits } from "./edits";
import type { SheetFacts } from "./facts";
import { STANDARD_RULEBOOK, type EngineerReference, type Rulebook, type SteelSettings } from "./rulebook";

export interface SteelTakeoff extends SteelResult {
  unread: Assembled["unread"];
  remarks: string[];
}

/** From what was read on the sheets to the steel result. No AI, no files. `settings` go before the rulebook's defaults. */
export const steelFromSheets = (
  sheets: SheetFacts[],
  opts: { rulebook?: Rulebook; settings?: Partial<SteelSettings>; reference?: EngineerReference | null; edits?: SteelEdits } = {},
): SteelTakeoff => {
  const book = opts.rulebook ?? STANDARD_RULEBOOK;
  const settings = { ...book.settings, ...opts.settings };
  const a = assembleRecords(sheets, settings, book.rules);
  return {
    ...computeSteel(applyEdits(a.records, opts.edits), { settings, rules: book.rules, reference: opts.reference, volumes: a.volumes }),
    unread: a.unread,
    remarks: a.remarks,
  };
};
