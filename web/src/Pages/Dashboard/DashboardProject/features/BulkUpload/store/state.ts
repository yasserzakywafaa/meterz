import {
  AggregatedBoqResult,
  DisciplineTrade,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";

import { SteelUpliftFactors } from "src/shared/types/project";
import { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import { SteelImage } from "src/shared/types/steel";
import type { TakeoffProgress } from "./progress";

export type BulkUploadStep = "stage" | "review-pdf" | "review-cad" | "results";

export interface BulkUploadState {
  stagedFiles: StagedFile[];
  formData: TenderFormData;
  isProcessing: boolean;
  /** How far the running takeoff is; null while none runs. */
  progress: TakeoffProgress | null;
  currentFileIndex: number | null;
  aggregatedResult: AggregatedBoqResult | null;
  currentStep: BulkUploadStep;
  // Project settings (synced from project context)
  steelUpliftFactors?: SteelUpliftFactors;
  // PDF + AI takeoff
  pdfTakeoff: PdfTakeoffBlock | null;
  /** Pictures of the plans for the steel steps (kept over a recompute). */
  steelImages: SteelImage[];
  /** Totals from elsewhere that the user compares against (this session only). */
  referenceFigures: { steelT: number | null; concreteM3: number | null };
  /** Project the QTO runs for (background jobs are tagged with it, to resume after a reload). */
  projectId?: string;
}

export const getBulkUploadInitialState = (): BulkUploadState => ({
  stagedFiles: [],
  formData: {
    tenderReferenceId: "",
    submissionDeadline: "",
    discipline: DisciplineTrade.ALL,
  },
  isProcessing: false,
  progress: null,
  currentFileIndex: null,
  aggregatedResult: null,
  currentStep: "stage",
  pdfTakeoff: null,
  steelImages: [],
  referenceFigures: { steelT: null, concreteM3: null },
});
