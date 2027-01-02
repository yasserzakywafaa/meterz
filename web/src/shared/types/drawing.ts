/** The uploaded drawings with the place of every element. Mirrors server/src/services/drawings. */

export type DrawingElement = "footing" | "tie_beam" | "column" | "wall" | "beam" | "slab" | "stair";
export type DrawingBox = [number, number, number, number];
export type DrawingPoint = [number, number];

export interface DrawingShape {
  element: DrawingElement;
  points: DrawingPoint[];
  holes?: DrawingPoint[][];
  /** a line, not an outline */
  line?: boolean;
  mark?: string;
  /** where its mark is printed: a steel line read there belongs to it */
  at?: DrawingBox;
  /** only the place is known, not the outline */
  place?: boolean;
  /** the schedule that describes the element */
  table?: boolean;
}

/** What was measured on this drawing, where there are no steel lines with a place of their own (DWG, models). */
export interface DrawingRow {
  element: DrawingElement;
  title: string;
  concrete_m3: number;
  steel_kg: number;
  basis: string;
}

export interface Drawing {
  file: string;
  sheet: string;
  page: number;
  view: string;
  title: string;
  /** the part of the sheet it shows; shapes are in the same units */
  clip: DrawingBox;
  /** none for a plan drawn from a model */
  images: { src: string; clip: DrawingBox }[];
  shapes: DrawingShape[];
  rows?: DrawingRow[];
}
