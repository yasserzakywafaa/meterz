// Bulk Upload Types for QTO Processing

import { BoqItem } from "./boq";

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
  mergedBoq: { items: BoqItem[] };
}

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
