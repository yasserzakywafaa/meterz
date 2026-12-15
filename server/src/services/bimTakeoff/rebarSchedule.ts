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
  unmeasured_rows: number;
  notes: string[];
}

export interface ScheduleLine {
  group: string;
  floor: string;
  kg: number;
  by_dia: Record<string, number>;
  files: string[];
}

export interface RebarSchedules {
  schedules: ScheduleFile[];
  lines: ScheduleLine[];
  by_dia: Record<string, number>;
  total_kg: number;
  /** a summary schedule against the detail schedules of the same group */
  checks: Array<{ summary: string; summary_kg: number; group: string; detail_kg: number; detail_files: string[] }>;
}

export const readSchedules = (paths: string[]): Promise<RebarSchedules> =>
  new Promise((resolve, reject) => {
    const py = spawn("python3", [SCRIPT, ...paths], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    py.stdout.on("data", (d) => (out += d.toString()));
    py.stderr.on("data", (d) => (err += d.toString()));
    py.on("error", reject);
    py.on("close", (code) => {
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
export const scheduleBoqItems = (s: RebarSchedules): BoqItem[] => {
  const groups = new Map<string, { kg: number; dia: Map<string, number>; floors: string[] }>();
  for (const l of s.lines) {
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

/** Which steel BOQ items the schedules replace: those of the element groups they cover. */
export const coveredBy = (s: RebarSchedules) => {
  const groups = new Set(s.lines.map((l) => l.group.toLowerCase()));
  return (item: BoqItem) => /^t(onnes)?$/i.test(item.unit || "") && [...groups].some((g) => item.description.toLowerCase().endsWith(g));
};
