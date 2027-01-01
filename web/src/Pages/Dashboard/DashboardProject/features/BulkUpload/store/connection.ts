import type END_POINTS from "src/application/shared/endpoints";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Project } from "src/shared/types/project";

/**
 * What the takeoff is connected to. The upload, the progress and the quantities are the same on every page;
 * a page only brings its own connection: where the data comes from, its limits, and whether and where
 * the result can be saved. Nothing in this feature may ask which page it is on.
 */
export interface TakeoffConnection {
  endpoints: { [K in keyof (typeof END_POINTS)["DEMO"]["QTO"]]: (typeof END_POINTS)["DEMO"]["QTO"][K] };
  limits: {
    maxFiles: number;
    /** All files of one takeoff together. */
    maxTotalMB?: number;
    /** Shown in the drop zone instead of the usual limits. */
    hint?: string;
  };
  /** The project the takeoff belongs to, with the settings it uses. */
  project?: { id: string; tenderInfo?: Project["tenderInfo"]; steelUpliftFactors?: NonNullable<Project["settings"]>["steelUpliftFactors"] };
  /** The PDF takeoff to go on with after a reload, running or just finished. Throws when the server cannot be asked. */
  findJob: () => Promise<QtoJobView | null>;
  /** Called with the id of a started PDF takeoff, and with null once it is not needed any more. */
  rememberJob: (jobId: string | null) => void;
  /** Where this reader can confirm a steel rule. Left out: shown as awaiting confirmation only. */
  steelRulesPath?: string;
  /** Saves the result and resolves with false when it failed (a toast says why). Left out: no save button. */
  save?: (result: AggregatedBoqResult) => Promise<boolean>;
  /** Instead of saving: what a reader without a project can do to keep the result. */
  keep?: { label: string; open: () => void };
}
