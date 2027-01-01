/**
 * What a person says about single lines in the review, by record id: corrected values, and sections
 * that were compared with the plans. Nothing typed can hide an Open line.
 */

import { kindOf } from "./records";
import type { BarRecord, Measure, MeasureValues } from "./records";

export interface SteelEdit extends MeasureValues {
  dia_mm?: number;
  times?: number;
  /** not a bar, or counted twice: taken out of the total and listed as open */
  leave_out?: boolean;
}
export type SteelEdits = Record<string, SteelEdit>;

/** "The sections of this sheet were compared with the plans and nothing is missing." */
export interface SectionCheck {
  /** the reason it was open for, word for word: a check says nothing about any other reason */
  reason: string;
  at: string;
  /** "" for a visitor without a login */
  by: string;
}
export interface ComparedSections extends SectionCheck {
  id: string;
  sheet: string;
  /** the sections and bars that are drawn there */
  evidence: string;
}

/** Why a line a person took out of the total is open. */
export const LEFT_OUT = "left out in the review";

const LIMITS: Record<string, [number, number]> = {
  dia_mm: [5, 50], spacing_mm: [20, 1000], length_mm: [50, 100000], width_mm: [20, 200000], count: [0.1, 10000],
  length_m: [0.05, 1000], area_m2: [0.01, 100000], perimeter_m: [0.05, 50], run_m: [0.05, 10000], times: [1, 1000],
};
const NAME: Record<string, string> = {
  dia_mm: "Ø", spacing_mm: "spacing", length_mm: "L", width_mm: "width", count: "count", length_m: "length", area_m2: "area", perimeter_m: "stirrup length", run_m: "run", times: "times",
};
export const FIELDS: Record<Measure["kind"], (keyof MeasureValues)[]> = {
  area: ["area_m2", "spacing_mm"], spread: ["width_mm", "spacing_mm", "length_mm"], count: ["count", "length_m"], links: ["perimeter_m", "run_m", "spacing_mm"],
};

/** Only known fields with a sensible number are kept. */
export const cleanEdit = (raw: unknown): SteelEdit | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out: Record<string, number | boolean> = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi) out[k] = v;
  }
  if (r.leave_out === true) out.leave_out = true;
  return Object.keys(out).length ? (out as SteelEdit) : null;
};

export const applyEdits = (records: BarRecord[], edits: SteelEdits = {}): BarRecord[] => {
  const byId = new Map(Object.entries(edits));
  return records.map((r) => {
    const e = cleanEdit(byId.get(r.id));
    if (!e) return r;
    if (e.leave_out) return { ...r, edited: true, status: "open" as const, reason: LEFT_OUT };
    const kind = kindOf(r);
    const values: Record<string, number | undefined> = { ...r.known, ...(r.measure as unknown as Record<string, number>) };
    for (const f of FIELDS[kind]) if (e[f] !== undefined) values[f] = e[f];
    const complete = FIELDS[kind].every((f) => (values[f] ?? 0) > 0);
    const typed = Object.keys(NAME).filter((k) => e[k as keyof SteelEdit] !== undefined && (k === "dia_mm" || k === "times" || FIELDS[kind].includes(k as keyof MeasureValues)));
    if (!typed.length) return r;
    const known = Object.fromEntries(FIELDS[kind].filter((f) => (values[f] ?? 0) > 0).map((f) => [f, values[f]]));
    const dia_mm = e.dia_mm ?? r.dia_mm;
    return {
      ...r,
      edited: true,
      dia_mm,
      times: e.times ?? r.times,
      known,
      measure: complete ? ({ kind, ...known, ...(kind === "area" ? { directions: (r.measure as { directions?: 1 | 2 } | null)?.directions ?? 2 } : {}) } as Measure) : null,
      status: complete && dia_mm > 0 ? ("estimated" as const) : ("open" as const),
      reason: complete && dia_mm > 0 ? `entered in the review: ${typed.map((k) => `${NAME[k]} ${e[k as keyof SteelEdit]}`).join(", ")}` : r.reason,
    };
  });
};

/** Takes out the section lines someone compared, and only those: any other open line stays, whatever `checks` says. */
export const applySectionChecks = (records: BarRecord[], checks: Record<string, SectionCheck> = {}): { records: BarRecord[]; compared: ComparedSections[] } => {
  const byId = new Map(Object.entries(checks));
  const compared: ComparedSections[] = [];
  const left = records.filter((r) => {
    const c = byId.get(r.id);
    if (!c || r.check !== "sections" || r.status !== "open" || c.reason !== r.reason) return true;
    compared.push({ id: r.id, sheet: r.sheet, evidence: r.evidence, reason: r.reason, at: c.at, by: c.by });
    return false;
  });
  return { records: left, compared };
};
