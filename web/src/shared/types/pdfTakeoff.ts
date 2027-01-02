// Types for the PDF + AI takeoff flow (mirror of server/src/models/types/pdfTakeoff.ts)

import { AggregatedBoqResult } from "./bulkUpload";
import { Correction } from "./steel";

export type PdfElementType =
  | "slab"
  | "wall"
  | "beam"
  | "column"
  | "foundation"
  | "footing"
  | "raft"
  | "pile"
  | "opening"
  | "other";

export const PDF_ELEMENT_TYPE_OPTIONS: { value: PdfElementType; label: string }[] = [
  { value: "slab", label: "Slab" },
  { value: "wall", label: "Wall" },
  { value: "beam", label: "Beam" },
  { value: "column", label: "Column" },
  { value: "foundation", label: "Foundation" },
  { value: "footing", label: "Footing" },
  { value: "raft", label: "Raft" },
  { value: "pile", label: "Pile" },
  { value: "opening", label: "Opening / void" },
  { value: "other", label: "Not structural" },
];

/** Element types measured by thickness (vs. height). */
export const THICKNESS_ELEMENT_TYPES: PdfElementType[] = ["slab", "raft", "footing", "foundation", "beam"];
export const HEIGHT_ELEMENT_TYPES: PdfElementType[] = ["wall", "column", "pile"];

export type ConfidenceLevel = "high" | "medium" | "low";

export type PdfViewKind = "plan" | "section" | "elevation" | "detail" | "schedule" | "notes" | "other";

export interface PdfDraftPolygon {
  id: string;
  label: string;
  points: number[][];
  area_pt2: number;
  bbox: number[];
  centroid: number[];
  layer?: string | null;
  viewId: string | null;
  hatched?: boolean;
  /** "line" = dashed run (beam / strip footing) measured as length x section. */
  kind?: "shape" | "line";
  lengthPt?: number;
  /** "ai-placed" = drawn by software where the AI pointed; "user" = drawn in review. */
  origin?: "extracted" | "ai-placed" | "user";
}

export interface PdfReviewElement {
  polygonId: string;
  viewId?: string | null;
  elementType: PdfElementType;
  tag: string | null;
  thicknessMm: number | null;
  heightMm: number | null;
  widthMm?: number | null;
  /** Footprint length of an AI-placed element whose size the QS enters (mm). */
  lengthMm?: number | null;
  confidence: ConfidenceLevel;
  evidence: string | null;
  include: boolean;
  source: "ai" | "user" | "ai-placed";
  needs?: "size" | null;
}

export interface PdfMeshReinforcement {
  polygonId: string;
  diameterMm: number;
  spacingMm: number;
  layers: number;
  directions: number;
  evidence: string | null;
}

export interface PdfRebarScheduleRow {
  barMark: string | null;
  diameterMm: number;
  numberOfBars: number;
  lengthMm: number;
  member: string | null;
  elementType: PdfElementType | null;
}

export interface PdfTagDimension {
  tag: string;
  elementType: PdfElementType | null;
  thicknessMm: number | null;
  depthMm: number | null;
  widthMm: number | null;
  lengthMm?: number | null;
  heightMm: number | null;
  count?: number | null;
  evidence: string | null;
}

export interface PdfScaleCheck {
  polygonId: string;
  edge: "width" | "height" | "length";
  dimensionMm: number;
  evidence?: string | null;
}

export interface PdfProjectData {
  levels: { name: string; elevationMm: number; evidence: string | null }[];
  storeyHeights: {
    appliesTo: "column" | "wall" | "all";
    fromLevel: string | null;
    toLevel: string | null;
    heightMm: number;
    evidence: string | null;
  }[];
  generalNotes: {
    slabThicknessMm: number | null;
    footingDepthMm: number | null;
    foundingDepthMm: number | null;
    blindingMm: number | null;
    concreteGrade: string | null;
    coverMm: number | null;
    evidence: string | null;
  };
}

export interface PdfReviewIssue {
  polygonId: string | null;
  severity: "error" | "warning";
  message: string;
  dismissed?: boolean;
}

export interface PdfDraftView {
  id: string;
  title: string | null;
  kind: PdfViewKind;
  measure: boolean;
  bbox: number[];
  scale: {
    ratio: number | null;
    sourceText: string | null;
    confidence: ConfidenceLevel;
    source: "ai" | "user" | "parser";
    system?: "metric" | "imperial" | null;
  };
  scaleCheck: PdfScaleCheck | null;
  scaleChecks?: PdfScaleCheck[];
  /** Identical floors this plan stands for. */
  repeat?: number;
  storeyHeight?: { heightMm: number; evidence: string | null } | null;
}

export interface PdfDraftPage {
  pageIndex: number;
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  printScaleFactor: number | null;
  isVector: boolean;
  sheetType: string;
  title: string | null;
  views: PdfDraftView[];
  previewImage?: string;
  previewPxPerPt?: number;
  polygons: PdfDraftPolygon[];
  elements: PdfReviewElement[];
  meshReinforcement: PdfMeshReinforcement[];
  rebarSchedule: PdfRebarScheduleRow[];
  tagDimensions: PdfTagDimension[];
  projectData?: PdfProjectData;
  viewTagCounts?: Record<string, Record<string, number>>;
  reviewIssues?: PdfReviewIssue[];
  warnings: string[];
}

export interface PdfTakeoffDraft {
  fileName: string;
  model: string | null;
  pages: PdfDraftPage[];
  warnings: string[];
}

export interface PdfElementResult {
  pageIndex: number;
  viewId: string | null;
  polygonId: string;
  elementType: PdfElementType;
  tag: string | null;
  grossAreaM2: number;
  deductedAreaM2: number;
  netAreaM2: number;
  dimensionMm: number | null;
  lengthM?: number;
  widthMm?: number | null;
  dimensionSource: "drawing" | "schedule" | "section" | "notes" | "user" | "default" | "none";
  volumeM3: number;
  formworkM2?: number;
  steelKg: number;
  confidence: ConfidenceLevel;
  included: boolean;
  needs?: "height" | "size";
  repeat?: number;
  /** measured by the software from the plan and the schedules, without AI */
  byCode?: boolean;
  /** members this row stands for, when it is more than one */
  count?: number;
  note?: string;
}

export interface PdfPageScaleResult {
  pageIndex: number;
  viewId: string | null;
  ratioUsed: number | null;
  mmPerPt: number | null;
  status: "verified" | "stated" | "from-dimension" | "mismatch" | "missing";
  system?: "metric" | "imperial" | null;
  impliedRatio: number | null;
  message: string | null;
}

export interface PdfTakeoffFileDetail {
  fileName: string;
  draft: PdfTakeoffDraft;
  elements: PdfElementResult[];
  pageScales: PdfPageScaleResult[];
  warnings: string[];
}

export interface PdfTakeoffBlock {
  model: string;
  files: PdfTakeoffFileDetail[];
}

export interface PdfTakeoffResponse extends AggregatedBoqResult {
  pdfTakeoff: PdfTakeoffBlock;
}

export interface PdfTakeoffOptions {
  upliftMap?: Record<string, number>;
  unitSystem?: "metric" | "imperial" | "auto";
  includeDefaultHeights?: boolean;
  steelRatesKgPerM3?: Record<string, number>;
  fullBoq?: boolean;
  defaults?: {
    slabThicknessMm?: number;
    storeyHeightMm?: number;
    beamDepthMm?: number;
    foundationThicknessMm?: number;
    beamWidthMm?: number;
    blindingMm?: number;
    workingSpaceMm?: number;
  };
}

/** The steel while the concrete is still being measured. */
export interface SteelPreview {
  kg: number;
  partial: boolean;
  allowanceKg: number | null;
}

/** A takeoff on the server, as GET /api/v1/qto/jobs/:jobId gives it. */
export interface QtoJobView {
  jobId: string;
  kind: "pdf-takeoff" | "cad-takeoff";
  projectId?: string | null;
  status: "queued" | "running" | "done" | "failed";
  progress: {
    stage: string;
    percent: number;
    message: string;
    /** sheets done in this stage, and how many there are */
    step?: { done: number; total: number };
    files: Array<{ fileName: string; percent: number }>;
    /** the steel as the code alone read it, as soon as it is known */
    steel?: SteelPreview;
  };
  error: string | null;
  /** why it was refused; a sentence for it is in `bulkUpload.errors` */
  code?: string;
  params?: Record<string, string | number>;
  fileNames: string[];
  /** the uploaded files that can be downloaded, by their place in this list */
  files?: Array<{ name: string; size: number }>;
  /** the bill of quantities of the project comes from it */
  saved?: boolean;
  /** what was corrected since it finished */
  corrections?: Correction[];
  createdAt: string;
  updatedAt: string;
}
