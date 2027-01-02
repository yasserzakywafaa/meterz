/**
 * Steel from records: metres, kilograms and totals. Pure functions, no AI and no rounding before the
 * final sum. The result carries its own label: a total with Open lines is partial, and nothing here
 * can turn that off.
 */

import { kindOf, type BarRecord, type ConcreteVolume, type Measure, type SteelElement } from "./records";
import { DEFAULT_SETTINGS, NOT_INCLUDED, RULES, ruleOf, type ReferenceTotal, type RuleId, type SteelRule, type SteelSettings } from "./rulebook";

export interface SteelLine extends BarRecord {
  /** total bar length (m); 0 when open */
  metres: number;
  kg: number;
  kind: Measure["kind"];
  /** the formula with this line's numbers */
  working: string;
}

export interface SteelOpenItem {
  rule: RuleId;
  element: SteelElement;
  what: string;
  reason: string;
  count: number;
  ids: string[];
  /** closed by a check, not by filling in values */
  check?: BarRecord["check"];
}

/** Bars of one element whose weight rests on one rule that fills a gap. */
export interface SteelAssumedItem {
  rule: RuleId;
  element: SteelElement;
  kg: number;
  count: number;
  ids: string[];
}

export interface SteelClaim {
  /** may this result be called accurate? */
  accurate: boolean;
  text: string;
  unconfirmedRules: RuleId[];
}

/** Where the weight comes from (printed, or measured and defaults) by which rules (confirmed, or awaiting it). */
export interface SteelBasis {
  printed: number;
  measured: number;
  printed_unconfirmed: number;
  measured_unconfirmed: number;
}

export interface SteelResult {
  lines: SteelLine[];
  total_kg: number;
  /** worked out by rules that fill a gap and are awaiting confirmation: beside the total, never in it */
  assumed_kg: number;
  assumed: SteelAssumedItem[];
  /** part of the total that uses a default or a measured length */
  estimated_kg: number;
  /** part of the total that uses a rule that is awaiting confirmation */
  unconfirmed_kg: number;
  /** the whole total in four parts that do not overlap, unlike the two figures above */
  basis_kg: SteelBasis;
  by_dia: Record<string, number>;
  by_element: Partial<Record<SteelElement, number>>;
  by_floor: Record<string, number>;
  kg_per_m3: Partial<Record<SteelElement, number>>;
  /** true while anything is open or assumed */
  partial: boolean;
  open: SteelOpenItem[];
  notIncluded: string[];
  /** the total as it must be shown, with its label */
  label: string;
  claim: SteelClaim;
}

/** kg per metre of bar: d² / 162.2, to three figures when nominal (Ø12 0.888, Ø16 1.58, Ø18 2.00). */
export const kgPerMetre = (dia_mm: number, weights: SteelSettings["weights"] = "nominal"): number => {
  if (!(dia_mm > 0)) throw new Error(`Bar diameter must be above 0, got ${dia_mm}`);
  const w = (dia_mm * dia_mm) / 162.2;
  return weights === "nominal" ? Number(w.toPrecision(3)) : w;
};

/** Size of one closed stirrup (m). */
export const linkPerimeter = (width_mm: number, depth_mm: number, s: SteelSettings): number =>
  s.linkSize === "gross"
    ? (2 * (width_mm + depth_mm)) / 1000
    : (2 * (width_mm + depth_mm - 4 * s.cover_mm) + s.linkHooks_mm) / 1000;

const positive = (m: Measure): boolean => {
  const values = Object.entries(m).filter(([k]) => k !== "kind").map(([, v]) => v as number);
  return values.every((v) => Number.isFinite(v) && v > 0);
};

const f = (v: number, digits = 3) => String(Number(v.toFixed(digits)));

/** Total bar length of one record, and how it was worked out. */
export const metresOf = (m: Measure, s: SteelSettings): { metres: number; working: string } => {
  switch (m.kind) {
    case "area":
      return {
        metres: m.area_m2 * m.directions * (1000 / m.spacing_mm),
        working: `${f(m.area_m2)} m² × ${m.directions} × ${f(1000 / m.spacing_mm)} bars/m`,
      };
    case "spread": {
      const exact = m.width_mm / m.spacing_mm;
      // the small allowance keeps 2400 / 200 at 12 when the division is not exact in binary
      const bars = s.barCount === "exact" ? exact : Math.ceil(exact - 1e-9) + 1;
      const how = s.barCount === "exact" ? `${m.width_mm} / ${m.spacing_mm}` : `(⌈${m.width_mm} / ${m.spacing_mm}⌉ + 1)`;
      return { metres: (bars * m.length_mm) / 1000, working: `${how} × ${f(m.length_mm / 1000)} m` };
    }
    case "count":
      return { metres: m.count * m.length_m, working: `${f(m.count)} × ${f(m.length_m)} m` };
    case "links": {
      const perMetre = s.linkCount === "exact" ? 1000 / m.spacing_mm : Math.floor(1000 / m.spacing_mm + 1e-9);
      return {
        metres: m.perimeter_m * m.run_m * perMetre,
        working: `${f(m.perimeter_m)} m × ${f(m.run_m)} m × ${f(perMetre)} per m`,
      };
    }
  }
};

export const computeLine = (r: BarRecord, settings: SteelSettings = DEFAULT_SETTINGS): SteelLine => {
  const open = (reason: string): SteelLine => ({ ...r, kind: kindOf(r), status: "open", reason, metres: 0, kg: 0, working: "" });
  if (r.status === "open") return open(r.reason || "not resolved");
  if (!r.measure) return open("no dimensions were read");
  if (!(r.dia_mm > 0)) return open("no bar diameter was read");
  if (!positive(r.measure) || !(r.times > 0)) return open("a dimension is missing or zero");
  const { metres, working } = metresOf(r.measure, settings);
  const perMetre = kgPerMetre(r.dia_mm, settings.weights);
  const extra = 1 + settings.lapsAndWastePercent / 100 + (settings.uplift?.[r.element] ?? 0);
  const total = metres * r.times * extra;
  return {
    ...r,
    kind: r.measure.kind,
    metres: total,
    kg: total * perMetre,
    working:
      `${working}${r.times !== 1 ? ` × ${r.times}` : ""}` +
      `${extra !== 1 ? ` × ${f(extra)}` : ""} × ${f(perMetre, 4)} kg/m`,
  };
};

/** Is this line in the total? */
export const isCounted = (l: Pick<SteelLine, "status">): boolean => l.status !== "open" && l.status !== "assumed";

const sumBy = (lines: SteelLine[], key: (l: SteelLine) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const l of lines) if (isCounted(l)) out[key(l)] = (out[key(l)] ?? 0) + l.kg;
  return out;
};

/** Open lines that are open for the same reason are one item with a count. */
const groupOpen = (lines: SteelLine[]): SteelOpenItem[] => {
  const groups = new Map<string, SteelOpenItem>();
  for (const l of lines) {
    if (l.status !== "open") continue;
    const what = l.role.replace("_", " ");
    const key = [l.rule, l.element, what, l.reason].join("|");
    const g = groups.get(key) ?? { rule: l.rule, element: l.element, what, reason: l.reason, count: 0, ids: [], ...(l.check ? { check: l.check } : {}) };
    g.count += l.times > 0 ? l.times : 1;
    g.ids.push(l.id);
    groups.set(key, g);
  }
  return [...groups.values()];
};

/** The rule that makes a line an assumed one. */
export const gapRuleOf = (l: Pick<SteelLine, "rule" | "rests">, rules?: readonly SteelRule[]): RuleId | undefined =>
  [l.rule, l.rests].find((id) => id && ruleOf(id, rules).fillsGap && !ruleOf(id, rules).confirmed);

const groupAssumed = (lines: SteelLine[], rules?: readonly SteelRule[]): SteelAssumedItem[] => {
  const groups = new Map<string, SteelAssumedItem>();
  for (const l of lines) {
    if (l.status !== "assumed") continue;
    const rule = gapRuleOf(l, rules) ?? l.rule;
    const key = `${rule}|${l.element}`;
    const g = groups.get(key) ?? { rule, element: l.element, kg: 0, count: 0, ids: [] };
    g.kg += l.kg;
    g.count += l.times > 0 ? l.times : 1;
    g.ids.push(l.id);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.kg - a.kg);
};

/** Every rule a line rests on: its own, the sum (with the weight table and the percentage), the net area of a mesh, the copies. */
export const rulesOfLine = (l: Pick<SteelLine, "rule" | "times" | "rests">): RuleId[] => [l.rule, ...(l.rests ? [l.rests] : []), ...(l.rule === "MESH" ? ["AREA" as const] : []), ...(l.times !== 1 ? ["COPIES" as const] : []), "TOTAL"];

export const isUnconfirmed = (l: Pick<SteelLine, "rule" | "times" | "rests">, rules?: readonly SteelRule[]): boolean => rulesOfLine(l).some((id) => !ruleOf(id, rules).confirmed);

/** The wording a result may use about itself. */
export const claimOf = (lines: SteelLine[], partial: boolean, reference?: ReferenceTotal | null, rules: readonly SteelRule[] = RULES): SteelClaim => {
  const used = [...new Set(lines.filter(isCounted).flatMap(rulesOfLine))];
  const unconfirmedRules = used.filter((id) => !ruleOf(id, rules).confirmed);
  const accurate = !partial && !unconfirmedRules.length && !!reference && reference.total_kg > 0;
  return {
    accurate,
    unconfirmedRules,
    text: accurate
      ? "Checked against a reference total."
      : unconfirmedRules.length
        ? "Follows the Meterz method. Some of its rules are awaiting confirmation."
        : "Follows the Meterz method with confirmed rules. Not checked against a reference total.",
  };
};

export const formatKg = (kg: number): string => `${kg.toLocaleString("en-US", { maximumFractionDigits: 2 })} kg`;

export const computeSteel = (
  records: BarRecord[],
  opts: { settings?: Partial<SteelSettings>; rules?: readonly SteelRule[]; volumes?: ConcreteVolume[]; reference?: ReferenceTotal | null } = {},
): SteelResult => {
  const seen = new Set<string>();
  for (const r of records) {
    if (seen.has(r.id)) throw new Error(`Two steel records have the same id: ${r.id}`);
    seen.add(r.id);
  }
  const settings: SteelSettings = { ...DEFAULT_SETTINGS, ...(opts.settings ?? {}) };
  // a gap filled by a rule nobody confirmed yet is not counted, unless a person entered the values
  const assumed = (r: BarRecord) => !r.edited && !!gapRuleOf(r, opts.rules);
  const lines = records.map((r) => {
    const l = computeLine(r, settings);
    return l.status !== "open" && assumed(r) ? { ...l, status: "assumed" as const } : l;
  });
  const counted = lines.filter(isCounted);
  const sum = (ls: SteelLine[]) => ls.reduce((a, l) => a + l.kg, 0);
  const total_kg = sum(counted);
  const open = groupOpen(lines);
  const gaps = groupAssumed(lines, opts.rules);
  const partial = open.length > 0 || gaps.length > 0;
  const missing = [
    open.length ? `${open.length} kind${open.length === 1 ? "" : "s"} of bars still open` : "",
    gaps.length ? `${formatKg(sum(lines.filter((l) => l.status === "assumed")))} more assumed` : "",
  ].filter(Boolean).join(", ");
  const basis = (estimated: boolean, unconfirmed: boolean) => sum(counted.filter((l) => (l.status === "estimated") === estimated && isUnconfirmed(l, opts.rules) === unconfirmed));
  const by_element = sumBy(lines, (l) => l.element) as SteelResult["by_element"];

  const kg_per_m3: SteelResult["kg_per_m3"] = {};
  for (const el of Object.keys(by_element) as SteelElement[]) {
    const m3 = (opts.volumes ?? []).filter((v) => v.element === el).reduce((a, v) => a + v.m3, 0);
    if (m3 > 0) kg_per_m3[el] = (by_element[el] ?? 0) / m3;
  }

  return {
    lines,
    total_kg,
    assumed_kg: gaps.reduce((a, g) => a + g.kg, 0),
    assumed: gaps,
    estimated_kg: sum(counted.filter((l) => l.status === "estimated")),
    unconfirmed_kg: sum(counted.filter((l) => isUnconfirmed(l, opts.rules))),
    basis_kg: {
      printed: basis(false, false),
      measured: basis(true, false),
      printed_unconfirmed: basis(false, true),
      measured_unconfirmed: basis(true, true),
    },
    by_dia: sumBy(lines, (l) => String(l.dia_mm)),
    by_element,
    by_floor: sumBy(lines, (l) => l.floor || "-"),
    kg_per_m3,
    partial,
    open,
    notIncluded: settings.lapsAndWastePercent > 0 || (counted.length > 0 && counted.every((l) => settings.uplift?.[l.element])) ? NOT_INCLUDED.filter((x) => x !== "laps" && x !== "waste") : [...NOT_INCLUDED],
    label: `${formatKg(total_kg)}${partial ? ` (partial: ${missing})` : ""}`,
    claim: claimOf(lines, partial, opts.reference, opts.rules),
  };
};
