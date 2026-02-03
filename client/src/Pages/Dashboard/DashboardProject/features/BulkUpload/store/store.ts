import { useState } from "react";
import { BulkUploadState, getBulkUploadInitialState } from "./state";
import {
  AggregatedBoqResult,
  FileUploadStatus,
  LogEntry,
  QtoResult,
  StagedFile,
  TenderFormData,
} from "src/shared/types/bulkUpload";

export interface BulkUploadStore {
  state: BulkUploadState;
  // File management
  addFiles: (files: StagedFile[]) => void;
  removeFile: (fileId: string) => void;
  updateFileStatus: (fileId: string, status: FileUploadStatus) => void;
  updateFileProgress: (fileId: string, progress: number) => void;
  updateFileResult: (fileId: string, result: QtoResult) => void;
  updateFileError: (fileId: string, error: string) => void;
  clearFiles: () => void;
  // Form management
  updateFormField: <K extends keyof TenderFormData>(
    field: K,
    value: TenderFormData[K],
  ) => void;
  setFormData: (formData: TenderFormData) => void;
  // Processing state
  setIsProcessing: (isProcessing: boolean) => void;
  setCurrentFileIndex: (index: number | null) => void;
  // Results
  setAggregatedResult: (result: AggregatedBoqResult | null) => void;
  // Logs
  addLog: (log: LogEntry) => void;
  clearLogs: () => void;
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

  const updateFileProgress = (fileId: string, progress: number) => {
    setState((prev) => ({
      ...prev,
      stagedFiles: prev.stagedFiles.map((f) =>
        f.id === fileId ? { ...f, progress } : f,
      ),
    }));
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
  const updateFormField = <K extends keyof TenderFormData>(
    field: K,
    value: TenderFormData[K],
  ) => {
    setState((prev) => ({
      ...prev,
      formData: { ...prev.formData, [field]: value },
    }));
  };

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

  // Logs
  const addLog = (log: LogEntry) => {
    setState((prev) => ({
      ...prev,
      logs: [...prev.logs, log],
    }));
  };

  const clearLogs = () => {
    setState((prev) => ({
      ...prev,
      logs: [],
    }));
  };

  // Reset
  const reset = () => {
    setState(getBulkUploadInitialState());
  };

  return {
    state,
    addFiles,
    removeFile,
    updateFileStatus,
    updateFileProgress,
    updateFileResult,
    updateFileError,
    clearFiles,
    updateFormField,
    setFormData,
    setIsProcessing,
    setCurrentFileIndex,
    setAggregatedResult,
    addLog,
    clearLogs,
    reset,
  };
};

export default useBulkUploadStore;
