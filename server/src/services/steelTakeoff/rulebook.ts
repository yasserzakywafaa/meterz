/**
 * The steel rulebook: how reinforcement is taken off a structural PDF, as the engineer does it by
 * hand. This file is the single source: the calculator takes its defaults from it, the AI prompts
 * quote it, and the chapter the Claude skill reads is generated from it (rulesDoc.ts).
 *
 * `confirmed` = the engineer explained this rule. A rule that is only standard practice stays false
 * until the engineer agrees with it, and every result that used it says so.
 */

export type RuleId =
  | "MESH"
  | "AREA"
  | "ADD-SET"
  | "ADD-COUNT"
  | "BEAM-BOTTOM"
  | "BEAM-TOP"
  | "BEAM-HANGER"
  | "BEAM-LINK"
  | "BEAM-SIDE"
  | "TIE-BEAM"
  | "COLUMN-BAR"
  | "COLUMN-LINK"
  | "FOOTING"
  | "COPIES"
  | "TOTAL";

export interface SteelRule {
  id: RuleId;
  title: string;
  formula: string;
  /** what to do when the drawing does not say, and what to watch for */
  note: string;
  source: "engineer" | "standard practice";
  confirmed: boolean;
}

export const RULES: readonly SteelRule[] = [
  {
    id: "MESH",
    title: "Slab mesh",
    formula: "net area × directions × (1000 / spacing) × kg/m, for each layer",
    note: "Top and bottom are separate layers. A mesh note runs both ways (2 directions). A slab mark (S1) gets its bars from the slab schedule.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "AREA",
    title: "Net slab area",
    formula: "slab outline − voids, separately for each thickness",
    note: "Measured by software from the outline and the drawing scale. Zones of different thickness or mesh are never added together first.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "ADD-SET",
    title: "Additional bars, spread over a width",
    formula: "(width / spacing) × L × kg/m",
    note: "L is printed beside the bar; the width is printed on the arrow that crosses it. Each direction is its own record: two crossed bars are two records. Without a printed L or width the set is Open.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "ADD-COUNT",
    title: "Additional bars, counted",
    formula: "count × faces × drawn bar length × kg/m",
    note: "For notes like 3T12 T&B beside a drawn bar line (T&B = 2 faces). The length is measured, so the line is Estimated.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "BEAM-BOTTOM",
    title: "Beam bottom bars (A1 + A2)",
    formula: "count × beam length × kg/m",
    note: "",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "BEAM-TOP",
    title: "Beam special top bars (C1 to C4)",
    formula: "count × (beam length + 2 × extension) × kg/m",
    note: "The extension is 1 m past each end. C1 is for external spans only.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "BEAM-HANGER",
    title: "Stirrup hangers (C6)",
    formula: "count × beam length × kg/m",
    note: "2T10 when the schedule does not give any.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "BEAM-LINK",
    title: "Beam stirrups (F1, G1)",
    formula: "2 × (width + depth) × (zone length / spacing) × kg/m",
    note: "F1 is the closer spacing near the supports, G1 the middle. Beams 400 mm wide or more have 4 branches: the same stirrup twice.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "BEAM-SIDE",
    title: "Beam side bars",
    formula: "2 × rows × beam length × kg/m",
    note: "From the drawing's own note, e.g. 2T10 every 300 mm when the beam is more than 600 mm deep below the slab. Rows = depth below slab / 300, rounded up, less one.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "TIE-BEAM",
    title: "Tie beams",
    formula: "(top + bottom count) × length × kg/m, and stirrups as for beams",
    note: "From the tie beam schedule.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COLUMN-BAR",
    title: "Column bars",
    formula: "count × storey height × kg/m",
    note: "The height is the difference between the printed levels. Laps and starter bars are not included.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COLUMN-LINK",
    title: "Column links",
    formula: "2 × (width + depth) × (storey height / spacing) × kg/m",
    note: "The outer link. An inner link of a shape code is Open until its size is known.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "FOOTING",
    title: "Footing mesh",
    formula: "each way: (side / spacing) × other side × kg/m, bottom and top",
    note: "Sizes of the reinforced concrete, not the plain concrete under it.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COPIES",
    title: "Identical floors and buildings",
    formula: "weight of one × number of identical ones",
    note: "Only when the drawing or the user says they are identical; the number is shown.",
    source: "engineer",
    confirmed: true,
  },
  {
    id: "TOTAL",
    title: "Total",
    formula: "sum of all lines; also per diameter and per m³ of concrete",
    note: "Full precision until the final sum. Open lines are never in the total, and the total is then called partial.",
    source: "engineer",
    confirmed: true,
  },
];

export const ruleOf = (id: RuleId): SteelRule => {
  const r = RULES.find((x) => x.id === id);
  if (!r) throw new Error(`Unknown steel rule ${id}`);
  return r;
};

/** How to read the bar notes on a drawing. */
export const NOTATION: ReadonlyArray<readonly [string, string]> = [
  ["T12-200, T12@200", "bars of 12 mm diameter, one every 200 mm"],
  ["3T12", "exactly 3 bars of 12 mm diameter"],
  ["R8-150", "mild steel bar of 8 mm diameter, one every 150 mm (usually stirrups)"],
  ["L = 2400", "the length of one bar, 2400 mm"],
  ["T&B", "the same bars in the top and in the bottom"],
  ["TOP / BOT", "top layer / bottom layer"],
  ["A1, A2", "first and second row of bottom bars in a beam"],
  ["C1", "special top bars of an external span"],
  ["C2, C3, C4", "special top bars"],
  ["C5", "common top bars over a support shared by two beams or slabs"],
  ["C6", "stirrup hangers"],
  ["F1, G1", "stirrups near the supports, stirrups in the middle"],
  ["B2 (250X600)", "beam type 2, 250 mm wide and 600 mm deep"],
];

export interface SteelSettings {
  /** nominal: bar weights to three figures, as in the engineer's tables; formula: d² / 162.2 */
  weights: "nominal" | "formula";
  /** bars in a spread: exactly width / spacing, or rounded up plus one */
  barCount: "exact" | "round_up_plus_one";
  /** stirrups: exactly length / spacing, or whole stirrups per metre as counted on site (150 mm = 6) */
  linkCount: "exact" | "whole_per_metre";
  /** beam length between the centres of its supports, or clear between their faces */
  beamLength: "centre" | "clear";
  /** how far special top bars run past each end of the beam (m) */
  topExtension_m: number;
  /** stirrup size: the full section, or less the cover plus hooks */
  linkSize: "gross" | "cover_and_hooks";
  cover_mm: number;
  linkHooks_mm: number;
  /** share of the beam length with the closer (F1) spacing */
  closeZoneShare: number;
  /** hangers when the schedule gives none */
  hangerDefault: { count: number; dia_mm: number };
  /** extra steel for laps and waste, in percent of every line */
  lapsAndWastePercent: number;
  /** extra steel per element (0.1 = 10%), only where the project sets it */
  uplift?: Partial<Record<"slab" | "beam" | "tie_beam" | "column" | "footing" | "stair" | "other", number>>;
}

/** What is built until the engineer answers; each answer changes a value here, not the formulas. */
export const DEFAULT_SETTINGS: Readonly<SteelSettings> = {
  weights: "nominal",
  barCount: "exact",
  linkCount: "exact",
  beamLength: "centre",
  topExtension_m: 1,
  linkSize: "gross",
  cover_mm: 25,
  linkHooks_mm: 200,
  closeZoneShare: 0.5,
  hangerDefault: { count: 2, dia_mm: 10 },
  lapsAndWastePercent: 0,
};

/** Questions for the engineer; the default used until they are answered. */
export const OPEN_QUESTIONS: ReadonlyArray<{ question: string; usedNow: string }> = [
  { question: "Is the number of bars exactly width / spacing, or rounded up plus one?", usedNow: "exactly width / spacing" },
  { question: "Are stirrups counted exactly, or as whole stirrups per metre (150 mm = 6)?", usedNow: "exactly length / spacing" },
  { question: "Is the beam length taken between column centres or clear between faces?", usedNow: "between centres" },
  { question: "Do special top bars always run 1 m past each end?", usedNow: "yes, 1 m" },
  { question: "Is the stirrup size the full section, or less cover plus hooks?", usedNow: "the full section" },
  { question: "How long are the F1 and G1 stirrup zones?", usedNow: "half of the beam each" },
  { question: "What percentage is added for laps and waste?", usedNow: "0%, listed as not included" },
  { question: "How long are the C5 common bars and the top bars of slab marks (S1, S2)?", usedNow: "left Open" },
  { question: "Are the column, footing and tie beam rules right?", usedNow: "used, marked as not confirmed" },
];

/** Never part of a total until the engineer gives a rule for them. */
export const NOT_INCLUDED = ["laps", "hooks and bends", "starter bars", "column bars below the top of the tie beams", "chairs and spacers", "waste"] as const;

/**
 * The engineer's own total for a project, when we have one. A result may be called accurate only
 * against such a figure, and only when every rule it used is confirmed.
 */
export interface EngineerReference {
  total_kg: number;
  givenBy: string;
}
