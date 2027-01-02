/**
 * Rebar schedules (.xlsx / .csv bar lists exported from Revit or typed by a QS) in an upload.
 *
 * python/bim_takeoff/rebar_schedule.py reads every schedule, tells detail lists from summaries and
 * copies (a bending schedule or an "extras" sheet repeating another list), and returns the steel per
 * element group, floor and bar size. A schedule lists the bars actually detailed, so for the element
 * groups it covers it replaces the steel computed from the model or the drawings; groups it does not
 * cover keep the computed steel.
 */

import { spawn } from "child_process";
import path from "path";
import type { BoqItem } from "../../models/types/boq";

const SCRIPT = path.join(__dirname, "../../../python/bim_takeoff/rebar_schedule.py");

export const isScheduleFile = (name: string) => /\.(xlsx|xlsm|csv)$/i.test(name);

export interface ScheduleFile {
  file: string;
  title: string;
  kind: "detail" | "summary" | "copy" | "not_a_schedule" | "error";
  rows: number;
  kg: number;
  given_total_kg: number | null;
  by_dia: Record<string, number>;
  group: string;
  floor: string;
  partition?: string;
  copy_of?: string;
  /** a copy's bars that are not in the schedule it copies: they are counted */
  extra_kg?: number;
  unmeasured_rows: number;
  /** rows the sheet gives no weight for: calculated from quantity × length, and counted */
  calculated_rows?: number;
  calculated_kg?: number;
  notes: string[];
}

export interface ScheduleLine {
  group: string;
  floor: string;
  kg: number;
  by_dia: Record<string, number>;
  files: string[];
  /** rows with a bar size but no weight, or no quantity and length: their steel is missing from `kg` */
  unmeasured_rows?: number;
}

export interface RebarSchedules {
  schedules: ScheduleFile[];
  lines: ScheduleLine[];
  by_dia: Record<string, number>;
  total_kg: number;
  /** a summary schedule against the detail schedules of the same group */
  /** How the schedules and the measured steel were combined, for the QS to check (set by QtoService). */
  kept?: string[];
  /** Steel taken from the schedules into the BOQ (kg), after `kept` groups are left out. */
  used_kg?: number;
  checks: Array<{ summary: string; summary_kg: number; group: string; detail_kg: number; detail_files: string[]; /** kg per bar size the details lack (+) or have too much (−) */ gap_by_dia?: Record<string, number> }>;
  /** floors whose columns or core walls list nothing but links */
  links_only?: Array<{ group: string; floor: string; max_dia: number }>;
}

/** A summary that says clearly more than the detail schedules: bars are missing from them. */
export const summaryGaps = (s: Pick<RebarSchedules, "checks">) => s.checks.filter((c) => c.summary_kg - c.detail_kg > Math.max(50, 0.01 * c.summary_kg));

const READ_TIMEOUT_MS = 120_000;

export const readSchedules = (paths: string[]): Promise<RebarSchedules> =>
  new Promise((resolve, reject) => {
    const py = spawn("python3", [SCRIPT, ...paths], { stdio: ["ignore", "pipe", "pipe"] });
    // a schedule is read in seconds: a workbook that takes minutes is not one
    const timer = setTimeout(() => py.kill("SIGKILL"), READ_TIMEOUT_MS);
    let out = "";
    let err = "";
    py.stdout.on("data", (d) => (out += d.toString()));
    py.stderr.on("data", (d) => (err += d.toString()));
    py.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    py.on("close", (code) => {
      clearTimeout(timer);
      const a = out.indexOf("QTO_JSON_START");
      const b = out.indexOf("QTO_JSON_END");
      if (a < 0 || b < 0) {
        reject(new Error(`Schedule reader exited with code ${code}: ${err.trim().slice(-300)}`));
        return;
      }
      try {
        resolve(JSON.parse(out.slice(a + "QTO_JSON_START".length, b)) as RebarSchedules);
      } catch {
        reject(new Error("Could not parse the schedule reader output"));
      }
    });
  });

/** Steel BOQ items from the schedules: one per element group, the bar sizes and floors in the notes. */
export const scheduleBoqItems = (s: RebarSchedules, only?: Set<string>): BoqItem[] => {
  const groups = new Map<string, { kg: number; dia: Map<string, number>; floors: string[] }>();
  for (const l of s.lines) {
    if (!(l.kg > 0) || (only && !only.has(l.group.toLowerCase()))) continue;
    const g = groups.get(l.group) || { kg: 0, dia: new Map<string, number>(), floors: [] };
    g.kg += l.kg;
    for (const [d, v] of Object.entries(l.by_dia)) g.dia.set(d, (g.dia.get(d) || 0) + v);
    if (l.floor) g.floors.push(`${l.floor} ${(l.kg / 1000).toFixed(2)} t`);
    groups.set(l.group, g);
  }
  return [...groups.entries()].map(([group, g], i) => ({
    item_no: `S-${i + 1}`,
    description: `Reinforcement steel: ${group.toLowerCase()}`,
    quantity: Math.round(g.kg / 10) / 100,
    unit: "tonnes",
    notes: (
      `From the rebar schedules. ${[...g.dia.entries()].sort((a, b) => +a[0] - +b[0]).map(([d, v]) => `Ø${d}: ${(v / 1000).toFixed(2)} t`).join(", ")}` +
      (g.floors.length ? `. ${g.floors.join("; ")}` : "")
    ).slice(0, 400),
  }));
};

const STEEL_PREFIX = /^reinforcement steel:\s*/i;
/** The schedules' floor names (rebar_schedule.py FLOORS) from a drawing's or model's level name. */
const FLOORS: Array<[string, RegExp]> = [
  ["Foundation", /(لبش|RAFT|FOUND|FDN|قواعد)/i],
  ["Basement", /(بدروم|BASEMENT|\bB\d?\b)/i],
  ["Ground floor", /(ارضي|أرضي|GROUND|\bGF\b)/i],
  ["First floor", /(الاول|الأول|FIRST|\b1ST\b|\b1F\b)/i],
  ["Second floor", /(الثاني|SECOND|\b2ND\b|\b2F\b)/i],
  ["Third floor", /(الثالث|THIRD|\b3RD\b|\b3F\b)/i],
  ["Fourth floor", /(الرابع|FOURTH|\b4TH\b|\b4F\b)/i],
  ["Roof", /(سطح|ROOF)/i],
];
export const floorOf = (text: string): string => FLOORS.find(([, re]) => re.test(text || ""))?.[0] ?? "";

const isSteel = (item: BoqItem) => /^t(onnes)?$/i.test(item.unit || "");

/** The element group a steel BOQ line is for ("Reinforcement steel: columns" → "columns"). */
export const steelGroupOf = (item: BoqItem): string | null =>
  isSteel(item) && STEEL_PREFIX.test(item.description) ? item.description.replace(STEEL_PREFIX, "").trim().toLowerCase() : null;

/**
 * Which measured steel the schedules replace. Measured steel is one line per element group (all
 * floors together), so a schedule replaces a group only when it covers the whole group: one of its
 * sheets names no floor, or its floors include every floor the measured steel of the group comes from
 * (`measuredFloors`, the drawings' or model's level names), or, when those cannot be matched, it gives
 * at least the measured weight (with a note asking the QS to check the floors). A schedule for some floors of a group that has more measured steel leaves the measured
 * line, so steel of floors without a schedule is never dropped. Lines with no weight replace nothing.
 *
 * A takeoff without element groups (one "Reinforcement Steel Bars" line, e.g. when the hybrid pass
 * is off) is replaced only as a whole, when the schedules weigh at least as much as all measured steel.
 */
export const scheduleCoverage = (s: RebarSchedules, items: BoqItem[], measuredFloors?: Map<string, string[]>) => {
  const measured = new Map<string, number>();
  let ungroupedT = 0;
  let measuredT = 0;
  for (const i of items) {
    if (!isSteel(i)) continue;
    measuredT += i.quantity || 0;
    const g = steelGroupOf(i);
    if (g) measured.set(g, (measured.get(g) || 0) + (i.quantity || 0));
    else ungroupedT += i.quantity || 0;
  }
  const scheduled = new Map<string, { t: number; wholeGroup: boolean; floors: string[] }>();
  for (const l of s.lines) {
    if (!(l.kg > 0)) continue;
    const g = l.group.toLowerCase();
    const e = scheduled.get(g) || { t: 0, wholeGroup: false, floors: [] };
    e.t += l.kg / 1000;
    // a sheet with unweighed rows gives less than its group: it replaces measured steel only by weight
    if (!l.floor && !((l.unmeasured_rows || 0) > 0)) e.wholeGroup = true;
    else e.floors.push(l.floor);
    scheduled.set(g, e);
  }
  // drawings often bill core walls with the other walls: the schedules' core walls are then compared, and
  // used or left out, together with their walls, so that no bar counts twice
  const core = scheduled.get("core walls");
  const together = !!core && !!measured.get("walls") && !measured.has("core walls") && !items.some((i) => /core walls/i.test(i.description));
  if (together) {
    const walls = scheduled.get("walls");
    scheduled.set("walls", { t: core.t + (walls?.t ?? 0), wholeGroup: !!walls?.wholeGroup && core.wholeGroup, floors: [...core.floors, ...(walls?.floors ?? [])] });
    scheduled.delete("core walls");
  }
  const replaced = new Set<string>();
  const notes: string[] = [];
  if (ungroupedT > 0) {
    const schedT = [...scheduled.values()].reduce((t, e) => t + e.t, 0);
    if (schedT >= measuredT * 0.98) {
      for (const g of scheduled.keys()) replaced.add(g);
      for (const g of measured.keys()) replaced.add(g);
      if (together) replaced.add("core walls");
      return { replaced, replaceUngrouped: true, notes };
    }
    notes.push(
      `The drawings' steel is not split by element (${measuredT.toFixed(2)} t in all) and the schedules give ${schedT.toFixed(2)} t, ` +
        "so they cannot replace part of it: the measured steel is kept. Upload the schedules of every element and floor to use them.",
    );
    return { replaced, replaceUngrouped: false, notes };
  }
  for (const [g, e] of scheduled) {
    const m = measured.get(g) || 0;
    if (!m || e.wholeGroup) {
      replaced.add(g);
      continue;
    }
    // the floors the measured steel comes from: when every one of them is named and has a schedule,
    // the group is covered
    const floors = (measuredFloors?.get(g) || []).map(floorOf);
    if (floors.length && floors.every((f) => f && e.floors.includes(f))) {
      replaced.add(g);
      continue;
    }
    // otherwise the floors cannot be matched one by one: a model's levels are where members start
    // ("RAFT", "S.O.G", "TANK T.O.C"), not the storeys a schedule names. Schedules weighing at least
    // the measured steel are used, with a note asking the QS to check the floors
    const missing = [...new Set(floors.filter((f) => f && !e.floors.includes(f)))];
    if (e.t >= m * 0.98) {
      replaced.add(g);
      notes.push(
        `${g}: the schedules (${e.floors.join(", ")}) give ${e.t.toFixed(2)} t against ${m.toFixed(2)} t measured, so they are used. ` +
          (missing.length ? `The measured steel also lists ${missing.join(", ")}: check that a schedule covers it.` : "Check that they cover every floor."),
      );
    } else
      notes.push(
        `${g}: the schedules (${e.floors.join(", ")}) give ${e.t.toFixed(2)} t, the measured steel for all floors is ${m.toFixed(2)} t. ` +
          "The measured steel is kept; upload the schedules of every floor to use them.",
      );
  }
  if (together && replaced.has("walls")) replaced.add("core walls");
  return { replaced, replaceUngrouped: false, notes };
};

