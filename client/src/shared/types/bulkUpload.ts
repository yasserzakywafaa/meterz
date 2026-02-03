// Bulk Upload Types for QTO Processing

export enum FileUploadStatus {
  PENDING = "pending",
  UPLOADING = "uploading",
  PARSING = "parsing",
  PARSED = "parsed",
  ERROR = "error",
}

export enum DisciplineTrade {
  STRUCTURAL = "structural",
  ARCHITECTURAL = "architectural",
  MEP = "mep",
  CIVIL = "civil",
  ALL = "all",
}

export interface QtoSummary {
  concrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2?: number;
  };
  steel: {
    length_m: number;
    weight_tonnes: number;
  };
}

export interface BoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

export interface QtoResult {
  success: boolean;
  qto: {
    summary: QtoSummary;
  };
  boq: {
    items: BoqItem[];
  };
  metadata?: Record<string, unknown>;
  error?: string;
}

export interface StagedFile {
  id: string;
  file: File;
  name: string;
  size: number;
  status: FileUploadStatus;
  progress: number;
  error?: string;
  qtoResult?: QtoResult;
}

export interface TenderFormData {
  tenderReferenceId: string;
  submissionDeadline: string;
  discipline: DisciplineTrade;
}

export interface FileResult {
  fileName: string;
  qtoResult: QtoResult;
}

export interface AggregatedBoqResult {
  totalConcrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2: number;
  };
  totalSteel: {
    length_m: number;
    weight_tonnes: number;
  };
  fileResults: FileResult[];
  metadata: {
    filesProcessed: number;
    tenderReferenceId?: string;
    discipline?: string;
  };
}

// SSE Event Types
export type LogLevel = "info" | "success" | "error" | "debug" | "header";

export interface LogEntry {
  message: string;
  level: LogLevel;
  timestamp: string;
  fileIndex?: number;
}

export interface SSEFileStartEvent {
  event: "file_start";
  fileIndex: number;
  fileName: string;
  totalFiles: number;
}

export interface SSELogEvent {
  event: "log";
  fileIndex?: number;
  message: string;
}

export interface SSEFileProgressEvent {
  event: "file_progress";
  fileIndex: number;
  progress: number;
}

export interface SSEFileCompleteEvent {
  event: "file_complete";
  fileIndex: number;
  payload: QtoResult;
}

export interface SSEFileErrorEvent {
  event: "file_error";
  fileIndex: number;
  error: string;
}

export interface SSEBatchCompleteEvent {
  event: "batch_complete";
  aggregatedResult: AggregatedBoqResult;
}

export type SSEEvent =
  | SSEFileStartEvent
  | SSELogEvent
  | SSEFileProgressEvent
  | SSEFileCompleteEvent
  | SSEFileErrorEvent
  | SSEBatchCompleteEvent;

// Bulk Upload State
export interface BulkUploadState {
  stagedFiles: StagedFile[];
  formData: TenderFormData;
  isProcessing: boolean;
  currentFileIndex: number | null;
  aggregatedResult: AggregatedBoqResult | null;
  logs: LogEntry[];
}

// Initial state factory
export const getInitialBulkUploadState = (): BulkUploadState => ({
  stagedFiles: [],
  formData: {
    tenderReferenceId: "",
    submissionDeadline: "",
    discipline: DisciplineTrade.ALL,
  },
  isProcessing: false,
  currentFileIndex: null,
  aggregatedResult: null,
  logs: [],
});

// Discipline options for dropdown
export const DISCIPLINE_OPTIONS = [
  { value: DisciplineTrade.ALL, label: "All Disciplines" },
  { value: DisciplineTrade.STRUCTURAL, label: "Structural" },
  { value: DisciplineTrade.ARCHITECTURAL, label: "Architectural" },
  { value: DisciplineTrade.MEP, label: "MEP (Mechanical/Electrical/Plumbing)" },
  { value: DisciplineTrade.CIVIL, label: "Civil" },
];

// File validation constants
export const MAX_FILE_SIZE_MB = 100;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const ACCEPTED_FILE_EXTENSIONS = [".dwg", ".dxf", ".zip"];
export const MAX_FILES_COUNT = 30;
