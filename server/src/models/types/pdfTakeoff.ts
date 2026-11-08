/** Types for the PDF + AI takeoff pipeline (vector PDF -> labelled geometry -> BOQ). */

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

export const PDF_ELEMENT_TYPES: PdfElementType[] = [
  "slab",
  "wall",
  "beam",
  "column",
  "foundation",
  "footing",
  "raft",
  "pile",
  "opening",
  "other",
];

export type PdfSheetType =
  | "plan"
  | "section"
  | "elevation"
  | "schedule"
  | "detail"
  | "title"
  | "other";

export type ConfidenceLevel = "high" | "medium" | "low";

export type PdfViewKind =
  | "plan"
  | "section"
  | "elevation"
  | "detail"
  | "schedule"
  | "notes"
  | "other";

export const PDF_VIEW_KINDS: PdfViewKind[] = ["plan", "section", "elevation", "detail", "schedule", "notes", "other"];

// ---------------------------------------------------------------------------
// Stage 1: deterministic extraction (Python pdf_extractor.py output)
// ---------------------------------------------------------------------------

export interface PdfPolygon {
  /** Stable id, e.g. "p1-12" (page 1, label 12). */
  id: string;
  /** Number drawn on the labelled image. */
  label: string;
  /** Vertices in PDF points (origin top-left, y down). */
  points: number[][];
  area_pt2: number;
  perimeter_pt: number;
  bbox: number[];
  centroid: number[];
  vertex_count: number;
  layer?: string | null;
  filled?: boolean;
  /** Contains hatch strokes (usually cut concrete / walls). */
  hatched?: boolean;
  source?: string;
  /** View the shape belongs to. */
  view_id?: string | null;
  /** Where the number label was drawn (PDF points). */
  label_pos?: number[];
  /**
   * "line" = a dashed run (hidden beam, strip footing, ground beam) labelled
   * L1, L2...: 2 points, no area, measured as length x section.
   */
  kind?: "shape" | "line";
  length_pt?: number;
  grid_like?: boolean;
}

export interface PdfTextLine {
  text: string;
  bbox: number[];
  size: number;
  /** View id, "title_block", "table" or "sheet" (general notes etc.). */
  region?: string;
}

export interface PdfTile {
  path: string;
  /** Clip rectangle in PDF points. */
  clip: number[];
  width_px: number;
  height_px: number;
}

export interface PdfViewExtraction {
  id: string;
  bbox: number[];
  title: string | null;
  scale_candidates: PdfScaleCandidate[];
  kind_hint: string | null;
  polygon_count: number;
  /** Dashed runs in the view. */
  line_count?: number;
  tiles: PdfTile[];
}

export interface PdfTableExtraction {
  id: string;
  bbox: number[];
  rows: string[][];
  truncated: boolean;
}

export interface PdfScaleCandidate {
  text: string;
  ratio: number;
  stated_paper: string | null;
  has_scale_word: boolean;
  /** Clearly a drawing scale (SCALE word, imperial x" = 1'-0", or the line is just the scale). */
  strong?: boolean;
  system?: "metric" | "imperial";
  bbox: number[];
}

export interface PdfPageExtraction {
  index: number;
  page_number: number;
  width_pt: number;
  height_pt: number;
  rotation: number;
  paper_size: string | null;
  stated_paper: string | null;
  /** actual/nominal length factor when the sheet was printed at another paper size */
  print_scale_factor: number | null;
  is_vector: boolean;
  path_count: number;
  segment_count?: number;
  hatch_segment_count?: number;
  layer_excluded_paths?: number;
  image_cover_ratio: number;
  text_chars: number;
  layers: string[];
  scale_candidates: PdfScaleCandidate[];
  title_block: number[] | null;
  views: PdfViewExtraction[];
  tables: PdfTableExtraction[];
  texts: PdfTextLine[];
  polygons: PdfPolygon[];
  polygon_count_total: number;
  polygons_truncated: boolean;
  tile_px_per_pt: number;
  preview_path: string;
  preview_width_px: number;
  preview_height_px: number;
  preview_px_per_pt: number;
}

export interface PdfExtractionResult {
  file: string;
  page_count: number;
  pages_analysed?: number;
  pages: PdfPageExtraction[];
  warnings: string[];
  error?: string;
}

// ---------------------------------------------------------------------------
// Stage 2: AI labelling (one object per page)
// ---------------------------------------------------------------------------

export interface PdfLabelledElement {
  polygonId: string;
  /** View the element was labelled in. */
  viewId?: string | null;
  elementType: PdfElementType;
  /** Drawing tag such as "S1", "C1", "W1". */
  tag: string | null;
  /** Slab/raft/footing thickness, or overall beam depth (mm). */
  thicknessMm: number | null;
  /** Wall/column/pile height (mm). */
  heightMm: number | null;
  /** Width of a linear element (beam/strip footing/wall) measured along a line (mm). */
  widthMm?: number | null;
  confidence: ConfidenceLevel;
  /** Short quote of the note/text the value came from. */
  evidence: string | null;
}

export interface PdfMeshReinforcement {
  /** Element polygon the callout applies to. */
  polygonId: string;
  diameterMm: number;
  spacingMm: number;
  /** 1 = bottom only (or single layer), 2 = top and bottom. */
  layers: number;
  /** 1 = one way, 2 = both ways. */
  directions: number;
  evidence: string | null;
}

export interface PdfRebarScheduleRow {
  barMark: string | null;
  diameterMm: number;
  numberOfBars: number;
  /** Cut length of one bar (mm), laps included. */
  lengthMm: number;
  member: string | null;
  elementType: PdfElementType | null;
}

export interface PdfScaleCheck {
  /** Polygon whose bounding box matches a written dimension. */
  polygonId: string;
  edge: "width" | "height";
  /** Dimension written on the drawing for that edge (mm, real size). */
  dimensionMm: number;
}

/** Dimensions read from schedules/notes, applied to elements by tag. */
export interface PdfTagDimension {
  tag: string;
  elementType: PdfElementType | null;
  thicknessMm: number | null;
  depthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  evidence: string | null;
}

export interface PdfScaleLabel {
  ratio: number | null;
  sourceText: string | null;
  confidence: ConfidenceLevel;
  /** Imperial (1/8" = 1'-0") or metric (1:100) scale. */
  system?: "metric" | "imperial" | null;
}

export interface PdfViewLabels {
  viewId: string;
  kind: PdfViewKind;
  title: string | null;
  /** Plan views of structure are measured; sections/details/elevations are not. */
  measure: boolean;
  scale: PdfScaleLabel;
  scaleCheck: PdfScaleCheck | null;
}

export interface PdfSheetLabels {
  pageIndex: number;
  sheetType: PdfSheetType;
  title: string | null;
  views: PdfViewLabels[];
  elements: PdfLabelledElement[];
  meshReinforcement: PdfMeshReinforcement[];
  rebarSchedule: PdfRebarScheduleRow[];
  tagDimensions: PdfTagDimension[];
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Draft: what the client reviews/edits and sends back for recompute
// ---------------------------------------------------------------------------

export interface PdfReviewElement extends PdfLabelledElement {
  /** User can untick elements to exclude them. */
  include: boolean;
  /** "ai" until the user edits the row. */
  source: "ai" | "user";
}

export interface PdfDraftView {
  id: string;
  title: string | null;
  kind: PdfViewKind;
  measure: boolean;
  /** View rectangle in PDF points. */
  bbox: number[];
  scale: PdfScaleLabel & { source: "ai" | "user" | "parser" };
  scaleCheck: PdfScaleCheck | null;
}

export interface PdfDraftPolygon
  extends Pick<PdfPolygon, "id" | "label" | "points" | "area_pt2" | "bbox" | "centroid" | "layer"> {
  viewId: string | null;
  hatched?: boolean;
  kind?: "shape" | "line";
  lengthPt?: number;
}

export interface PdfDraftPage {
  pageIndex: number;
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  printScaleFactor: number | null;
  isVector: boolean;
  sheetType: PdfSheetType;
  title: string | null;
  views: PdfDraftView[];
  /** Small data-URL image of the sheet for the review UI (may be omitted). */
  previewImage?: string;
  previewPxPerPt?: number;
  polygons: PdfDraftPolygon[];
  elements: PdfReviewElement[];
  meshReinforcement: PdfMeshReinforcement[];
  rebarSchedule: PdfRebarScheduleRow[];
  tagDimensions: PdfTagDimension[];
  warnings: string[];
}

export interface PdfTakeoffDraft {
  fileName: string;
  model: string | null;
  pages: PdfDraftPage[];
  warnings: string[];
}

export interface PdfTakeoffDefaults {
  slabThicknessMm: number;
  storeyHeightMm: number;
  beamDepthMm: number;
  foundationThicknessMm: number;
  /** Width of beams/strip footings measured along a line when none is written. */
  beamWidthMm: number;
}

export type PdfUnitSystem = "metric" | "imperial" | "auto";

export interface PdfTakeoffOptions {
  /** Element type -> uplift factor (0-1), e.g. { slab: 0.195 }. */
  upliftMap?: Record<string, number>;
  defaults?: Partial<PdfTakeoffDefaults>;
  /**
   * BOQ units. "auto" (default) = imperial (CY / SF / LF / tons) when the
   * measured views use imperial scales, metric otherwise.
   */
  unitSystem?: PdfUnitSystem;
}

// ---------------------------------------------------------------------------
// Computed results
// ---------------------------------------------------------------------------

export interface PdfElementResult {
  pageIndex: number;
  viewId: string | null;
  polygonId: string;
  elementType: PdfElementType;
  tag: string | null;
  grossAreaM2: number;
  deductedAreaM2: number;
  netAreaM2: number;
  /** Thickness or height used (mm). */
  dimensionMm: number | null;
  /** Line elements: run length (m) and section width (mm). */
  lengthM?: number;
  widthMm?: number | null;
  dimensionSource: "drawing" | "schedule" | "user" | "default" | "none";
  volumeM3: number;
  steelKg: number;
  confidence: ConfidenceLevel;
  included: boolean;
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
