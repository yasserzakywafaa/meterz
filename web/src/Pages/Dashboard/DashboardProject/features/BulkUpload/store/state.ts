import type { AggregatedBoqResult, StagedFile } from "src/shared/types/bulkUpload";
import type { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import type { SteelImage } from "src/shared/types/steel";
import type { TakeoffKind, TakeoffProgress } from "./progress";

export type BulkUploadStep = "stage" | "results";

/** What one takeoff found. An upload with PDF drawings and DWG files or models has two; they are never added together. */
export interface TakeoffResult {
  aggregatedResult: AggregatedBoqResult;
  /** PDF drawings: what the quantities are calculated from */
  pdfTakeoff: PdfTakeoffBlock | null;
  /** Pictures of the plans for the steel steps (kept over a recompute). */
  steelImages: SteelImage[];
}

export interface BulkUploadData {
  stagedFiles: StagedFile[];
  /** A shown result is being calculated again, or the files are being handed over. */
  isProcessing: boolean;
  /** How far the running takeoffs are; empty while none runs. */
  progress: Partial<Record<TakeoffKind, TakeoffProgress>>;
  results: Partial<Record<TakeoffKind, TakeoffResult>>;
  /** Which of the results is on the screen. */
  shown: TakeoffKind | null;
  /** Why one of the two could not be done, said beside the other. */
  failed: Partial<Record<TakeoffKind, string>>;
}

/** The data with the shown result at hand. */
export interface BulkUploadState extends BulkUploadData {
  currentStep: BulkUploadStep;
  aggregatedResult: AggregatedBoqResult | null;
  pdfTakeoff: PdfTakeoffBlock | null;
  steelImages: SteelImage[];
}

export const getBulkUploadInitialState = (): BulkUploadData => ({
  stagedFiles: [],
  isProcessing: false,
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
    steelImages: result?.steelImages ?? [],
  };
};
