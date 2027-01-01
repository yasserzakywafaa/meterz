/** Types for the PDF + AI takeoff pipeline (vector PDF -> labelled geometry -> BOQ). */

import type { SheetRebar } from "../../services/steelTakeoff/facts";
import type { Rulebook } from "../../services/steelTakeoff/rulebook";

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
  /** what the sheet says about steel (rebar_reader.py); null on scanned sheets or when it could not be read */
  rebar?: SheetRebar | null;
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
  /** Footprint length of an AI-placed element whose size the QS enters (mm). */
  lengthMm?: number | null;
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
  /** Polygon whose bounding box (or line length) matches a written dimension. */
  polygonId: string;
  edge: "width" | "height" | "length";
  /** Dimension written on the drawing for that edge (mm, real size). */
  dimensionMm: number;
  /** "length" = along a line element. */
  evidence?: string | null;
}

/** Dimensions read from schedules/notes, applied to elements by tag. */
export interface PdfTagDimension {
  tag: string;
  elementType: PdfElementType | null;
  thicknessMm: number | null;
  depthMm: number | null;
  widthMm: number | null;
  /** Plan length of a pad/pier footprint (the other side to widthMm). */
  lengthMm?: number | null;
  heightMm: number | null;
  /** Quantity written in the schedule (e.g. "No. 12"), if any. */
  count?: number | null;
  evidence: string | null;
}

/** A level read from sections/elevations ("GROUND FLOOR  RL 10.500"). */
export interface PdfLevel {
  name: string;
  elevationMm: number;
  evidence: string | null;
}

/** A floor-to-floor or wall/column height read from sections or notes. */
export interface PdfStoreyHeight {
  appliesTo: "column" | "wall" | "all";
  fromLevel: string | null;
  toLevel: string | null;
  heightMm: number;
  evidence: string | null;
}

/** Values from general notes that apply to the whole project. */
export interface PdfGeneralNotes {
  slabThicknessMm: number | null;
  footingDepthMm: number | null;
  /** Depth from ground to underside of footings (founding level). */
  foundingDepthMm: number | null;
  blindingMm: number | null;
  concreteGrade: string | null;
  coverMm: number | null;
  evidence: string | null;
}

/** Project-wide data read from one sheet (sections, elevations, notes). */
export interface PdfProjectData {
  levels: PdfLevel[];
  storeyHeights: PdfStoreyHeight[];
  generalNotes: PdfGeneralNotes;
}

/**
 * What one sheet contributes to the whole drawing set: schedules, levels,
 * heights and notes apply to plans on every other sheet and file.
 */
export interface PdfSetContext {
  tagDimensions: PdfTagDimension[];
  projectData: PdfProjectData;
  sheets: Array<{ fileName: string; pageIndex: number; title: string | null }>;
  /** Views counted on another sheet already (same plan drawn twice). */
  excludedViews: Array<{ fileName: string; pageIndex: number; viewId: string; reason: string }>;
  /** Conflicts between sheets (two different slab thicknesses in notes, ...). */
  warnings: string[];
}

/**
 * An element the AI can see but the code did not outline. Positions are
 * percentages (0-100) of the view image (tile index when the view was tiled);
 * software snaps them to the drawing geometry.
 */
export interface PdfPlacement {
  elementType: PdfElementType;
  tag: string | null;
  shape: "point" | "line" | "box";
  tile: number | null;
  points: number[][];
  /** How many identical elements this entry stands for when no location is given. */
  count: number;
  widthMm: number | null;
  lengthMm: number | null;
  thicknessMm: number | null;
  evidence: string | null;
}

/** A problem the AI reviewer found in the computed takeoff. */
export interface PdfReviewIssue {
  polygonId: string | null;
  severity: "error" | "warning";
  message: string;
  dismissed?: boolean;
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
  /** Up to 3 written dimensions that cross-check the scale. */
  scaleChecks?: PdfScaleCheck[];
  /** Number of identical floors this plan stands for ("TYPICAL LEVELS 2-5" = 4). */
  repeat?: number;
  /** Height of columns/walls shown in this plan, read from sections/levels by the AI. */
  storeyHeight?: { heightMm: number; evidence: string | null } | null;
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
  projectData?: PdfProjectData;
  /** Elements the AI placed by position (snapped to geometry in the draft). */
  placements?: Array<PdfPlacement & { viewId: string }>;
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Draft: what the client reviews/edits and sends back for recompute
// ---------------------------------------------------------------------------

export interface PdfReviewElement extends PdfLabelledElement {
  /** User can untick elements to exclude them. */
  include: boolean;
  /** "ai" until the user edits the row; "ai-placed" = AI pointed at it, software drew it. */
  source: "ai" | "user" | "ai-placed";
  /** Element still needs a value before it can be counted. */
  needs?: "size" | null;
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
  scaleChecks?: PdfScaleCheck[];
  repeat?: number;
  storeyHeight?: { heightMm: number; evidence: string | null } | null;
}

export interface PdfDraftPolygon
  extends Pick<PdfPolygon, "id" | "label" | "points" | "area_pt2" | "bbox" | "centroid" | "layer"> {
  viewId: string | null;
  hatched?: boolean;
  kind?: "shape" | "line";
  lengthPt?: number;
  /** "ai-placed" = drawn by software where the AI pointed; "user" = drawn in review. */
  origin?: "extracted" | "ai-placed" | "user";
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
  projectData?: PdfProjectData;
  /** Times each tag-like word appears as text in each view: { viewId: { PF1: 12 } }. */
  viewTagCounts?: Record<string, Record<string, number>>;
  /** Problems found by the AI review pass. */
  reviewIssues?: PdfReviewIssue[];
  /** Bars, beams, marks and schedules read by code, with the AI's checked links in them. */
  rebar?: SheetRebar;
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
  /** Blinding under foundations when the notes don't give one. */
  blindingMm: number;
  /** Working space added around footings for excavation. */
  workingSpaceMm: number;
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
  /**
   * Count columns/walls whose height is only the default storey height.
   * Default false: they are shown as "needs height" and kept out of totals.
   */
  includeDefaultHeights?: boolean;
  /** The steel rules in force (the rulebook with the admins' edits); set by the server, never by the request. */
  steelRulebook?: Rulebook;
  /** kg/m³ for the provisional reinforcement line when a type has no steel from the drawings. */
  steelRatesKgPerM3?: Record<string, number>;
  /** Add formwork, blinding and earthworks items (default true). */
  fullBoq?: boolean;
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
  dimensionSource: "drawing" | "schedule" | "section" | "notes" | "user" | "default" | "none";
  volumeM3: number;
  /** Formwork contact area (m²). */
  formworkM2?: number;
  steelKg: number;
  confidence: ConfidenceLevel;
  included: boolean;
  /** Why the element is not counted yet: needs a height or a size from the QS. */
  needs?: "height" | "size";
  /** Plan repeated on several floors. */
  repeat?: number;
  /** measured by the software from the plan and the schedules, not from an outline the AI labelled */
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
