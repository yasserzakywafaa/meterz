/**
 * One form for everything read from a drawing. Whoever reads it (code or AI) fills in records; only
 * the calculator turns them into metres and kilograms.
 */

import type { RuleId } from "./rulebook";

export type SteelElement = "slab" | "beam" | "tie_beam" | "column" | "wall" | "footing" | "stair" | "other";

/**
 * read: printed on the drawing. estimated: uses a default or a measured length. open: not counted.
 * assumed: worked out by a rule that fills a gap in the drawing and is awaiting confirmation: it has
 * a weight, in a sum of its own beside the counted one. Only the calculator sets it.
 */
export type RecordStatus = "read" | "estimated" | "assumed" | "open";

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

/** The numbers of any measure, each optional: what is known of a line that is still open. */
export type MeasureValues = Partial<Record<"area_m2" | "spacing_mm" | "width_mm" | "length_mm" | "count" | "length_m" | "perimeter_m" | "run_m", number>>;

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
  /** of an open line: the part of its measure that was read */
  known?: MeasureValues;
  /** another rule its measure rests on, such as the height of a storey whose level is not printed */
  rests?: RuleId;
  /** a person corrected it in the review */
  edited?: boolean;
  /** not bars but a check to make: steel drawn only in sections, to be compared with the plans */
  check?: "sections";
  /** identical members, floors or buildings */
  times: number;
  status: RecordStatus;
  /** why it is estimated or open */
  reason: string;
  /** what the drawing says, word for word */
  evidence: string;
  /** where it is on the sheet, in points of the upright page: [x0, y0, x1, y1] */
  at?: [number, number, number, number];
  /** the other places it is printed: the same mark or mesh note again */
  also?: [number, number, number, number][];
  page?: number;
  /** the plan on that page */
  view?: string;
}

export interface ConcreteVolume {
  element: SteelElement;
  floor: string;
  m3: number;
}

/**
 * One kind of concrete member of a floor, from the same plans and schedules as the bars. All of it
 * is arithmetic on printed sizes and measured lengths.
 */
export interface ConcreteMember {
  element: SteelElement;
  /** under the footings, when the schedule gives its size */
  plain?: boolean;
  floor: string;
  mark: string;
  count: number;
  /** of one member: length × width × depth, or area × depth */
  length_mm?: number;
  width_mm?: number;
  area_m2?: number;
  depth_mm: number;
  /** slab whose depth is already left out of a beam */
  slab_mm?: number;
  /** of all members */
  m3: number;
  /** empty when every figure is printed or measured; else what was taken for the one that is not */
  assumed?: string;
  /** floor edges that need a side form, in metres */
  edge_m?: number;
  sheet: string;
  page: number;
  view: string;
}

/** How a line is measured, also when its measure is still missing. */
export const kindOf = (r: Pick<BarRecord, "rule" | "role" | "measure">): Measure["kind"] => {
  if (r.measure) return r.measure.kind;
  if (r.rule === "MESH") return r.role === "special_top" ? "spread" : "area";
  if (r.rule === "ADD-SET" || r.rule === "ADD-DRAWN" || r.rule === "FOOTING") return "spread";
  return r.role === "link" ? "links" : "count";
};
