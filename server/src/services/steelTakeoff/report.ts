/** The result as text and as a workbook. Both start with the label and the claim. */

import ExcelJS from "exceljs";
import { formatKg, kgPerMetre } from "./calculator";
import { STANDARD_RULEBOOK, ruleOf, type Rulebook } from "./rulebook";
import type { SteelTakeoff } from "./index";

const ELEMENT: Record<string, string> = { slab: "Slabs", beam: "Beams", tie_beam: "Tie beams", column: "Columns", footing: "Footings", stair: "Stairs", other: "Other" };
const pad = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s.padEnd(n));
const num = (v: number, n = 11) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).padStart(n);

/** Lines of one rule, floor and element, added up. */
export const groupLines = (t: SteelTakeoff) => {
  const g = new Map<string, { floor: string; element: string; title: string; lines: number; read: number; estimated: number; open: number; kg: number }>();
  for (const l of t.lines) {
    const title = l.rule === "TIE-BEAM" ? `${ruleOf(l.rule).title}, ${l.role}` : l.rule === "FOOTING" ? `${ruleOf(l.rule).title}, ${l.role}` : ruleOf(l.rule).title;
    const key = [l.floor, l.element, title].join("|");
    const x = g.get(key) ?? { floor: l.floor, element: l.element, title, lines: 0, read: 0, estimated: 0, open: 0, kg: 0 };
    x.lines += 1;
    x[l.status] += 1;
    x.kg += l.kg;
    g.set(key, x);
  }
  return [...g.values()];
};

export const renderText = (t: SteelTakeoff): string => {
  const out: string[] = [];
  out.push(`STEEL TOTAL: ${t.label}`, t.claim.text, "");
  out.push(`${pad("Floor", 28)}${pad("Element", 11)}${pad("Item", 38)}${"Read".padStart(5)}${"Est.".padStart(6)}${"Open".padStart(6)}${"kg".padStart(12)}`);
  for (const g of groupLines(t))
    out.push(`${pad(g.floor, 28)}${pad(ELEMENT[g.element] ?? g.element, 11)}${pad(g.title, 38)}${String(g.read).padStart(5)}${String(g.estimated).padStart(6)}${String(g.open).padStart(6)}${num(g.kg, 12)}`);
  out.push("", "By floor:", ...Object.entries(t.by_floor).map(([k, v]) => `  ${pad(k, 32)}${num(v)} kg`));
  out.push("By element:", ...Object.entries(t.by_element).map(([k, v]) => `  ${pad(ELEMENT[k] ?? k, 32)}${num(v as number)} kg`));
  out.push("By diameter:", ...Object.entries(t.by_dia).map(([k, v]) => `  ${pad(`Ø${k}`, 32)}${num(v)} kg`));
  const m3 = Object.entries(t.kg_per_m3);
  if (m3.length) out.push("kg per m³ of concrete (without the open bars):", ...m3.map(([k, v]) => `  ${pad(ELEMENT[k] ?? k, 32)}${num(v as number)}`));
  out.push("", `Uses a measured length, a measured area or a default: ${formatKg(t.estimated_kg)}`);
  if (t.claim.unconfirmedRules.length) out.push(`Uses rules the engineer has not confirmed: ${formatKg(t.unconfirmed_kg)} (${t.claim.unconfirmedRules.map((r) => ruleOf(r).title.toLowerCase()).join(", ")})`);
  if (t.open.length) out.push("", "OPEN, not in the total:", ...t.open.map((o) => `  ${String(o.count).padStart(4)} × ${ELEMENT[o.element] ?? o.element}, ${o.what}: ${o.reason}`));
  out.push("", `Not included: ${t.notIncluded.join(", ")}.`);
  if (t.unread.length) out.push("", "Not read:", ...t.unread.map((u) => `  ${u.where}: ${u.what}: ${u.reason}`));
  if (t.remarks.length) out.push("", "Remarks:", ...t.remarks.map((r) => `  ${r}`));
  return out.join("\n");
};

/** Workbook with live formulas: change a length in "Lines" and the totals follow. */
export const buildWorkbook = (t: SteelTakeoff, rulebook: Rulebook = STANDARD_RULEBOOK): ExcelJS.Workbook => {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet("Summary");
  const lines = wb.addWorksheet("Lines", { views: [{ state: "frozen", ySplit: 1 }] });
  const open = wb.addWorksheet("Open");

  lines.columns = [
    { header: "ID", key: "id", width: 22 }, { header: "Floor", key: "floor", width: 26 }, { header: "Element", key: "element", width: 11 },
    { header: "Mark", key: "mark", width: 8 }, { header: "Rule", key: "rule", width: 14 }, { header: "On the drawing", key: "evidence", width: 48 },
    { header: "Ø mm", key: "dia", width: 7 }, { header: "Total bar length m", key: "metres", width: 18 }, { header: "kg/m", key: "kgm", width: 8 },
    { header: "kg", key: "kg", width: 11 }, { header: "Status", key: "status", width: 11 }, { header: "How", key: "working", width: 52 }, { header: "Why", key: "reason", width: 60 },
  ];
  for (const l of t.lines) {
    if (l.status === "open") continue;
    const row = lines.addRow({ id: l.id, floor: l.floor, element: ELEMENT[l.element], mark: l.mark, rule: l.rule, evidence: l.evidence, dia: l.dia_mm, metres: l.metres, kgm: kgPerMetre(l.dia_mm, rulebook.settings.weights), status: l.status, working: l.working, reason: l.reason });
    row.getCell("kg").value = { formula: `H${row.number}*I${row.number}`, result: l.kg };
  }
  const last = Math.max(2, lines.rowCount);
  for (const [k, fmt] of [["metres", "#,##0.00"], ["kg", "#,##0.00"]] as const) lines.getColumn(k).numFmt = fmt;

  open.columns = [{ header: "Number", key: "count", width: 9 }, { header: "Element", key: "element", width: 11 }, { header: "Bars", key: "what", width: 16 }, { header: "Why it is not in the total", key: "reason", width: 80 }, { header: "IDs", key: "ids", width: 80 }];
  for (const o of t.open) open.addRow({ count: o.count, element: ELEMENT[o.element], what: o.what, reason: o.reason, ids: o.ids.join(", ") });

  sum.columns = [{ width: 46 }, { width: 18 }, { width: 70 }];
  sum.addRow([t.partial ? "Steel total (partial)" : "Steel total", { formula: `SUM(Lines!J2:J${last})`, result: t.total_kg }, t.partial ? `Partial: ${t.open.length} kinds of bars are still open, see the sheet "Open".` : ""]);
  sum.addRow([t.claim.text]);
  sum.addRow([]);
  const block = (title: string, col: string, entries: [string | number, string, number][]) => {
    sum.addRow([title, "kg"]).font = { bold: true };
    for (const [match, label, kg] of entries) {
      const r = sum.addRow([label]);
      const q = typeof match === "number" ? String(match) : `"${match}"`;
      r.getCell(2).value = { formula: `SUMIF(Lines!${col}2:${col}${last},${q},Lines!J2:J${last})`, result: kg };
    }
    sum.addRow([]);
  };
  block("By floor", "B", Object.entries(t.by_floor).map(([k, v]) => [k, k, v]));
  block("By element", "C", Object.entries(t.by_element).map(([k, v]) => [ELEMENT[k], ELEMENT[k], v as number]));
  block("By diameter", "G", Object.entries(t.by_dia).map(([k, v]) => [Number(k), `Ø${k}`, v]));
  sum.addRow([`Not included: ${t.notIncluded.join(", ")}.`]);
  for (const r of t.claim.unconfirmedRules) sum.addRow([`Not confirmed by the engineer: ${ruleOf(r, rulebook.rules).title}`]);
  for (const x of rulebook.edited) sum.addRow([`Changed in the steel rules: ${x}`]);
  for (const r of t.remarks) sum.addRow([r]);
  for (const u of t.unread) sum.addRow([`Not read: ${u.where}: ${u.what}: ${u.reason}`]);
  sum.getColumn(2).numFmt = "#,##0.00";
  sum.getRow(1).font = { bold: true, size: 13 };
  for (const ws of [lines, open]) ws.getRow(1).font = { bold: true };
  return wb;
};
