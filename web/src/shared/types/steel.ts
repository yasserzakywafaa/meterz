/** Steel by the Meterz steel rules, line by line. Mirrors server/src/services/steelTakeoff. */

export type SteelElement = "slab" | "beam" | "tie_beam" | "column" | "wall" | "footing" | "stair" | "other";
export type SteelRuleId =
  | "MESH" | "AREA" | "ADD-SET" | "ADD-COUNT" | "ADD-DRAWN" | "ADD-PART" | "SLAB-TOP" | "STAIR" | "STARTER" | "BEAM-BOTTOM" | "BEAM-TOP" | "BEAM-HANGER" | "BEAM-LINK" | "BEAM-SIDE"
  | "BEAM-COMMON" | "BEAM-SUPPORT" | "STOREY-EVEN" | "WALL" | "WALL-TIE" | "STEP-LINK" | "STEP-SIDE" | "SIDE-SLAB" | "SHORT-PIECE" | "COLUMN-INNER"
  | "TIE-BEAM" | "COLUMN-BAR" | "COLUMN-LINK" | "FOOTING" | "COPIES" | "TOTAL";
export type SteelRole = "bottom" | "top" | "additional" | "special_top" | "hanger" | "link" | "side" | "vertical";
export type SteelKind = "area" | "spread" | "count" | "links";
export type SteelField = "area_m2" | "spacing_mm" | "width_mm" | "length_mm" | "count" | "length_m" | "perimeter_m" | "run_m";
export type SteelTable = "beam" | "tie_beam" | "slab" | "column" | "wall" | "footing";
export type SteelBox = [number, number, number, number];

export interface SteelLine {
  id: string;
  rule: SteelRuleId;
  sheet: string;
  floor: string;
  element: SteelElement;
  mark: string;
  role: SteelRole;
  dia_mm: number;
  measure: ({ kind: SteelKind } & Partial<Record<SteelField, number>>) | null;
  known?: Partial<Record<SteelField, number>>;
  edited?: boolean;
  /** not bars but a check to make: steel drawn only in sections */
  check?: "sections";
  times: number;
  /** assumed: by a rule that fills a gap and is not confirmed yet; it has a weight, but not in the total */
  status: "read" | "estimated" | "assumed" | "open";
  /** a second rule its measure rests on, such as an assumed storey height */
  rests?: SteelRuleId;
  reason: string;
  evidence: string;
  at?: SteelBox;
  also?: SteelBox[];
  page?: number;
  view?: string;
  metres: number;
  kg: number;
  kind: SteelKind;
  working: string;
}

export interface SteelOpenItem {
  rule: SteelRuleId;
  element: SteelElement;
  what: string;
  reason: string;
  count: number;
  ids: string[];
  /** closed by comparing the sections, not by filling in values */
  check?: "sections";
}

/** Steel one of Meterz's rules supplies where the drawing leaves something out, until the rule is confirmed. */
export interface SteelAssumedItem {
  rule: SteelRuleId;
  title: Record<"en" | "ar" | "de" | "fr", string>;
  element: SteelElement;
  kg: number;
  count: number;
  ids: string[];
}

/** What a person has to decide, as the server orders it: the largest weight first. */
export interface SteelDecision {
  kind: "rule" | "sections" | "open";
  rule: SteelRuleId;
  item: SteelOpenItem | null;
  ids: string[];
  /** null: not known yet */
  kg: number | null;
  /** counted: in the total. assumed, own and similar: not in it, and similar is only an indication. */
  basis: "counted" | "assumed" | "own" | "similar" | null;
}

/** "The sections of this sheet were compared with the plans and nothing is missing." */
export interface ComparedSections {
  id: string;
  sheet: string;
  evidence: string;
  reason: string;
  at: string;
  /** "" for a visitor without a login */
  by: string;
}

export interface SteelTakeoff {
  lines: SteelLine[];
  total_kg: number;
  estimated_kg: number;
  unconfirmed_kg: number;
  /** the total in four parts that do not overlap; missing in results calculated before it was added */
  basis_kg?: { printed: number; measured: number; printed_unconfirmed: number; measured_unconfirmed: number };
  by_dia: Record<string, number>;
  by_element: Partial<Record<SteelElement, number>>;
  by_floor: Record<string, number>;
  /** true while anything is open or assumed: every total shown must say so */
  partial: boolean;
  open: SteelOpenItem[];
  /** never part of total_kg. Missing in results calculated before it was added. */
  assumed_kg?: number;
  assumed?: SteelAssumedItem[];
  decisions: SteelDecision[];
  /**
   * What the open kinds may weigh, by similar bars of the same set; never part of total_kg. kg is null when
   * none of them has a figure. Missing in results calculated before it was added.
   */
  allowance?: { kg: number | null; items: (SteelOpenItem & { kg: number | null })[] };
  compared: ComparedSections[];
  /** the rules this result uses; `at` is when an admin confirmed one */
  rulesUsed: { id: SteelRuleId; title: Record<"en" | "ar" | "de" | "fr", string>; confirmed: boolean; at?: string; kg: number }[];
  /** of the steel rules it was calculated with */
  rulesVersion: string;
  notIncluded: string[];
  claim: { accurate: boolean; text: string; unconfirmedRules: SteelRuleId[] };
  remarks: string[];
  unread: { where: string; what: string; reason: string }[];
  /** the files, and what each gives the others */
  sheets: { sheet: string; fileName: string; schedules?: SteelTable[]; sections?: number }[];
  /** codeKg: the total before the links of the AI */
  ai: { applied: number; refused: string[]; codeKg?: number } | null;
  /** concrete: a few members of an element that are not in its figure; missing in older results */
  concreteMissing?: { element: SteelElement; count: number; of: number; reason: string }[];
  /** elements whose main bars were not read: the BOQ keeps its rate for the rest of their steel */
  rateKept: SteelElement[];
}

/** What a correction is about. Mirrors server/src/services/pdfTakeoff/corrections.ts, which says what each kind means. */
interface CorrectionTarget {
  kind: "steel" | "left_out" | "undone" | "sections" | "sections_undone" | "height" | "size" | "scale" | "placed";
  line?: string;
  place?: { fileName: string; pageIndex: number; polygonId?: string; viewId?: string };
}
/** What the browser asks for; the server adds the old values, who and when. */
export interface CorrectionInput extends CorrectionTarget {
  set?: Record<string, number | boolean>;
}
/** An entry of the record. It counts for this takeoff only and never changes a rule or a default. */
export interface Correction extends CorrectionTarget {
  at: string;
  by: string;
  changes: { field: string; from: number | boolean | null; to: number | boolean | null }[];
  about: { sheet: string; page: number | null; floor: string; element: string; mark: string; role: string; rule: string; note: string };
  reason?: string;
  kg?: { from: number; to: number };
}

export interface SteelImage {
  sheet: string;
  page: number;
  view: string;
  title: string;
  clip: SteelBox;
  src: string;
}
