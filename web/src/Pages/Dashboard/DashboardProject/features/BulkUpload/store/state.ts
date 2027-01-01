import {
  AggregatedBoqResult,
  DisciplineTrade,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";

import { SteelUpliftFactors } from "src/shared/types/project";
import { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import { SteelImage } from "src/shared/types/steel";

export type BulkUploadStep = "stage" | "review-pdf" | "review-cad" | "results";

export interface BulkUploadState {
  stagedFiles: StagedFile[];
  formData: TenderFormData;
  isProcessing: boolean;
  currentFileIndex: number | null;
  aggregatedResult: AggregatedBoqResult | null;
  currentStep: BulkUploadStep;
  // Project settings (synced from project context)
  steelUpliftFactors?: SteelUpliftFactors;
  // PDF + AI takeoff
  pdfTakeoff: PdfTakeoffBlock | null;
  /** Sheet preview images keyed by `${fileName}#${pageIndex}` (kept out of drafts). */
  pdfPreviews: Record<string, string>;
  /** Pictures of the plans for the steel steps (kept over a recompute). */
  steelImages: SteelImage[];
  /** True when drafts were edited since the last recompute. */
  pdfDirty: boolean;
  /** The engineer's own figures the user compares against (this session only). */
  engineerFigures: { steelT: number | null; concreteM3: number | null };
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
  currentFileIndex: null,
  aggregatedResult: null,
  currentStep: "stage",
  pdfTakeoff: null,
  pdfPreviews: {},
  steelImages: [],
  pdfDirty: false,
  engineerFigures: { steelT: null, concreteM3: null },
});
