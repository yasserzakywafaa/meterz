// Types for the PDF + AI takeoff flow (mirror of server/src/models/types/pdfTakeoff.ts)

import { AggregatedBoqResult } from "./bulkUpload";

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

export interface PdfDraftPolygon {
  id: string;
  label: string;
  points: number[][];
  area_pt2: number;
  bbox: number[];
  centroid: number[];
  layer?: string | null;
}

export interface PdfReviewElement {
  polygonId: string;
  elementType: PdfElementType;
  tag: string | null;
  thicknessMm: number | null;
  heightMm: number | null;
  confidence: ConfidenceLevel;
  evidence: string | null;
  include: boolean;
  source: "ai" | "user";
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

export interface PdfDraftPage {
  pageIndex: number;
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  printScaleFactor: number | null;
  isVector: boolean;
  sheetType: string;
  title: string | null;
  scale: {
    ratio: number | null;
    sourceText: string | null;
    confidence: ConfidenceLevel;
    source: "ai" | "user" | "dimension";
  };
  scaleCheck: { polygonId: string; edge: "width" | "height"; dimensionMm: number } | null;
  previewImage?: string;
  previewPxPerPt?: number;
  polygons: PdfDraftPolygon[];
  elements: PdfReviewElement[];
  meshReinforcement: PdfMeshReinforcement[];
  rebarSchedule: PdfRebarScheduleRow[];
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
  polygonId: string;
  elementType: PdfElementType;
  tag: string | null;
  grossAreaM2: number;
  deductedAreaM2: number;
  netAreaM2: number;
  dimensionMm: number | null;
  dimensionSource: "drawing" | "user" | "default" | "none";
  volumeM3: number;
  steelKg: number;
  confidence: ConfidenceLevel;
  included: boolean;
  note?: string;
}

export interface PdfPageScaleResult {
  pageIndex: number;
  ratioUsed: number | null;
  mmPerPt: number | null;
  status: "verified" | "stated" | "from-dimension" | "mismatch" | "missing";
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
  defaults?: {
    slabThicknessMm?: number;
    storeyHeightMm?: number;
    beamDepthMm?: number;
    foundationThicknessMm?: number;
  };
}

/** Preview images are kept client-side, keyed by `${fileName}#${pageIndex}`. */
export const previewKey = (fileName: string, pageIndex: number) => `${fileName}#${pageIndex}`;
