// Bulk Upload Types for QTO Processing

import { BoqItem } from "./boq";
import type { PdfElementType } from "./pdfTakeoff";
import { Correction, SteelTakeoff } from "./steel";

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
  /** Hybrid takeoff (AI reads the drawings, code measures and calculates); its totals replace the code-only ones. */
  hybrid?: HybridTakeoff | null;
  hybridError?: string;
  codeOnly?: { totalConcrete: AggregatedBoqResult["totalConcrete"]; totalSteel: AggregatedBoqResult["totalSteel"] };
  /** BIM models (.rvt / .ifc) in the upload: their takeoff (the BOQ when no drawings came with them). */
  bim?: BimTakeoff[];
  bimError?: string;
  /** Model against drawings, per BOQ group, when both were uploaded. */
  crossCheck?: CrossCheckRow[];
  /** Rebar schedules (.xlsx / .csv bar lists) in the upload: they set the steel of the groups they cover. */
  rebarSchedules?: RebarSchedules;
  scheduleError?: string;
  /** PDF drawings: steel by the Meterz steel rules, line by line. */
  steel?: SteelTakeoff | null;
  /** PDF drawings: everything corrected in the review, the newest last. */
  corrections?: Correction[];
  /** PDF drawings: sheets and plans the AI did not read, because one takeoff has a limit. */
  limited?: { sheets: number; plans: number };
}

export interface RebarScheduleFile {
  file: string;
  title: string;
  kind: "detail" | "summary" | "copy" | "not_a_schedule" | "error";
  rows: number;
  kg: number;
  given_total_kg: number | null;
  group: string;
  floor: string;
  copy_of?: string;
  notes: string[];
}

export interface RebarSchedules {
  schedules: RebarScheduleFile[];
  lines: Array<{ group: string; floor: string; kg: number; by_dia: Record<string, number>; files: string[] }>;
  by_dia: Record<string, number>;
  total_kg: number;
  /** Groups where the schedules cover only some floors: measured steel kept. */
  kept?: string[];
  used_kg?: number;
  checks: Array<{ summary: string; summary_kg: number; group: string; detail_kg: number; detail_files: string[] }>;
}

/** A client's BOQ set against the takeoff (server: BoqCompareService). */
export interface BoqComparison {
  sheet: string;
  rows: Array<{
    kind: "steel" | "concrete";
    group: string;
    unit: string;
    ours: number;
    client: number;
    diff: number;
    diffPct: number | null;
    clientRows: number[];
  }>;
  totals: { steel: { ours: number; client: number }; concrete: { ours: number; client: number } };
  unassigned: Array<{ row: number; description: string; quantity: number; unit: string; kind: string }>;
  readRows: number;
}

export interface BimTakeoff {
  file: string;
  format: "rvt" | "ifc";
  source: { revit_version?: number; schema?: string; title?: string; [k: string]: unknown };
  levels: Array<{ name: string; elevation_m: number }>;
  counts: Record<string, number>;
  lines: HybridLine[];
  totals: HybridTakeoff["totals"];
  excluded: Array<{ tag: string; floor: string; note: string }>;
  missing: string[];
  warnings: string[];
}

export interface CrossCheckRow {
  item: string;
  unit: string;
  model: number;
  drawings: number;
  diff: number;
  /** relative to the drawings; null when only the model has it */
  diffPct: number | null;
}

export interface HybridLine {
  type: string;
  tag: string;
  floor: string;
  description: string;
  plain: boolean;
  concrete_m3: number;
  /** plan area (m²): a slab on grade is billed by it */
  area_m2?: number;
  depth_m?: number;
  steel_kg: number;
  basis: string;
  evidence: string;
  warnings: string[];
}

export interface HybridTakeoff {
  model: string;
  calls: number;
  viewsRead: number;
  viewsSkipped: number;
  views: Array<{ ref: string; view_kind: string; title: string; floor: string }>;
  lines: HybridLine[];
  totals: { concrete_m3: number; plain_concrete_m3: number; steel_t: number; slab_on_grade_m2?: number; slab_on_grade_m3?: number };
  missing: string[];
  assumptions: string[];
  warnings: string[];
  used?: { concrete: boolean; steel: boolean };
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
  /** PDF drawings: measured shapes of different elements on top of each other */
  overlaps?: { page: number; view: string | null; types: [PdfElementType, PdfElementType]; marks: [string | null, string | null] }[];
  text_steel_pending_review?: { weight_kg: number; annotation_count: number } | null;
  annotation_steel?: { weight_kg: number; callouts: number; by_kind_kg?: Record<string, number>; notes?: string[] } | null;
  qs_checks?: QsCheck[];
  ai_review?: DwgAiReview | null;
  ai_review_error?: string;
  user_mapped_layers?: number;
  auto_detected_layers?: number;
}

// File validation constants
export const MAX_FILE_SIZE_MB = 100;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const ACCEPTED_FILE_EXTENSIONS = [".dwg", ".dxf", ".zip", ".rvt", ".ifc", ".xlsx", ".xlsm", ".csv"];
export const MAX_FILES_COUNT = 30;

/** A rule-based check on a DWG takeoff (no AI). */
export interface QsCheck {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  view?: string;
  itemId?: string;
  at?: [number, number];
}

export interface DwgReviewIssue {
  viewId: string;
  itemId: string | null;
  kind: "missing" | "double_counted" | "wrong_value" | "multiplier" | "out_of_scope" | "other";
  severity: "error" | "warning";
  message: string;
  evidence: string | null;
}

export interface DwgReviewMultiplier {
  factor: number;
  evidence: string;
  viewId: string;
  /** Set by the client when the QS applies the multiplier. */
  applied?: boolean;
}

/** AI review of a DWG takeoff: flags only, never applied to quantities. */
export interface DwgAiReview {
  model: string;
  viewsReviewed: number;
  issues: DwgReviewIssue[];
  multiplier: DwgReviewMultiplier | null;
  warnings: string[];
  /** Overlay tiles (takeoff drawn over the plan) as data URLs. */
  images: Array<{ viewId: string; title: string; src: string }>;
}
