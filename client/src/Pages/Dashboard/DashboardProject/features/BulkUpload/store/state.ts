import {
  AggregatedBoqResult,
  DisciplineTrade,
  LayerInfo,
  LayerMapping,
  PrescanResponse,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";
import { SteelUpliftFactors } from "src/shared/types/project";

export type BulkUploadStep = "stage" | "map-layers" | "results";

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
  enableTextMining: false,
});
