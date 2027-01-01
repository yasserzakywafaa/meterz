/** One worked example per rule. The figures go through the calculator, so an example always shows what it does now. */

import { sideRows } from "./assemble";
import { computeLine, linkPerimeter } from "./calculator";
import type { BarRecord, Measure } from "./records";
import type { RuleId, SteelSettings } from "./rulebook";

interface RuleExample {
  /** the bar as it is written on a drawing */
  bar: (s: Readonly<SteelSettings>) => string;
  dia_mm: (s: Readonly<SteelSettings>) => number;
  /** by the key of the rule's inputs */
  values: Record<string, number>;
  measure: (v: Record<string, number>, s: Readonly<SteelSettings>) => Measure;
  times?: (v: Record<string, number>, s: Readonly<SteelSettings>) => number;
}

const fixed = <T,>(x: T) => () => x;

/** AREA and TOTAL have none: an area is measured on the drawing, and a total only adds up. */
export const EXAMPLES: Partial<Record<RuleId, RuleExample>> = {
  MESH: { bar: fixed("T12-200"), dia_mm: fixed(12), values: { area: 170, directions: 2, spacing: 200 }, measure: (v) => ({ kind: "area", area_m2: v.area, spacing_mm: v.spacing, directions: 2 }) },
  "ADD-SET": { bar: fixed("T16-200"), dia_mm: fixed(16), values: { width: 3000, spacing: 200, length: 2400 }, measure: (v) => ({ kind: "spread", width_mm: v.width, spacing_mm: v.spacing, length_mm: v.length }) },
  "ADD-COUNT": { bar: fixed("3T12 T&B"), dia_mm: fixed(12), values: { count: 3, faces: 2, length: 2.5 }, measure: (v) => ({ kind: "count", count: v.count * v.faces, length_m: v.length }) },
  "BEAM-BOTTOM": { bar: fixed("4T16"), dia_mm: fixed(16), values: { count: 4, length: 5 }, measure: (v) => ({ kind: "count", count: v.count, length_m: v.length }) },
  "BEAM-TOP": { bar: fixed("2T16"), dia_mm: fixed(16), values: { count: 2, length: 5 }, measure: (v, s) => ({ kind: "count", count: v.count, length_m: v.length + 2 * s.topExtension_m }) },
  "BEAM-HANGER": { bar: ({ hangerDefault: h }) => `${h.count}T${h.dia_mm}`, dia_mm: (s) => s.hangerDefault.dia_mm, values: { length: 5 }, measure: (v, s) => ({ kind: "count", count: s.hangerDefault.count, length_m: v.length }) },
  "BEAM-LINK": {
    bar: fixed("F1 R8-100"), dia_mm: fixed(8), values: { width: 250, depth: 600, length: 5, spacing: 100 },
    // with no F1 zone at all, the same stirrups are shown over the whole beam
    measure: (v, s) => ({ kind: "links", perimeter_m: linkPerimeter(v.width, v.depth, s), run_m: (v.length * (s.closeZonePercent || 100)) / 100, spacing_mm: v.spacing }),
    times: (v, s) => (v.width >= s.fourBranchesFrom_mm ? 2 : 1),
  },
  "BEAM-SIDE": {
    bar: ({ sideBars: b }) => `${b.count}T${b.dia_mm}`, dia_mm: (s) => s.sideBars.dia_mm, values: { depth: 1100, slab: 200, length: 5 },
    measure: (v, s) => ({ kind: "count", count: s.sideBars.count * sideRows(v.depth, [v.slab], { spacing: s.sideBars.spacing_mm, over_depth_mm: s.sideBars.over_depth_mm })[0], length_m: v.length }),
  },
  "TIE-BEAM": { bar: fixed("3T16 + 3T16"), dia_mm: fixed(16), values: { count: 6, length: 4 }, measure: (v) => ({ kind: "count", count: v.count, length_m: v.length }) },
  "COLUMN-BAR": { bar: fixed("8T16"), dia_mm: fixed(16), values: { count: 8, height: 3.2 }, measure: (v) => ({ kind: "count", count: v.count, length_m: v.height }) },
  "COLUMN-LINK": { bar: fixed("R8-150"), dia_mm: fixed(8), values: { width: 300, depth: 500, height: 3.2, spacing: 150 }, measure: (v, s) => ({ kind: "links", perimeter_m: linkPerimeter(v.width, v.depth, s), run_m: v.height, spacing_mm: v.spacing }) },
  FOOTING: { bar: fixed("T12-200"), dia_mm: fixed(12), values: { side: 1500, spacing: 200, other: 2000 }, measure: (v) => ({ kind: "spread", width_mm: v.side, spacing_mm: v.spacing, length_mm: v.other }) },
  COPIES: { bar: fixed("4T16"), dia_mm: fixed(16), values: { count: 4, length: 5, copies: 3 }, measure: (v) => ({ kind: "count", count: v.count, length_m: v.length }), times: (v) => v.copies },
};

export interface WorkedExample {
  bar: string;
  values: Record<string, number>;
  working: string;
  /** null when this rule gives no bars with the defaults in force */
  kg: number | null;
}

export const workedExample = (rule: RuleId, settings: Readonly<SteelSettings>): WorkedExample | null => {
  const x = EXAMPLES[rule];
  if (!x) return null;
  const record: BarRecord = {
    id: rule, rule, sheet: "", floor: "", element: "other", mark: "", role: "bottom", status: "read", reason: "", evidence: "",
    dia_mm: x.dia_mm(settings), measure: x.measure(x.values, settings), times: x.times?.(x.values, settings) ?? 1,
  };
  const line = computeLine(record, settings);
  return { bar: x.bar(settings), values: x.values, working: line.working, kg: line.status === "open" ? null : line.kg };
};
