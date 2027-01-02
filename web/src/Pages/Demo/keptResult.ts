import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { BoqDocument } from "src/shared/types/boq";
import { projectNameFrom } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload/uploadRules";
import { boqFromTakeoff } from "src/Pages/Dashboard/DashboardProject/boqFromTakeoff";

/** A demo takeoff a visitor wants to keep: it waits in this browser until they are signed in, for a day at most. */
export interface KeptResult {
  at: number;
  name: string;
  boq: BoqDocument;
  /** the takeoff it comes from: its drawings are copied into the project */
  takeoffId?: string;
}

const KEY = "meterz-demo-result";
const DAY_MS = 24 * 60 * 60 * 1000;

const write = (kept: KeptResult): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // no storage in this browser: the result stays on the demo page only
  }
};

export const keepResult = (result: AggregatedBoqResult, takeoffId?: string): void =>
  write({ at: Date.now(), name: projectNameFrom(result.fileResults.map((f) => f.fileName)), boq: boqFromTakeoff(result), takeoffId });

/** The kept result, once. `back` puts it back when it could not be saved. */
export const takeKeptResult = (): { kept: KeptResult; back: () => void } | null => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptResult | null;
    localStorage.removeItem(KEY);
    return kept?.boq?.items?.length && Date.now() - kept.at < DAY_MS ? { kept, back: () => write(kept) } : null;
  } catch {
    return null;
  }
};
