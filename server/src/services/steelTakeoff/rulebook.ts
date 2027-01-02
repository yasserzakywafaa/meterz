/**
 * The steel rulebook: how Meterz takes reinforcement off a structural PDF. Meterz owns
 * these rules; no person's name belongs in them. This file is the single source: the calculator takes its defaults from it, the AI prompts
 * quote it, and the chapter the Claude skill reads (rulesDoc.ts) and the steel rules page of the
 * dashboard (rulebookView.ts) are generated from it. What an admin changes on that page is kept
 * beside it (rulebookEdits.ts) and gives an edited copy of this book, never a second one.
 *
 * `confirmed` = the rule was checked and accepted for Meterz. Until then it is used, and every result
 * that used it says that it is awaiting confirmation. Admins confirm rules on the steel rules page.
 */

export type RuleId =
  | "MESH"
  | "AREA"
  | "ADD-SET"
  | "ADD-COUNT"
  | "ADD-DRAWN"
  | "ADD-PART"
  | "SLAB-TOP"
  | "STAIR"
  | "STARTER"
  | "BEAM-BOTTOM"
  | "BEAM-TOP"
  | "BEAM-HANGER"
  | "BEAM-LINK"
  | "BEAM-SIDE"
  | "BEAM-COMMON"
  | "BEAM-SUPPORT"
  | "STEP-LINK"
  | "STEP-SIDE"
  | "SIDE-SLAB"
  | "TIE-BEAM"
  | "SHORT-PIECE"
  | "COLUMN-BAR"
  | "COLUMN-LINK"
  | "COLUMN-INNER"
  | "STOREY-EVEN"
  | "WALL"
  | "WALL-TIE"
  | "FOOTING"
  | "COPIES"
  | "TOTAL";

/** The topics, in the order of the work: read the drawing, take off each element, add up. */
export type TopicId = "notation" | "ai_links" | "mesh" | "additional" | "beams" | "columns" | "footings" | "tie_beams" | "totals" | "open";

export interface RuleTopic {
  id: TopicId;
  stage: "read" | "element" | "result";
  title: string;
  summary: string;
}

export const TOPICS: readonly RuleTopic[] = [
  { id: "notation", stage: "read", title: "Bar notes", summary: "What the short notes on a drawing mean." },
  { id: "ai_links", stage: "read", title: "AI links", summary: "What the AI may join, and what it may never do." },
  { id: "mesh", stage: "element", title: "Mesh", summary: "The bars that run through the whole slab, both ways." },
  { id: "additional", stage: "element", title: "Additional bars", summary: "Extra slab bars where the plan asks for them." },
  { id: "beams", stage: "element", title: "Beams", summary: "Bars, stirrups and side bars, from the beam schedule." },
  { id: "columns", stage: "element", title: "Columns", summary: "Bars and links of each storey, from the column schedule." },
  { id: "footings", stage: "element", title: "Footings", summary: "Bars both ways, bottom and top, from the footing schedule." },
  { id: "tie_beams", stage: "element", title: "Tie beams", summary: "Bars and stirrups between the footings." },
  { id: "totals", stage: "result", title: "Totals and BOQ", summary: "Adding up, identical floors and the weight of a bar." },
  { id: "open", stage: "result", title: "Open and partial", summary: "What happens when the drawing does not say enough." },
];

/** One quantity of a formula, and where it comes from. */
export interface RuleInput {
  key: string;
  name: string;
  /** mm, m, m² or "" for a number */
  unit: string;
  from: string;
}

export interface SteelRule {
  id: RuleId;
  topic: TopicId;
  title: string;
  formula: string;
  inputs: readonly RuleInput[];
  /** the defaults this rule uses */
  uses: readonly SettingKey[];
  /** what to do when the drawing does not say, and what to watch for; figures belong in the defaults */
  note: string;
  source: "Meterz method" | "standard practice";
  confirmed: boolean;
  /** it supplies something the drawing leaves out: until it is confirmed, its weight is "Assumed", beside the counted total */
  fillsGap?: true;
}

export const RULES: readonly SteelRule[] = [
  {
    id: "MESH",
    topic: "mesh",
    title: "Slab mesh",
    formula: "net area × directions × (1000 / spacing) × kg/m, for each layer",
    inputs: [
      { key: "area", name: "Net area", unit: "m²", from: "measured on the drawing" },
      { key: "directions", name: "Directions", unit: "", from: "both ways unless the note says otherwise" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the mesh note or the slab schedule" },
    ],
    uses: [],
    note: "Top and bottom are separate layers. A mesh note runs both ways (2 directions). A slab mark (S1) gets its bars from the slab schedule.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "AREA",
    topic: "mesh",
    title: "Net slab area",
    formula: "slab outline − voids, separately for each thickness",
    inputs: [
      { key: "outline", name: "Slab outline", unit: "m²", from: "measured on the drawing" },
      { key: "voids", name: "Voids", unit: "m²", from: "openings marked on the plan" },
    ],
    uses: [],
    note: "Measured by software from the outline and the drawing scale. Zones of different thickness or mesh are never added together first.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "ADD-SET",
    topic: "additional",
    title: "Additional bars, spread over a width",
    formula: "(width / spacing) × L × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "printed on the arrow that crosses the bar" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the bar note" },
      { key: "length", name: "L", unit: "mm", from: "printed beside the bar" },
    ],
    uses: ["barCount"],
    note: "L is printed beside the bar; the width is printed on the arrow that crosses it. Each direction is its own record: two crossed bars are two records. Without a printed L or width the set is Open.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "ADD-COUNT",
    topic: "additional",
    title: "Additional bars, counted",
    formula: "count × faces × drawn bar length × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the bar note" },
      { key: "faces", name: "Faces", unit: "", from: "2 for T&B, otherwise 1" },
      { key: "length", name: "Drawn bar length", unit: "m", from: "measured on the drawing" },
    ],
    uses: [],
    note: "For notes like 3T12 T&B beside a drawn bar line (T&B = 2 faces). The length is measured, so the line is Estimated.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "ADD-DRAWN",
    topic: "additional",
    title: "Additional bars without a printed length",
    formula: "(width / spacing) × drawn length × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "printed on the arrow that crosses the bar" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the bar note" },
      { key: "length", name: "Drawn bar length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["barCount"],
    note: "The bar drawn beside its note is measured with the scale of the drawing. Without a drawn bar or an arrow the set stays Open.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "ADD-PART",
    topic: "additional",
    title: "Slab part with its own bars",
    formula: "area × (1000 / spacing) × kg/m, for each layer",
    inputs: [
      { key: "area", name: "Area", unit: "m²", from: "measured on the drawing" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the bar note" },
    ],
    uses: [],
    note: "The bars are taken in one direction, as they are drawn. The general mesh is not counted in this part.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "SLAB-TOP",
    topic: "mesh",
    title: "Top bars of slab marks",
    formula: "(edges of the panel / spacing) × 2 × reach × kg/m",
    inputs: [
      { key: "edges", name: "Edges of the panel", unit: "m", from: "measured on the drawing" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the slab schedule" },
    ],
    uses: ["supportReach_m"],
    note: "The bars cross every edge of the panel and reach the same distance to both sides. An outer edge is taken like an inner one.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "STAIR",
    topic: "additional",
    title: "Stair bars",
    formula: "share of the stair area × slope × (1000 / spacing) × kg/m",
    inputs: [
      { key: "area", name: "Share of the stair area", unit: "m²", from: "measured on the drawing" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the bar note" },
    ],
    uses: ["stairSlopePercent"],
    note: "The stair area on the plan is shared equally between its bar notes, and the slope of the flights is added.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "STARTER",
    topic: "additional",
    title: "Stair starter bars",
    formula: "count × length × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the crosses drawn on the plan" },
    ],
    uses: ["starterDiameters"],
    note: "The length is a number of bar diameters. Without drawn crosses the starters stay Open.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "BEAM-BOTTOM",
    topic: "beams",
    title: "Beam bottom bars (A1 + A2)",
    formula: "count × beam length × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["beamLength"],
    note: "",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "BEAM-TOP",
    topic: "beams",
    title: "Beam special top bars (C1 to C4)",
    formula: "count × (beam length + 2 × extension) × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["topExtension_m", "beamLength"],
    note: "The bars run past both ends of the beam. C1 is for external spans only.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "BEAM-HANGER",
    topic: "beams",
    title: "Stirrup hangers (C6)",
    formula: "count × beam length × kg/m",
    inputs: [
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["hangerDefault", "beamLength"],
    note: "When the schedule gives none, the default hangers are used.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "BEAM-LINK",
    topic: "beams",
    title: "Beam stirrups (F1, G1)",
    formula: "2 × (width + depth) × (zone length / spacing) × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "the beam mark or the schedule" },
      { key: "depth", name: "Depth", unit: "mm", from: "the beam mark or the schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the beam schedule" },
    ],
    uses: ["closeZonePercent", "fourBranchesFrom_mm", "linkCount", "linkSize", "cover_mm", "linkHooks_mm", "beamLength"],
    note: "F1 is the closer spacing near the supports, G1 the middle. Wide beams have 4 branches: the same stirrup twice.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "BEAM-SIDE",
    topic: "beams",
    title: "Beam side bars",
    formula: "2 × rows × beam length × kg/m",
    inputs: [
      { key: "depth", name: "Depth", unit: "mm", from: "the beam mark or the schedule" },
      { key: "slab", name: "Slab thickness", unit: "mm", from: "the circled figure on the plan" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["sideBars", "beamLength"],
    note: "From the drawing's own note; without one, the default side bars are used. Rows = depth below the slab / spacing of the rows, rounded up, less one.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "BEAM-COMMON",
    topic: "beams",
    title: "Common top bars over a support (C5)",
    formula: "count × (support + 2 × reach) × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "support", name: "Support", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["supportReach_m"],
    note: "Counted once for each support that two beams share, with the bars the schedule gives for that pair of beams.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "BEAM-SUPPORT",
    topic: "beams",
    title: "Top bars near the supports",
    formula: "count × share of the span × beam length × kg/m, for each end they belong to",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["supportShare", "beamLength"],
    note: "For schedules that give the continuous top bars and the extra ones apart. Bars over an inner support belong to each end where the beam carries on, bars at an outer end to the others.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "STEP-LINK",
    topic: "beams",
    title: "Stirrups of stepped beams",
    formula: "2 × (width + other width + depth) × (zone length / spacing) × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "the beam mark or the schedule" },
      { key: "other", name: "Other width", unit: "mm", from: "the beam mark or the schedule" },
      { key: "depth", name: "Depth", unit: "mm", from: "the beam mark or the schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the beam schedule" },
    ],
    uses: ["closeZonePercent", "linkCount", "linkSize", "cover_mm", "linkHooks_mm", "beamLength"],
    note: "One closed stirrup around each part of the section. Where the step is does not change the weight.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "STEP-SIDE",
    topic: "beams",
    title: "Side bars of stepped beams",
    formula: "2 × rows × beam length × kg/m",
    inputs: [
      { key: "depth", name: "Depth", unit: "mm", from: "the beam mark or the schedule" },
      { key: "slab", name: "Slab thickness", unit: "mm", from: "the circled figure on the plan" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["sideBars", "beamLength"],
    note: "From the drawing's note for broken beams; without one, the default side bars are used.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "SIDE-SLAB",
    topic: "beams",
    title: "Side bars between two slab thicknesses",
    formula: "2 × rows × beam length × kg/m",
    inputs: [
      { key: "depth", name: "Depth", unit: "mm", from: "the beam mark or the schedule" },
      { key: "slab", name: "Slab thickness", unit: "mm", from: "the circled figure on the plan" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["sideBars", "beamLength"],
    note: "When the plan has several thicknesses and they would give different side bars, the thinnest slab is used.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "TIE-BEAM",
    topic: "tie_beams",
    title: "Tie beams",
    formula: "(top + bottom count) × length × kg/m, and stirrups as for beams",
    inputs: [
      { key: "count", name: "Top + bottom count", unit: "", from: "the tie beam schedule" },
      { key: "length", name: "Length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["beamLength", "closeZonePercent", "linkCount", "linkSize", "cover_mm", "linkHooks_mm", "fourBranchesFrom_mm"],
    note: "From the tie beam schedule. A tie beam without a number is the type a written note names, or the only type of its size.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "SHORT-PIECE",
    topic: "tie_beams",
    title: "Short piece of a beam",
    formula: "bars and stirrups as for its beam, over the piece that is left",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "length", name: "Length", unit: "m", from: "measured on the drawing" },
    ],
    uses: ["linkCount", "linkSize", "cover_mm", "linkHooks_mm"],
    note: "For a mark on a short piece beside another beam in the same line: the length is what the other beam leaves.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "COLUMN-BAR",
    topic: "columns",
    title: "Column bars",
    formula: "count × storey height × kg/m",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the column schedule" },
      { key: "height", name: "Storey height", unit: "m", from: "the printed levels" },
    ],
    uses: [],
    note: "The height is the difference between the printed levels. Laps and starter bars are not included.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COLUMN-LINK",
    topic: "columns",
    title: "Column links",
    formula: "2 × (width + depth) × (storey height / spacing) × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "the column schedule" },
      { key: "depth", name: "Depth", unit: "mm", from: "the column schedule" },
      { key: "height", name: "Storey height", unit: "m", from: "the printed levels" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the links of the shape code" },
    ],
    uses: ["linkCount", "linkSize", "cover_mm", "linkHooks_mm"],
    note: "The outer link. An inner link of a shape code has its own rule.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COLUMN-INNER",
    topic: "columns",
    title: "Inner column links",
    formula: "2 × (width + inner depth) × (storey height / spacing) × kg/m",
    inputs: [
      { key: "width", name: "Width", unit: "mm", from: "the column schedule" },
      { key: "depth", name: "Depth", unit: "mm", from: "the column schedule" },
      { key: "bars", name: "Bars in the column", unit: "", from: "the column schedule" },
      { key: "height", name: "Storey height", unit: "m", from: "the printed levels" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the links of the shape code" },
    ],
    uses: ["linkCount", "linkSize", "cover_mm", "linkHooks_mm"],
    note: "Half of the bars stand on each long side, evenly spread. The inner link goes around all but the corner bars; with one inner bar on a side it is a tie across the column.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "STOREY-EVEN",
    topic: "columns",
    title: "Height of a storey without a printed level",
    formula: "(level above − level below) / number of storeys between them",
    inputs: [
      { key: "above", name: "Level above", unit: "m", from: "the printed levels" },
      { key: "below", name: "Level below", unit: "m", from: "the printed levels" },
      { key: "storeys", name: "Storeys between them", unit: "", from: "the names of the floors" },
      { key: "count", name: "Count", unit: "", from: "the column schedule" },
    ],
    uses: [],
    note: "Only between two floors with a printed level, and only when the storeys come out between 2.60 and 5.50 m high.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "WALL",
    topic: "columns",
    title: "Wall bars",
    formula: "both faces: (length / spacing) × storey height up, (height / spacing) × length along; the bars at each end × 2 × height",
    inputs: [
      { key: "length", name: "Length", unit: "mm", from: "the wall schedule" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the wall schedule" },
      { key: "height", name: "Storey height", unit: "m", from: "the printed levels" },
    ],
    uses: ["barCount"],
    note: "The spaced bars stand in both faces of the wall, and the counted bars at both ends.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "WALL-TIE",
    topic: "columns",
    title: "Ties through a wall",
    formula: "(length / spacing) × (height / spacing) × 2 × thickness × kg/m",
    inputs: [
      { key: "length", name: "Length", unit: "mm", from: "the wall schedule" },
      { key: "height", name: "Storey height", unit: "m", from: "the printed levels" },
      { key: "thickness", name: "Thickness", unit: "mm", from: "the wall schedule" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the wall schedule" },
    ],
    uses: [],
    note: "The printed spacing is used along the wall and up it. One tie is twice as long as the wall is thick.",
    source: "standard practice",
    confirmed: false,
    fillsGap: true,
  },
  {
    id: "FOOTING",
    topic: "footings",
    title: "Footing mesh",
    formula: "each way: (side / spacing) × other side × kg/m, bottom and top",
    inputs: [
      { key: "side", name: "Side", unit: "mm", from: "the footing schedule" },
      { key: "spacing", name: "Spacing", unit: "mm", from: "the footing schedule" },
      { key: "other", name: "Other side", unit: "mm", from: "the footing schedule" },
    ],
    uses: ["barCount"],
    note: "Sizes of the reinforced concrete, not the plain concrete under it. A footing without a mark is the only type of the schedule with its drawn size.",
    source: "standard practice",
    confirmed: false,
  },
  {
    id: "COPIES",
    topic: "totals",
    title: "Identical floors and buildings",
    formula: "weight of one × number of identical ones",
    inputs: [
      { key: "count", name: "Count", unit: "", from: "the beam schedule" },
      { key: "length", name: "Beam length", unit: "m", from: "measured on the drawing" },
      { key: "copies", name: "Identical ones", unit: "", from: "the drawing or the user" },
    ],
    uses: [],
    note: "Only when the drawing or the user says they are identical; the number is shown.",
    source: "Meterz method",
    confirmed: true,
  },
  {
    id: "TOTAL",
    topic: "totals",
    title: "Total",
    formula: "sum of all lines; also per diameter and per m³ of concrete",
    inputs: [
      { key: "lines", name: "Lines", unit: "", from: "every line that is not open" },
    ],
    uses: ["weights", "lapsAndWastePercent"],
    note: "Full precision until the final sum. Open lines are never in the total, and the total is then called partial.",
    source: "Meterz method",
    confirmed: true,
  },
];

export const ruleOf = (id: RuleId, rules: readonly SteelRule[] = RULES): SteelRule => {
  const r = rules.find((x) => x.id === id);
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
  /** nominal: bar weights to three figures, as in bar tables; formula: d² / 162.2 */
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
  /** part of the beam length with the closer (F1) spacing, in percent */
  closeZonePercent: number;
  /** beams of this width or more have 4 branches, unless the drawing gives its own width */
  fourBranchesFrom_mm: number;
  /** hangers when the schedule gives none */
  hangerDefault: { count: number; dia_mm: number };
  /** side bars when the drawing has no note for them */
  sideBars: { count: number; dia_mm: number; spacing_mm: number; over_depth_mm: number };
  /** how far top bars over a support reach to each side of it, when the drawing does not say (m) */
  supportReach_m: number;
  /** length of the extra top bars near a support, in percent of the beam length */
  supportShare: { inner: number; outer: number; cantilever: number };
  /** added to the plan area of a stair for the slope of its flights, in percent */
  stairSlopePercent: number;
  /** length of a stair starter bar, in bar diameters */
  starterDiameters: number;
  /** extra steel for laps and waste, in percent of every line */
  lapsAndWastePercent: number;
  /** extra steel per element (0.1 = 10%), only where the project sets it */
  uplift?: Partial<Record<"slab" | "beam" | "tie_beam" | "column" | "footing" | "stair" | "other", number>>;
}

/** A default of the rulebook. The project's own uplift is not one. */
export type SettingKey = Exclude<keyof SteelSettings, "uplift">;

/** Used until a question is answered; each answer changes a value here, not the formulas. */
export const DEFAULT_SETTINGS: Readonly<SteelSettings> = {
  weights: "nominal",
  barCount: "exact",
  linkCount: "exact",
  beamLength: "centre",
  topExtension_m: 1,
  linkSize: "gross",
  cover_mm: 25,
  linkHooks_mm: 200,
  closeZonePercent: 50,
  fourBranchesFrom_mm: 400,
  hangerDefault: { count: 2, dia_mm: 10 },
  sideBars: { count: 2, dia_mm: 10, spacing_mm: 300, over_depth_mm: 600 },
  supportReach_m: 1,
  supportShare: { inner: 30, outer: 25, cantilever: 250 },
  stairSlopePercent: 15,
  starterDiameters: 100,
  lapsAndWastePercent: 0,
};

/** Diameters a bar can have (mm). */
export const BAR_SIZES = [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 40] as const;

/** A number that may be changed, and its limits. */
export interface NumberField {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  whole?: boolean;
  oneOf?: readonly number[];
}

export type SettingSpec = {
  key: SettingKey;
  label: string;
  /** still to be answered */
  question?: string;
} & (
  | { kind: "choice"; options: readonly { value: string; label: string }[] }
  | { kind: "number"; field: NumberField }
  | { kind: "group"; fields: readonly NumberField[] }
);

/** How each default is called, what it may be, and the question it stands for. */
export const SETTING_SPECS: readonly SettingSpec[] = [
  { key: "weights", label: "Weight of a bar per metre", kind: "choice", options: [{ value: "nominal", label: "d² / 162.2, to three figures as in bar tables" }, { value: "formula", label: "d² / 162.2, not rounded" }] },
  { key: "barCount", label: "Number of bars", question: "Is the number of bars exactly width / spacing, or rounded up plus one?", kind: "choice", options: [{ value: "exact", label: "exactly width / spacing" }, { value: "round_up_plus_one", label: "rounded up, plus one" }] },
  { key: "linkCount", label: "Number of stirrups", question: "Are stirrups counted exactly, or as whole stirrups per metre (150 mm = 6)?", kind: "choice", options: [{ value: "exact", label: "exactly length / spacing" }, { value: "whole_per_metre", label: "whole stirrups per metre (150 mm = 6)" }] },
  { key: "beamLength", label: "Beam length", question: "Is the beam length taken between column centres or clear between faces?", kind: "choice", options: [{ value: "centre", label: "between the centres of the supports" }, { value: "clear", label: "clear between the faces of the supports" }] },
  { key: "topExtension_m", label: "Top bars past each end of the beam", question: "How far do special top bars run past each end?", kind: "number", field: { key: "topExtension_m", label: "", unit: "m", min: 0, max: 5 } },
  { key: "linkSize", label: "Stirrup size", question: "Is the stirrup size the full section, or less cover plus hooks?", kind: "choice", options: [{ value: "gross", label: "the full section" }, { value: "cover_and_hooks", label: "the section less the cover, plus hooks" }] },
  { key: "cover_mm", label: "Cover, when it is taken off the stirrup", kind: "number", field: { key: "cover_mm", label: "", unit: "mm", min: 0, max: 100 } },
  { key: "linkHooks_mm", label: "Hooks of one stirrup, when they are added", kind: "number", field: { key: "linkHooks_mm", label: "", unit: "mm", min: 0, max: 1000 } },
  { key: "closeZonePercent", label: "Part of the beam with the closer F1 stirrups", question: "How long are the F1 and G1 stirrup zones?", kind: "number", field: { key: "closeZonePercent", label: "", unit: "%", min: 0, max: 100 } },
  { key: "fourBranchesFrom_mm", label: "Beam width from which stirrups have 4 branches", kind: "number", field: { key: "fourBranchesFrom_mm", label: "", unit: "mm", min: 100, max: 3000 } },
  { key: "hangerDefault", label: "Hangers when the schedule gives none", kind: "group", fields: [
    { key: "count", label: "Bars", unit: "", min: 1, max: 10, whole: true },
    { key: "dia_mm", label: "Diameter", unit: "mm", min: 6, max: 40, oneOf: BAR_SIZES },
  ] },
  { key: "sideBars", label: "Side bars when the drawing has no note", kind: "group", fields: [
    { key: "count", label: "Bars in a row", unit: "", min: 1, max: 10, whole: true },
    { key: "dia_mm", label: "Diameter", unit: "mm", min: 6, max: 40, oneOf: BAR_SIZES },
    { key: "spacing_mm", label: "A row every", unit: "mm", min: 50, max: 1000 },
    { key: "over_depth_mm", label: "Deeper below the slab than", unit: "mm", min: 100, max: 3000 },
  ] },
  { key: "supportReach_m", label: "Top bars past each side of a support", question: "How far do common top bars and the top bars of slab marks reach past the support?", kind: "number", field: { key: "supportReach_m", label: "", unit: "m", min: 0.1, max: 5 } },
  { key: "supportShare", label: "Top bars near a support, part of the beam length", question: "How long are the extra top bars near the supports?", kind: "group", fields: [
    { key: "inner", label: "At an inner support, to each side", unit: "%", min: 5, max: 100 },
    { key: "outer", label: "At an outer end", unit: "%", min: 5, max: 100 },
    { key: "cantilever", label: "Of a cantilever, with the part behind its support", unit: "%", min: 100, max: 500 },
  ] },
  { key: "stairSlopePercent", label: "Slope of a stair, added to its area on the plan", kind: "number", field: { key: "stairSlopePercent", label: "", unit: "%", min: 0, max: 60 } },
  { key: "starterDiameters", label: "Length of a stair starter, in bar diameters", question: "How long is a stair starter bar?", kind: "number", field: { key: "starterDiameters", label: "", unit: "Ø", min: 20, max: 200, whole: true } },
  { key: "lapsAndWastePercent", label: "Laps and waste", question: "What percentage is added for laps and waste?", kind: "number", field: { key: "lapsAndWastePercent", label: "", unit: "%", min: 0, max: 50 } },
];

export const specOf = (key: SettingKey): SettingSpec => {
  const x = SETTING_SPECS.find((s) => s.key === key);
  if (!x) throw new Error(`Unknown steel default ${key}`);
  return x;
};

/** Questions that no default can answer. */
export const OPEN_QUESTIONS: ReadonlyArray<{ question: string; usedNow: string }> = [
  { question: "Are the rules that fill a gap right?", usedNow: "calculated, and shown as Assumed beside the total" },
  { question: "Are the rules marked as unconfirmed right?", usedNow: "used, and every result says so" },
];

/** How a result speaks about itself, and what the AI may do. The code holds to these; nobody can edit them. */
export const PRINCIPLES: ReadonlyArray<{ topic: TopicId; title: string; text: string }> = [
  { topic: "open", title: "Read", text: "Every number is printed on the drawing." },
  { topic: "open", title: "Estimated", text: "The line uses a default, or a length or area measured on the drawing." },
  { topic: "open", title: "Open", text: "Something is missing. The line is listed with its reason and is never in the total." },
  { topic: "open", title: "Assumed", text: "The drawing leaves one thing out and a written rule supplies it. Until that rule is confirmed, the weight stands in a sum of its own, never in the total." },
  { topic: "open", title: "Partial", text: "While anything is open or assumed, every total says partial. No screen and no setting can hide it." },
  { topic: "open", title: "Unconfirmed", text: "A rule that is awaiting confirmation is used, and the result says which rules and how many kilograms." },
  { topic: "open", title: "Accurate", text: "A result may be called accurate only when nothing is open, every rule it used is confirmed, and it was checked against a reference total." },
  { topic: "open", title: "Steel in sections", text: "Steel drawn only in sections is one open line for each sheet. A person can confirm that the sections were compared and nothing is missing. That closes this line only, is kept with who and when, and can be undone." },
  { topic: "open", title: "Corrections", text: "A value corrected in the review counts for that takeoff only. It is recorded with the old and the new value, who and when. It never changes a rule or a default." },
  { topic: "ai_links", title: "Code reads and calculates", text: "Software reads the bars, tables, scale, areas and lengths, and numbers them. The same drawing always gives the same numbers." },
  { topic: "ai_links", title: "The AI only points", text: "It links two numbered things: a bar to its printed length or width, a mark to its schedule row, a slab zone to its mesh, a beam to the slab beside it, or a bar to a stair." },
  { topic: "ai_links", title: "Never a weight", text: "The AI never returns a weight, an area or a total, and it cannot give a number of its own. Code calculates them." },
  { topic: "ai_links", title: "Every link is checked", text: "A link to something that is not on the sheet is refused and listed. What stays unlinked stays open for a person." },
  { topic: "ai_links", title: "Notes are shown, not applied", text: "When a written note may change a rule, the AI points at it and a person decides." },
];

/** Never part of a total until there is a rule for them. */
export const NOT_INCLUDED = ["laps", "hooks and bends", "starter bars", "column bars below the top of the tie beams", "chairs and spacers", "waste"] as const;

/**
 * A total from outside Meterz for the same drawings, when there is one. A result may be called
 * accurate only against such a figure, and only when every rule it used is confirmed.
 */
export interface ReferenceTotal {
  total_kg: number;
  source: string;
}

/** The rulebook a takeoff is calculated with: this file, or an admin's edited copy of it. */
export interface Rulebook {
  rules: readonly SteelRule[];
  settings: Readonly<SteelSettings>;
  /** what differs from this file, in plain words; empty when nothing does */
  edited: readonly string[];
  /** when an admin confirmed a rule (ISO time); rules confirmed in this file have none */
  confirmedAt?: Partial<Record<RuleId, string>>;
}

export const STANDARD_RULEBOOK: Rulebook = { rules: RULES, settings: DEFAULT_SETTINGS, edited: [] };
