import { useState } from "react";
import type { TakeoffProgress } from "./progress";
import { BulkUploadState, BulkUploadStep, getBulkUploadInitialState } from "./state";
import {
  AggregatedBoqResult,
  FileUploadStatus,
  QtoResult,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";
import { SteelUpliftFactors } from "src/shared/types/project";
import { PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import { SteelImage } from "src/shared/types/steel";

export interface BulkUploadStore {
  state: BulkUploadState;
  // File management
  addFiles: (files: StagedFile[]) => void;
  removeFile: (fileId: string) => void;
  updateFileStatus: (fileId: string, status: FileUploadStatus) => void;
  /** The same status for every staged file. */
  setAllFileStatus: (status: FileUploadStatus) => void;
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
  /** Changes the progress of the running takeoff; null when it is over. */
  setProgress: (change: TakeoffProgress | null | ((progress: TakeoffProgress) => TakeoffProgress)) => void;
  setCurrentFileIndex: (index: number | null) => void;
  // Results
  setAggregatedResult: (result: AggregatedBoqResult | null) => void;
  // Layer mapping pipeline
  setCurrentStep: (step: BulkUploadStep) => void;
  setSteelUpliftFactors: (factors: SteelUpliftFactors | undefined) => void;
  // PDF + AI takeoff
  setPdfTakeoff: (block: PdfTakeoffBlock | null) => void;
  setSteelImages: (images: SteelImage[]) => void;
  setReferenceFigures: (figures: BulkUploadState["referenceFigures"]) => void;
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

  const setAllFileStatus = (status: FileUploadStatus) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) => (f.status === status ? f : { ...f, status })),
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
          ? { ...f, qtoResult: result, status: FileUploadStatus.PARSED }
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

  const setProgress: BulkUploadStore["setProgress"] = (change) => {
    setState((prev) => ({
      ...prev,
      progress: typeof change !== "function" ? change : prev.progress && change(prev.progress),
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

  const setSteelUpliftFactors = (factors: SteelUpliftFactors | undefined) => {
    setState((prev) => ({ ...prev, steelUpliftFactors: factors }));
  };

  // PDF + AI takeoff
  const setPdfTakeoff = (block: PdfTakeoffBlock | null) => {
    setState((prev) => ({ ...prev, pdfTakeoff: block }));
  };

  const setSteelImages = (steelImages: SteelImage[]) => {
    setState((prev) => ({ ...prev, steelImages }));
  };

  const setReferenceFigures = (referenceFigures: BulkUploadState["referenceFigures"]) => {
    setState((prev) => ({ ...prev, referenceFigures }));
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
    setAllFileStatus,
    setStagedFiles,
    setProjectId,
    updateFileResult,
    updateFileError,
    clearFiles,
    setFormData,
    setIsProcessing,
    setProgress,
    setCurrentFileIndex,
    setAggregatedResult,
    setCurrentStep,
    setSteelUpliftFactors,
    setPdfTakeoff,
    setSteelImages,
    setReferenceFigures,
    reset,
  };
};

export default useBulkUploadStore;
