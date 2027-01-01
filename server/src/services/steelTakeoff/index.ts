export * from "./rulebook";
export * from "./records";
export * from "./facts";
export * from "./calculator";
export * from "./assemble";
export * from "./rulesDoc";

import { assembleRecords, type Assembled } from "./assemble";
import { computeSteel, type SteelResult } from "./calculator";
import type { SheetFacts } from "./facts";
import type { EngineerReference, SteelSettings } from "./rulebook";

export interface SteelTakeoff extends SteelResult {
  unread: Assembled["unread"];
  remarks: string[];
}

/** From what was read on the sheets to the steel result. No AI, no files. */
export const steelFromSheets = (
  sheets: SheetFacts[],
  opts: { settings?: Partial<SteelSettings>; reference?: EngineerReference | null } = {},
): SteelTakeoff => {
  const a = assembleRecords(sheets, opts.settings);
  return { ...computeSteel(a.records, { ...opts, volumes: a.volumes }), unread: a.unread, remarks: a.remarks };
};
