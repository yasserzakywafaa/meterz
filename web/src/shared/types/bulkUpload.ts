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

// ── Layer Mapping Types (pre-scan pipeline) ──────────────────────────────

export type LayerMaterial = "concrete" | "steel" | "annotation" | "deduction" | "ignore" | "unknown";

export type ElementType =
  | "slab" | "wall" | "beam" | "column"
  | "foundation" | "footing" | "raft" | "pile";

export interface LayerInfo {
  name: string;
  autoDetected: LayerMaterial;
  entityTypes: Record<string, number>;
  entityCount: number;
  diameterHint: number | null;
  thicknessHint: number | null;
}

export interface LayerMappingEntry {
  material: LayerMaterial;
  thicknessMm?: number;
  diameterMm?: number;
  elementType?: ElementType;
}

export type LayerMapping = Record<string, LayerMappingEntry>;

export interface PrescanResponse {
  layers: LayerInfo[];
  filesScanned: number;
}

export interface QtoOverrides {
  layerMap?: LayerMapping;
  thicknessMap?: Record<string, number>;
  diameterMap?: Record<string, number>;
  upliftMap?: Record<string, number>;
  enableTextMining?: boolean;
}

// ── Confidence metadata returned with QTO results ────────────────────────
export interface QtoConfidenceMeta {
  /** "pdf-ai" for the PDF + AI takeoff pipeline; absent for DWG/DXF. */
  source?: string;
  unit_confidence?: "high" | "medium" | "low";
  thickness_from_layer_name?: number;
  thickness_from_user_override?: number;
  thickness_from_default?: number;
  diameter_from_layer_name?: number;
  diameter_from_user_override?: number;
  diameter_from_default_16mm?: number;
  reclassified_count?: number;
  reclassified_elements?: Array<{ layer: string; type: string; length_m: number; reason: string }>;
  deductions_applied?: number;
  overlap_warnings?: string[];
  text_steel_pending_review?: { weight_kg: number; annotation_count: number } | null;
  annotation_steel?: { weight_kg: number; callouts: number; by_kind_kg?: Record<string, number>; notes?: string[] } | null;
  user_mapped_layers?: number;
  auto_detected_layers?: number;
}

// File validation constants
export const MAX_FILE_SIZE_MB = 100;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const ACCEPTED_FILE_EXTENSIONS = [".dwg", ".dxf", ".zip"];
export const MAX_FILES_COUNT = 30;
