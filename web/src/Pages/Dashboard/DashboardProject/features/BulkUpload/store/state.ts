import type { AggregatedBoqResult, StagedFile } from "src/shared/types/bulkUpload";
import type { PdfTakeoffBlock, QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Drawing } from "src/shared/types/drawing";
import type { TakeoffKind, TakeoffProgress } from "./progress";

export type BulkUploadStep = "stage" | "results";

/** What one takeoff found. An upload with PDF drawings and DWG files or models has two; they are never added together. */
export interface TakeoffResult {
  aggregatedResult: AggregatedBoqResult;
  /** PDF drawings: what the quantities are calculated from */
  pdfTakeoff: PdfTakeoffBlock | null;
  /** The drawings with the place of every element (kept over a recompute). */
  drawings: Drawing[];
  /** The takeoff on the server, which keeps the uploaded files. None for a sample. */
  job?: QtoJobView;
}

export interface BulkUploadData {
  stagedFiles: StagedFile[];
  /** A shown result is being calculated again, or the files are being handed over. */
  isProcessing: boolean;
  /** A finished takeoff is being fetched. */
  opening: boolean;
  /** Beside the shown takeoff of a kind, the other one that is kept: the one in the project's bill of quantities, or the newer one. */
  other: Partial<Record<TakeoffKind, { job: QtoJobView; newer: boolean }>>;
  /** How far the running takeoffs are; empty while none runs. */
  progress: Partial<Record<TakeoffKind, TakeoffProgress>>;
  results: Partial<Record<TakeoffKind, TakeoffResult>>;
  /** Which of the results is on the screen. */
  shown: TakeoffKind | null;
  /** The country of the market prices: its code, or what the project says. */
  country: string;
  /** Why one of the two could not be done, said beside the other. */
  failed: Partial<Record<TakeoffKind, string>>;
}

/** The data with the shown result at hand. */
export interface BulkUploadState extends BulkUploadData {
  currentStep: BulkUploadStep;
  aggregatedResult: AggregatedBoqResult | null;
  pdfTakeoff: PdfTakeoffBlock | null;
  drawings: Drawing[];
}

export const getBulkUploadInitialState = (country = ""): BulkUploadData => ({
  country,
  stagedFiles: [],
  isProcessing: false,
  opening: false,
  other: {},
  progress: {},
  results: {},
  shown: null,
  failed: {},
});

export const withShown = (data: BulkUploadData): BulkUploadState => {
  const result = data.shown && data.results[data.shown];
  return {
    ...data,
    currentStep: result ? "results" : "stage",
    aggregatedResult: result?.aggregatedResult ?? null,
    pdfTakeoff: result?.pdfTakeoff ?? null,
    drawings: result?.drawings ?? [],
  };
};
