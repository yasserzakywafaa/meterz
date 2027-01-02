/** What python/pdf_takeoff/rebar_reader.py reports for one sheet. Facts only: nothing is weighed there. */

export type Box = [number, number, number, number];

export interface ReadBar {
  dia: number;
  grade: "T" | "R";
  count: number | null;
  spacing: number | null;
  text: string;
}

export interface ScheduleRow {
  mark: string;
  /** the AI copied this row from the sheet; the software found its values printed there */
  copied?: true;
  unread: string[];
  bottom?: ReadBar[];
  top?: ReadBar[];
  top_external?: ReadBar[];
  hangers?: ReadBar[];
  side?: ReadBar[];
  /** more top bars near the supports: over inner supports, at outer ends, over a cantilever, or by side */
  top_inner?: ReadBar[];
  top_outer?: ReadBar[];
  top_cantilever?: ReadBar[];
  top_left?: ReadBar[];
  top_right?: ReadBar[];
  links?: ReadBar[];
  links_ends?: ReadBar[];
  links_middle?: ReadBar[];
  links_inner?: ReadBar[];
  common?: ReadBar[];
  common_between?: string;
  b_mm?: number;
  h_mm?: number;
  legs?: number;
  toc?: number;
  /** reinforced concrete length, width, depth */
  rc_mm?: number[];
  pc_mm?: number[];
  storeys?: ReadStorey[];
}

/** One storey of a column or a wall. */
export interface ReadStorey {
  span: string;
  bars: ReadBar[];
  b_mm: number | null;
  h_mm: number | null;
  shape: string | null;
  /** stirrups written in the cell itself; count = stirrups at each place, the first around all bars */
  links?: ReadBar[];
  /** "drawn": the schedule prints no size, it was measured from its sketch */
  size_from?: "drawn";
  /** of a wall: bars up, bars along, ties through it */
  vertical?: ReadBar[];
  horizontal?: ReadBar[];
  ties?: ReadBar[];
}

export interface ReadSchedule {
  kind: "beam" | "tie_beam" | "slab" | "column" | "footing" | "wall";
  title: string;
  table_id: string;
  bbox: number[];
  rows: ScheduleRow[];
}

export interface ReadNotes {
  side_bars?: { count: number; dia: number; spacing: number; over_depth_mm: number; text: string };
  c1_external_only?: { text: string };
  four_branches?: { from_width_mm: number; text: string };
  /** "ALL TIE BEAMS ARE TB1 UNLESS NOTED OTHERWISE" */
  all_tie_beams?: { mark: string; text: string };
  /** "FOUNDATION LEVEL IS (-1.50) FROM GROUND FLOOR LEVEL" */
  foundation_below_ground_m?: { value: number; text: string };
  broken_beams?: { text: string; side?: { count: number; dia: number; spacing: number } };
}

/** What the AI linked, after the code checked it (links.ts). */
export interface Linked {
  /** in words, e.g. 'length "2400" (beside the bar)' */
  linked?: string[];
}

export interface LinkedRow extends Linked {
  /** schedule row used instead of the mark's own */
  row_mark?: string;
}

export interface ReadMark extends LinkedRow {
  mark: string;
  bbox: Box;
  /** a footing without a mark: its type is the only one with the drawn size */
  by_size?: boolean;
}

export interface ReadSet extends Linked {
  dia: number;
  grade: "T" | "R";
  spacing: number;
  text: string;
  both_faces: boolean;
  length_mm: number | null;
  width_mm: number | null;
  /** "text and arrow": printed and checked against its drawn arrow */
  width_from: "text and arrow" | "text" | "arrow" | null;
  stair: boolean;
  /** this note is the whole reinforcement of a part of the slab of this area, so the general mesh is not counted there */
  own_area_m2?: number;
  /** without a printed length: the bar as it is drawn, and the width on the arrow it meets */
  drawn_length_mm?: number;
  drawn_width_mm?: number;
  /** stair starters, and how many are drawn */
  starter?: boolean;
  drawn_count?: number;
  /** it lies beside the measured stair: the same note as one in it */
  stair_by_note?: boolean;
  /** one layer of bars over the whole stair, in one direction */
  stair_layer?: boolean;
  bbox: Box;
}

export interface ReadCounted extends Linked {
  dia: number;
  grade: "T" | "R";
  count: number;
  faces: number;
  length_mm: number | null;
  /** the length is printed in the note: "4Ø16X160cm" */
  printed?: boolean;
  text: string;
  bbox: Box;
}

export interface ReadBeam extends LinkedRow {
  mark: string;
  text: string;
  b_mm: number | null;
  h_mm: number | null;
  /** sizes like 120/250X1000: the section has a step */
  stepped: boolean;
  tie: boolean;
  /** a tie beam without a mark: its type is the only one with the drawn width */
  by_width?: boolean;
  bbox: Box;
  length_clear_mm?: number | null;
  length_centre_mm?: number | null;
  /** what is left of a run after the beam beside it, when its own length could not be told apart */
  piece_mm?: number;
  ends?: ("column" | "beam")[];
  /** does another beam carry on past this end? */
  continues?: boolean[];
  same_as?: Box;
  /** thickness of the slab beside it, when the plan has several */
  slab_mm?: number;
  strip?: Box;
}

export interface ReadView {
  view_id: string;
  title: string;
  /** from: "bars" = bars drawn beside their printed length; "set" = as the other sheets were printed; else written dimensions */
  scale: { pt_per_mm: number; ratio: number; agreeing: number; stated: number | null; differs: boolean; from?: "bars" | "set" } | null;
  thickness: { mm: number; at: [number, number] }[];
  marks: { footing: ReadMark[]; column: ReadMark[]; slab: ReadMark[]; wall?: ReadMark[] };
  /** of a foundation plan without marks: reinforced concrete inside plain concrete, and how far that reaches past it */
  footprints?: { size_mm: [number, number]; plain_mm: number; corners: number; bbox: Box }[];
  /** outlines of the footings beside their marks, and of the stairs: for the picture of the drawing, never for a quantity */
  pads?: { bbox: Box }[];
  stairs?: Box[];
  /** of a foundation plan whose tie beams have no mark: pairs of parallel lines */
  strips?: { width_mm: number; length_mm: number; bbox: Box }[];
  levels: number[];
  mesh: { top: MeshLayer | null; bottom: MeshLayer | null; bbox: Box; zones?: string[] }[];
  sets: ReadSet[];
  counted: ReadCounted[];
  beams: ReadBeam[];
  columns?: Box[];
  slab: {
    gross_m2: number;
    openings_m2: number;
    stairs_m2: number;
    mesh_m2: number;
    /** floor less voids and stairs, by printed thickness; split: shared out to the nearest figure */
    /** drop: so many drop panels around columns */
    by_thickness?: { mm: number; area_m2: number; split: boolean; drop?: number }[];
    panels: ({ mark: string; area_m2: number; bbox: Box } & LinkedRow)[];
    /** the rest of the floor between the beams, in parts */
    rooms?: { id: string; area_m2: number; bbox: Box }[];
    /** parts with their own top and bottom bars, already taken out of mesh_m2 */
    own_bars?: { text: string; area_m2: number; bbox: Box }[];
    openings: Box[];
    outline: [number, number][];
  } | null;
  unread: { what: string; reason: string }[];
  /** words and marks of elements this reader does not take off (walls, rafts, piles, typical floors) */
  other_elements?: string[];
  /** printed bar notes and numbers that nothing has used: what the AI may point at */
  texts?: { id: string; kind: "bar" | "length"; text: string; bbox: Box }[];
  /** written notes the AI says change a rule: shown to the person, never applied */
  note_flags?: { text: string; rule: string }[];
  /** identical floors this plan stands for */
  repeat?: number;
}

export interface MeshLayer {
  dia: number;
  grade: "T" | "R";
  spacing: number;
}

export interface SheetRebar {
  schedules: ReadSchedule[];
  shape_codes: { shape: string; links: ReadBar[]; bars: number | null }[];
  notes: ReadNotes;
  /** written lines about reinforcement */
  note_lines?: string[];
  /** printed levels of every plan, also of those without bars */
  levels?: { title: string; levels: number[] }[];
  /** bar notes outside every plan and table: steel drawn in sections and details, not taken off */
  section_bars?: { sections: string[]; bars: string[]; notes: number; bbox: Box } | null;
  views: ReadView[];
}

export interface SheetFacts {
  /** sheet name, e.g. the file name without its ending */
  sheet: string;
  page: number;
  rebar: SheetRebar;
}
