import {
  AggregatedBoqResult,
  DisciplineTrade,
  LayerMapping,
  PrescanResponse,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";

import { SteelUpliftFactors } from "src/shared/types/project";
import { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";

export const ENGINEER_MODE_KEY = "meterz.pdfReview.engineerMode";

const readEngineerMode = (): boolean => {
  try {
    return window.localStorage.getItem(ENGINEER_MODE_KEY) === "1";
  } catch {
    return false;
  }
};

export type BulkUploadStep = "stage" | "map-layers" | "review-pdf" | "results";

export interface BulkUploadState {
  stagedFiles: StagedFile[];
  formData: TenderFormData;
  isProcessing: boolean;
  currentFileIndex: number | null;
  aggregatedResult: AggregatedBoqResult | null;
  // Layer mapping pipeline
  currentStep: BulkUploadStep;
  prescanResult: PrescanResponse | null;
  layerMapping: LayerMapping;
  enableTextMining: boolean;
  // Project settings (synced from project context)
  steelUpliftFactors?: SteelUpliftFactors;
  // PDF + AI takeoff
  pdfTakeoff: PdfTakeoffBlock | null;
  /** Sheet preview images keyed by `${fileName}#${pageIndex}` (kept out of drafts). */
  pdfPreviews: Record<string, string>;
  /** True when drafts were edited since the last recompute. */
  pdfDirty: boolean;
  /** Review step: show the detailed per-sheet review instead of the summary. */
  pdfEngineerMode: boolean;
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
  prescanResult: null,
  layerMapping: {},
  enableTextMining: true,
  pdfTakeoff: null,
  pdfPreviews: {},
  pdfDirty: false,
  pdfEngineerMode: readEngineerMode(),
  engineerFigures: { steelT: null, concreteM3: null },
});
