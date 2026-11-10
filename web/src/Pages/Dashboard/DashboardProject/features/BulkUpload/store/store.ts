import { useState } from "react";
import { BulkUploadState, BulkUploadStep, ENGINEER_MODE_KEY, getBulkUploadInitialState } from "./state";
import {
  AggregatedBoqResult,
  FileUploadStatus,
  LayerMapping,
  PrescanResponse,
  QtoResult,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";
import { SteelUpliftFactors } from "src/shared/types/project";
import { PdfTakeoffBlock, PdfTakeoffDraft } from "src/shared/types/pdfTakeoff";

export interface BulkUploadStore {
  state: BulkUploadState;
  // File management
  addFiles: (files: StagedFile[]) => void;
  removeFile: (fileId: string) => void;
  updateFileStatus: (fileId: string, status: FileUploadStatus) => void;
  updateFileProgress: (fileId: string, progress: number, message?: string) => void;
  /** Replace the staged files (resuming a takeoff after a page reload). */
  setStagedFiles: (files: StagedFile[]) => void;
  setProjectId: (projectId: string | undefined) => void;
  updateFileResult: (fileId: string, result: QtoResult) => void;
  updateFileError: (fileId: string, error: string) => void;
  clearFiles: () => void;
  // Form management
  setFormData: (formData: TenderFormData) => void;
  // Processing state
  setIsProcessing: (isProcessing: boolean) => void;
  setCurrentFileIndex: (index: number | null) => void;
  // Results
  setAggregatedResult: (result: AggregatedBoqResult | null) => void;
  // Layer mapping pipeline
  setCurrentStep: (step: BulkUploadStep) => void;
  setPrescanResult: (result: PrescanResponse | null) => void;
  setLayerMapping: (mapping: LayerMapping) => void;
  setEnableTextMining: (enabled: boolean) => void;
  setSteelUpliftFactors: (factors: SteelUpliftFactors | undefined) => void;
  // PDF + AI takeoff
  setPdfTakeoff: (block: PdfTakeoffBlock | null) => void;
  setPdfPreviews: (previews: Record<string, string>) => void;
  updatePdfDraft: (fileName: string, update: (draft: PdfTakeoffDraft) => PdfTakeoffDraft) => void;
  setPdfDirty: (dirty: boolean) => void;
  setPdfEngineerMode: (on: boolean) => void;
  setEngineerFigures: (figures: BulkUploadState["engineerFigures"]) => void;
  // Reset
  reset: () => void;
}

const useBulkUploadStore = (): BulkUploadStore => {
  const initialState = getBulkUploadInitialState();
  const [state, setState] = useState<BulkUploadState>(initialState);

  // File management
  const addFiles = (files: StagedFile[]) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: [...prev.stagedFiles, ...files],
    }));
  };

  const removeFile = (fileId: string) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.filter((f) => f.id !== fileId),
    }));
  };

  const updateFileStatus = (fileId: string, status: FileUploadStatus) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) =>
        f.id === fileId ? { ...f, status } : f,
      ),
    }));
  };

  const updateFileProgress = (fileId: string, progress: number, message?: string) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) =>
        f.id === fileId
          ? { ...f, progress, progressMessage: message ?? f.progressMessage }
          : f,
      ),
    }));
  };

  const setStagedFiles = (files: StagedFile[]) => {
    setState((prev) => ({ ...prev, stagedFiles: files }));
  };

  const setProjectId = (projectId: string | undefined) => {
    setState((prev) => ({ ...prev, projectId }));
  };

  const updateFileResult = (fileId: string, result: QtoResult) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) =>
        f.id === fileId
          ? { ...f, qtoResult: result, status: FileUploadStatus.PARSED, progress: 100 }
          : f,
      ),
    }));
  };

  const updateFileError = (fileId: string, error: string) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) =>
        f.id === fileId
          ? { ...f, error, status: FileUploadStatus.ERROR }
          : f,
      ),
    }));
  };

  const clearFiles = () => {
    setState((prev) => ({
      ...prev,
      stagedFiles: [],
    }));
  };

  // Form management
  const setFormData = (formData: TenderFormData) => {
    setState((prev) => ({
      ...prev,
      formData,
    }));
  };

  // Processing state
  const setIsProcessing = (isProcessing: boolean) => {
    setState((prev) => ({
      ...prev,
      isProcessing,
    }));
  };

  const setCurrentFileIndex = (index: number | null) => {
    setState((prev) => ({
      ...prev,
      currentFileIndex: index,
    }));
  };

  // Results
  const setAggregatedResult = (result: AggregatedBoqResult | null) => {
    setState((prev) => ({
      ...prev,
      aggregatedResult: result,
    }));
  };

  // Layer mapping pipeline
  const setCurrentStep = (step: BulkUploadStep) => {
    setState((prev) => ({ ...prev, currentStep: step }));
  };

  const setPrescanResult = (result: PrescanResponse | null) => {
    setState((prev) => ({ ...prev, prescanResult: result }));
  };

  const setLayerMapping = (mapping: LayerMapping) => {
    setState((prev) => ({ ...prev, layerMapping: mapping }));
  };

  const setEnableTextMining = (enabled: boolean) => {
    setState((prev) => ({ ...prev, enableTextMining: enabled }));
  };

  const setSteelUpliftFactors = (factors: SteelUpliftFactors | undefined) => {
    setState((prev) => ({ ...prev, steelUpliftFactors: factors }));
  };

  // PDF + AI takeoff
  const setPdfTakeoff = (block: PdfTakeoffBlock | null) => {
    setState((prev) => ({ ...prev, pdfTakeoff: block }));
  };

  const setPdfPreviews = (previews: Record<string, string>) => {
    setState((prev) => ({ ...prev, pdfPreviews: previews }));
  };

  const updatePdfDraft = (
    fileName: string,
    update: (draft: PdfTakeoffDraft) => PdfTakeoffDraft,
  ) => {
    setState((prev) => {
      if (!prev.pdfTakeoff) return prev;
      return {
        ...prev,
        pdfDirty: true,
        pdfTakeoff: {
          ...prev.pdfTakeoff,
          files: prev.pdfTakeoff.files.map((f) =>
            f.fileName === fileName ? { ...f, draft: update(f.draft) } : f,
          ),
        },
      };
    });
  };

  const setPdfDirty = (dirty: boolean) => {
    setState((prev) => ({ ...prev, pdfDirty: dirty }));
  };

  const setPdfEngineerMode = (on: boolean) => {
    try {
      window.localStorage.setItem(ENGINEER_MODE_KEY, on ? "1" : "0");
    } catch {
      /* private window: remembered for this page only */
    }
    setState((prev) => ({ ...prev, pdfEngineerMode: on }));
  };

  const setEngineerFigures = (engineerFigures: BulkUploadState["engineerFigures"]) => {
    setState((prev) => ({ ...prev, engineerFigures }));
  };

  // Reset
  const reset = () => {
    setState((prev) => ({ ...getBulkUploadInitialState(), projectId: prev.projectId }));
  };

  return {
    state,
    addFiles,
    removeFile,
    updateFileStatus,
    updateFileProgress,
    setStagedFiles,
    setProjectId,
    updateFileResult,
    updateFileError,
    clearFiles,
    setFormData,
    setIsProcessing,
    setCurrentFileIndex,
    setAggregatedResult,
    setCurrentStep,
    setPrescanResult,
    setLayerMapping,
    setEnableTextMining,
    setSteelUpliftFactors,
    setPdfTakeoff,
    setPdfPreviews,
    updatePdfDraft,
    setPdfDirty,
    setPdfEngineerMode,
    setEngineerFigures,
    reset,
  };
};

export default useBulkUploadStore;
