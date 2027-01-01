/** Steel by the engineer's method, line by line. Mirrors server/src/services/steelTakeoff. */

export type SteelElement = "slab" | "beam" | "tie_beam" | "column" | "footing" | "stair" | "other";
export type SteelRuleId =
  | "MESH" | "AREA" | "ADD-SET" | "ADD-COUNT" | "BEAM-BOTTOM" | "BEAM-TOP" | "BEAM-HANGER" | "BEAM-LINK" | "BEAM-SIDE"
  | "TIE-BEAM" | "COLUMN-BAR" | "COLUMN-LINK" | "FOOTING" | "COPIES" | "TOTAL";
export type SteelRole = "bottom" | "top" | "additional" | "special_top" | "hanger" | "link" | "side" | "vertical";
export type SteelKind = "area" | "spread" | "count" | "links";
export type SteelField = "area_m2" | "spacing_mm" | "width_mm" | "length_mm" | "count" | "length_m" | "perimeter_m" | "run_m";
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
  times: number;
  status: "read" | "estimated" | "open";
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

export interface SteelTakeoff {
  lines: SteelLine[];
  total_kg: number;
  estimated_kg: number;
  unconfirmed_kg: number;
  by_dia: Record<string, number>;
  by_element: Partial<Record<SteelElement, number>>;
  by_floor: Record<string, number>;
  /** true while anything is open: every total shown must say so */
  partial: boolean;
  open: { rule: SteelRuleId; element: SteelElement; what: string; reason: string; count: number; ids: string[] }[];
  notIncluded: string[];
  claim: { accurate: boolean; text: string; unconfirmedRules: SteelRuleId[] };
  remarks: string[];
  unread: { where: string; what: string; reason: string }[];
  sheets: { sheet: string; fileName: string }[];
  ai: { applied: number; refused: string[] } | null;
  notInBoq: SteelElement[];
}

/** A value corrected in the review, kept in the draft of its file. */
export type SteelEdit = Partial<Record<SteelField | "dia_mm" | "times", number>> & { leave_out?: boolean };

export interface SteelImage {
  sheet: string;
  page: number;
  view: string;
  title: string;
  clip: SteelBox;
  src: string;
}
