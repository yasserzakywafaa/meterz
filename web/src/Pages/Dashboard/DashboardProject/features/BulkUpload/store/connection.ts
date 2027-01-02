import type END_POINTS from "src/application/shared/endpoints";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Project } from "src/shared/types/project";
import type { UploadLimits } from "../uploadRules";

/**
 * What the takeoff is connected to. The upload, the progress and the quantities are the same on every page;
 * a page only brings its own connection: where the data comes from, its limits, and whether and where
 * the result can be saved. Nothing in this feature may ask which page it is on.
 */
export interface TakeoffConnection {
  endpoints: { [K in keyof (typeof END_POINTS)["DEMO"]["QTO"]]: (typeof END_POINTS)["DEMO"]["QTO"][K] };
  limits: UploadLimits & {
    /** Shown in the drop zone instead of the usual limits. */
    hint?: string;
  };
  /** The project the takeoff belongs to, with the settings it uses. */
  project?: { id: string; tenderInfo?: Project["tenderInfo"]; steelUpliftFactors?: NonNullable<Project["settings"]>["steelUpliftFactors"] };
  /** Instead of starting here: takes the files to where the takeoff belongs (e.g. a new project). Throws when that failed. */
  startElsewhere?: (files: File[]) => Promise<void>;
  /** Files brought along from another page, once: the takeoff starts with them at once. */
  incoming?: () => File[] | null;
  /** The PDF takeoff to go on with after a reload, running or just finished. Throws when the server cannot be asked. */
  findJob: () => Promise<QtoJobView | null>;
  /** Called with the id of a started PDF takeoff, and with null once it is not needed any more. */
  rememberJob: (jobId: string | null) => void;
  /** Where this reader can confirm a steel rule. Left out: shown as awaiting confirmation only. */
  steelRulesPath?: string;
  /** Saves the result and resolves with false when it failed (a toast says why). Left out: no save button. */
  save?: (result: AggregatedBoqResult) => Promise<boolean>;
  /** Left out: this reader cannot make a link to the result. `rules`: may see the steel rules, so may share them. */
  share?: { rules: boolean };
  /** Instead of saving: what a reader without a project can do to keep the result. */
  keep?: { label: string; open: (result: AggregatedBoqResult) => void };
}
