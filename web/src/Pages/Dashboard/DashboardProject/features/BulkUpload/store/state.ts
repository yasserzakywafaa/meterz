import {
  AggregatedBoqResult,
  DisciplineTrade,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";

export interface BulkUploadState {
  stagedFiles: StagedFile[];
  formData: TenderFormData;
  isProcessing: boolean;
  currentFileIndex: number | null;
  aggregatedResult: AggregatedBoqResult | null;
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
});
