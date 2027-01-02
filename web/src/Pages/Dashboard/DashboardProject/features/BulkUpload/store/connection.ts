import type END_POINTS from "src/application/shared/endpoints";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { PdfTakeoffResponse, QtoJobView } from "src/shared/types/pdfTakeoff";
import type { SharedResult, ShareRow } from "src/shared/types/share";
import type { Project } from "src/shared/types/project";
import type { UploadLimits } from "../uploadRules";
import type { TakeoffKind } from "./progress";

/** Links a visitor made in this browser, and how to make and stop one. */
export interface ResultLinks {
  mine: () => ShareRow[];
  /** Throws when it failed. */
  /** `run`: the record of the takeoff these numbers come from (`runId` of the result). */
  make: (request: { label: string; days: number; result: SharedResult; /** of the market prices in it */ country?: string; run?: string }) => Promise<ShareRow>;
  /** The links that are left. Throws when it failed. */
  stop: (id: string) => Promise<ShareRow[]>;
}

/** Drawings of a real project under an open licence, for a reader who has none at hand. */
export interface Sample {
  id: string;
  /** the names of its drawings */
  files: string[];
}
export interface SampleList {
  samples: Sample[];
  source: { title: string; author: string; url: string; licence: string; copyright: string };
}
export interface SampleDrawings {
  /** Those that can be opened now. */
  list: () => Promise<SampleList>;
  /** The takeoff of a sample, made in advance. Throws when it cannot be had. */
  open: (id: string) => Promise<PdfTakeoffResponse>;
  pdfUrl: (id: string, place: number) => string;
  licenceUrl: string;
}

/** `saved`: an older takeoff, when what was saved comes from that one. */
export interface FoundTakeoff {
  job: QtoJobView;
  saved?: QtoJobView | null;
}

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
  project?: { id: string; name?: string; tenderInfo?: Project["tenderInfo"]; /** as typed in the settings */ country?: string; steelUpliftFactors?: NonNullable<Project["settings"]>["steelUpliftFactors"] };
  /** Instead of starting here: takes the files to where the takeoff belongs (e.g. a new project). Throws when that failed. */
  startElsewhere?: (files: File[]) => Promise<void>;
  /** Sample drawings to try it with. Left out: none are offered. */
  samples?: SampleDrawings;
  /** To look at only: nothing is corrected, compared or started again. */
  readOnly?: boolean;
  /** Files brought along from another page, once: the takeoff starts with them at once. */
  incoming?: () => File[] | null;
  /** The takeoffs to go on with when the page is opened, running or finished, at most one of each kind. Throws when the server cannot be asked. */
  findJobs: () => Promise<FoundTakeoff[]>;
  /** Called with the id of a started takeoff, and with null once it is not needed any more. Left out: the server knows them. */
  rememberJob?: (kind: TakeoffKind, jobId: string | null) => void;
  /** Saves the result and resolves with false when it failed (a toast says why). `jobId`: its takeoff, so that its drawings stay with it. Left out: no save button. */
  save?: (result: AggregatedBoqResult, jobId?: string) => Promise<boolean>;
  /** A review by an engineer: a link with the steel rules and room for answers. `rules`: may see the steel rules, so may send them. Left out: no such link. */
  share?: { rules: boolean };
  /** Links to the numbers for readers without an account. Left out: this page keeps results in another way. */
  links?: ResultLinks;
  /** Instead of saving: what a reader without a project can do to keep the result. */
  keep?: { label: string; open: (result: AggregatedBoqResult, jobId?: string) => void };
}
