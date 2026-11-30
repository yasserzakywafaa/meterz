/**
 * Hybrid DWG takeoff: what the AI is asked to read, and in what shape.
 *
 * The AI reads (schedules, levels, thicknesses, bar sizes, tag counts, which view is which) and
 * points at geometry by layer name; it never multiplies anything. Numbers it cannot read are 0
 * and strings it cannot read are "" (strict schemas allow few nullable fields).
 */

export const ELEMENT_TYPES = [
  "footing",
  "combined_footing",
  "strip_footing",
  "raft",
  "blinding",
  "tie_beam",
  "slab_on_grade",
  "slab",
  "drop_panel",
  "beam",
  "column",
  "wall",
  "core_wall",
  "stair",
  "other",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const MEASURES = ["none", "layer_area", "layer_length", "layer_length_half"] as const;
export type Measure = (typeof MEASURES)[number];

export const BAR_ROLES = ["mesh", "longitudinal", "links", "callouts"] as const;
export type BarRole = (typeof BAR_ROLES)[number];

export const VIEW_KINDS = [
  "foundation_plan",
  "floor_plan",
  "roof_plan",
  "reinforcement_plan",
  "column_layout",
  "schedule",
  "section",
  "details",
  "notes",
  "architectural",
  "other",
] as const;

const barSchema = {
  type: "object",
  additionalProperties: false,
  required: ["role", "dia_mm", "count", "spacing_mm", "layers"],
  properties: {
    role: { type: "string", enum: BAR_ROLES },
    dia_mm: { type: "number" },
    count: { type: "number" },
    spacing_mm: { type: "number" },
    layers: { type: "number" },
  },
} as const;

export const elementSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "type", "tag", "floor", "count", "length_m", "width_m", "depth_m", "height_m", "area_m2",
    "measure", "measure_ref", "measure_layer", "clip_layer", "deduct_m2", "bars", "evidence",
  ],
  properties: {
    type: { type: "string", enum: ELEMENT_TYPES },
    tag: { type: "string" },
    floor: { type: "string" },
    count: { type: "number" },
    length_m: { type: "number" },
    width_m: { type: "number" },
    depth_m: { type: "number" },
    height_m: { type: "number" },
    area_m2: { type: "number" },
    measure: { type: "string", enum: MEASURES },
    measure_ref: { type: "string" },
    measure_layer: { type: "string" },
    clip_layer: { type: "string" },
    deduct_m2: { type: "number" },
    bars: { type: "array", items: barSchema },
    evidence: { type: "string" },
  },
} as const;

export const READ_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["view_kind", "title", "floor", "level_m", "repeats", "elements", "missing", "notes"],
  properties: {
    view_kind: { type: "string", enum: VIEW_KINDS },
    title: { type: "string" },
    floor: { type: "string" },
    level_m: { type: "number" },
    repeats: { type: "number" },
    elements: { type: "array", items: elementSchema },
    missing: { type: "array", items: { type: "string" } },
    notes: { type: "string" },
  },
} as const;

export const MERGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["elements", "missing", "assumptions"],
  properties: {
    elements: { type: "array", items: elementSchema },
    missing: { type: "array", items: { type: "string" } },
    assumptions: { type: "array", items: { type: "string" } },
  },
} as const;

const ELEMENT_RULES = `Element fields (one element = one group of identical members; numbers you cannot read = 0, text = ""):
- type: footing | combined_footing | strip_footing | raft | blinding (plain concrete under footings/beams) | tie_beam | slab_on_grade | slab (suspended) | drop_panel | beam | column | wall | core_wall | stair | other.
- tag: the schedule mark (F1, C3, TB1, B2, W1…) or "" for slabs. floor: e.g. "foundation", "ground", "first", "roof", "top roof".
- count: how many identical members (footing/column tags counted on the plan; for a slab or a typical floor, the number of floors it represents).
- length_m, width_m, depth_m: plan size and thickness/depth (footing L × B × thickness; beam width × total depth; slab depth = thickness; drop_panel depth = extra thickness below the slab). For a column or wall, length_m × width_m is the cross-section and height_m the clear height per storey (from the levels).
- area_m2: a plan area you read or estimate (drop panels, openings), used only when measure = "none".
- measure: let the code measure instead of you. "layer_area" = the closed outlines on measure_layer in the view measure_ref (slabs), or the area enclosed by its linework when it has no closed outlines (a slab on grade measured on the ground beam layer is taken as the panels between the beams); "layer_length" = open linework length on that layer; "layer_length_half" = half of it (beams drawn with two edge lines). A length measure also works for blinding strips under beams and for walls/parapets (length × width_m × height_m). measure_ref = the view id given to you (e.g. "PLANS.dwg#V6"). Use only layers listed for that view, and only when the numbers fit (a slab outline area close to the floor area, a beam length that fits the plan).
- clip_layer: with a length measure, the layer whose outlines cut the linework, so members are measured between them: the footing layer for tie beams and the blinding under them, the column layer for beams. Only a layer listed as "outside <layer>" for measure_layer in that view; "" = none.
- deduct_m2: openings, voids and stair wells to remove from a measured slab area (estimate from the drawing).
- bars: reinforcement read from schedules, plans or general notes. role "mesh" = bars at spacing_mm in a mat; layers = number of layers × directions (bottom both ways = 2; top and bottom both ways = 4). role "longitudinal" = count main bars of dia_mm along the member (all faces together). role "links" = stirrups/ties of dia_mm at spacing_mm. role "callouts" = use the reinforcement the software measured from the bar callouts of the view measure_ref (each view lists it); use it for slabs whose bars are given as many callouts (tags with spreads and lengths) instead of one mesh note, and never together with a mesh for the same slab.
- evidence: the exact text you read (≤ 120 characters).`;

export const READ_PROMPT = `You are a senior quantity surveyor reading one view of a structural CAD drawing for a concrete and reinforcement takeoff.
You get: the rendered view (tiles), the exact text strings inside it (with counts like "C3 (x5)" when a tag repeats), and what the software measured per layer (closed outlines: count, total m², largest m²; open linework: total m).

Do:
1. Say what the view is (view_kind), its title, which floor, its level (m, e.g. T.O.S +3.90) and how many floors it represents (repeats; 1 unless the drawing says typical for several floors).
2. List every concrete element group you can read here, with the fields below. Schedules: one element per row (sizes, bars) with count 0 if the count is not on this view. Plans: count tags of each type (use the text counts), give slab thickness and point at the slab outline layer, point beams at their layer.
3. missing: anything the drawing refers to that is not here (e.g. "beam schedule referenced by 'ACCORDING TO BEAM TABLE'").
Never multiply or add up quantities: the software does all the maths. Architectural, notes and detail views: return their useful facts (cover, lap length, concrete grade, typical bars) in notes and elements only when they define a member.

${ELEMENT_RULES}
Return only JSON matching the schema.`;

export const MERGE_PROMPT = `You are a senior quantity surveyor. Several views of one structural drawing set were read separately (JSON below, one block per view, each with the layer measurements the software made: layer | closed outlines | closed total m2 | largest m2 | open linework m | area enclosed by the linework m2 | outlines its loose lines form | linework length outside another layer's outlines). Merge them into ONE list of concrete element groups for the whole building, ready for the software to measure and calculate.

Rules:
- Each physical member group appears once. Take sizes and bars from schedules, counts from plans (foundation plan for footings and columns at foundation level), thickness and levels from plans and sections.
- Columns and walls: one element per storey range with its height_m from the levels (floor-to-floor minus the slab thickness above); count = members on that storey.
- Slabs and beams: one element per floor, measure from that floor's plan view (keep its measure_ref / measure_layer), count = repeats. Do not count the same floor twice when it appears on both a general arrangement and a reinforcement plan; take reinforcement (bars) from the reinforcement plan.
- Footing mesh, beam bars, column bars: from the schedules. If a member has no bar information anywhere, leave bars empty and add it to missing.
- Plain concrete (blinding) under footings: its own element (type blinding) with its sizes. Blinding under tie beams: another blinding element measured along the tie beam linework (same measure_ref, measure_layer and clip_layer as the tie beams) with its width and thickness.
- Tie beams and beams: point clip_layer at the footing / column layer when the view lists it, so they are measured between footings / columns. Give the total beam depth: the software deducts the slab of the same floor.
- Parapets and upstands: type wall, measured along their linework (length measure), width_m = thickness, height_m = height above the slab.
- Slab on grade: its own element (type slab_on_grade) with its thickness; the BOQ bills it by area.
- Ignore architectural views and anything outside the structure.
- assumptions: each figure you had to assume (e.g. "stair: 2 flights 1.2 m × 6 m × 0.2 m").

${ELEMENT_RULES}
Return only JSON matching the schema.`;
