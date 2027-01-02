export * from "./rulebook";
export * from "./records";
export * from "./facts";
export * from "./calculator";
export * from "./assemble";
export * from "./rulesDoc";
export * from "./links";
export * from "./edits";
export * from "./decisions";
export * from "./allowance";

import { allowanceOf, type SteelAllowance } from "./allowance";
import { assembleRecords, type Assembled } from "./assemble";
import { computeSteel, type SteelResult } from "./calculator";
import { decisionsOf, type SteelDecision } from "./decisions";
import { applyEdits, applySectionChecks, type ComparedSections, type SectionCheck, type SteelEdits } from "./edits";
import type { SheetFacts } from "./facts";
import { STANDARD_RULEBOOK, type ReferenceTotal, type Rulebook, type SteelSettings } from "./rulebook";

export interface SteelTakeoff extends SteelResult {
  /** what a person has to decide, the largest first */
  decisions: SteelDecision[];
  /** a rough weight for the bars that are not counted: beside the total, never in it */
  allowance: SteelAllowance;
  /** sheets whose sections were compared with the plans, nothing missing */
  compared: ComparedSections[];
  /** concrete of the same plans and schedules */
  concrete: Assembled["concrete"];
  concreteGaps: Assembled["concreteGaps"];
  concreteMissing: Assembled["concreteMissing"];
  repeated: Assembled["repeated"];
  unread: Assembled["unread"];
  remarks: string[];
}

/** From what was read on the sheets to the steel result. No AI, no files. `settings` go before the rulebook's defaults. */
export const steelFromSheets = (
  sheets: SheetFacts[],
  opts: { rulebook?: Rulebook; settings?: Partial<SteelSettings>; reference?: ReferenceTotal | null; edits?: SteelEdits; checks?: Record<string, SectionCheck> } = {},
): SteelTakeoff => {
  const book = opts.rulebook ?? STANDARD_RULEBOOK;
  const settings = { ...book.settings, ...opts.settings };
  const a = assembleRecords(sheets, settings, book.rules);
  const { records, compared } = applySectionChecks(applyEdits(a.records, opts.edits), opts.checks);
  const result = computeSteel(records, { settings, rules: book.rules, reference: opts.reference, volumes: a.volumes });
  const decisions = decisionsOf(result.lines, result.open, book.rules, settings);
  return {
    ...result,
    decisions,
    allowance: allowanceOf(decisions),
    compared,
    concrete: a.concrete,
    concreteGaps: a.concreteGaps,
    concreteMissing: a.concreteMissing,
    repeated: a.repeated,
    unread: a.unread,
    remarks: a.remarks,
  };
};
