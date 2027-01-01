/**
 * One form for everything read from a drawing. Whoever reads it (code or AI) fills in records; only
 * the calculator turns them into metres and kilograms.
 */

import type { RuleId } from "./rulebook";

export type SteelElement = "slab" | "beam" | "tie_beam" | "column" | "footing" | "stair" | "other";

/** read: printed on the drawing. estimated: uses a default or a measured length. open: not counted. */
export type RecordStatus = "read" | "estimated" | "open";

export type BarRole = "bottom" | "top" | "additional" | "special_top" | "hanger" | "link" | "side" | "vertical";

export type Measure =
  /** bars over an area, in one or two directions */
  | { kind: "area"; area_m2: number; spacing_mm: number; directions: 1 | 2 }
  /** bars of one length spread over a width */
  | { kind: "spread"; width_mm: number; spacing_mm: number; length_mm: number }
  /** a number of bars of one length */
  | { kind: "count"; count: number; length_m: number }
  /** closed stirrups or links along a run */
  | { kind: "links"; perimeter_m: number; run_m: number; spacing_mm: number };

export interface BarRecord {
  /** unique in the takeoff, e.g. "S102-1-v2-007" */
  id: string;
  rule: RuleId;
  sheet: string;
  floor: string;
  element: SteelElement;
  /** B2, F1, S1, or "" */
  mark: string;
  role: BarRole;
  dia_mm: number;
  measure: Measure | null;
  /** identical members, floors or buildings */
  times: number;
  status: RecordStatus;
  /** why it is estimated or open */
  reason: string;
  /** what the drawing says, word for word */
  evidence: string;
  /** where it is on the sheet, in points of the upright page: [x0, y0, x1, y1] */
  at?: [number, number, number, number];
  page?: number;
}

export interface ConcreteVolume {
  element: SteelElement;
  floor: string;
  m3: number;
}
