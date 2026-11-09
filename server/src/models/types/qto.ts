/** Types for QTO pre-scan and layer-mapping pipeline */

export interface LayerInfo {
  /** CAD layer name */
  name: string;
  /** Material detected automatically from layer name keywords */
  autoDetected: "concrete" | "steel" | "annotation" | "deduction" | "unknown";
  /** Count of each DXF entity type on this layer */
  entityTypes: Record<string, number>;
  /** Total entity count on this layer */
  entityCount: number;
  /** Diameter hint extracted from layer name (mm), null if not found */
  diameterHint: number | null;
  /** Thickness hint extracted from layer name (mm), null if not determinable */
  thicknessHint: number | null;
}

export interface LayerMapping {
  [layerName: string]: {
    /** User-assigned material classification */
    material: "concrete" | "steel" | "annotation" | "deduction" | "ignore";
    /** Concrete thickness override in mm */
    thicknessMm?: number;
    /** Steel rebar diameter override in mm */
    diameterMm?: number;
    /** Structural element type for per-element uplift factor lookup */
    elementType?: "slab" | "wall" | "beam" | "column" | "foundation" | "footing" | "raft" | "pile";
  };
}

export interface UpliftMapping {
  /** Map of element type to uplift factor (0–1 scale, e.g. 0.195 = 19.5%) */
  [elementType: string]: number;
}

export interface PrescanResult {
  file: string;
  layers: LayerInfo[];
}

export interface PrescanResponse {
  /** Merged unique layers across all scanned files */
  layers: LayerInfo[];
  /** Number of files scanned */
  filesScanned: number;
}

export interface QtoOverrides {
  layerMap?: LayerMapping;
  thicknessMap?: Record<string, number>;   // layer → mm
  diameterMap?: Record<string, number>;    // layer → mm
  upliftMap?: UpliftMapping;
  enableTextMining?: boolean;
}

export interface QtoConfidenceMetadata {
  unit_confidence: "high" | "medium" | "low";
  thickness_from_layer_name: number;
  thickness_from_user_override: number;
  thickness_from_default: number;
  diameter_from_layer_name: number;
  diameter_from_user_override: number;
  diameter_from_default_16mm: number;
  reclassified_count: number;
  reclassified_elements: Array<{
    layer: string;
    type: string;
    length_m: number;
    reason: string;
  }>;
  deductions_applied: number;
  overlap_warnings: string[];
  text_annotations_found: unknown[];
  text_steel_pending_review: { weight_kg: number; annotation_count: number } | null;
  /** Rebar measured from callouts (bar-set tags, counted bars, meshes): included in totals. */
  annotation_steel?: { weight_kg: number; callouts: number; by_kind_kg?: Record<string, number>; notes?: string[] } | null;
  qs_checks?: QsCheck[];
  ai_review?: DwgAiReview | null;
  ai_review_error?: string;
  user_mapped_layers: number;
  auto_detected_layers: number;
}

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
