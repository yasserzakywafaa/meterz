/** The result as text and as a workbook. Both start with the label and the claim. */

import ExcelJS from "exceljs";
import { formatKg, isCounted, kgPerMetre } from "./calculator";
import { STANDARD_RULEBOOK, ruleOf, type Rulebook } from "./rulebook";
import type { Correction } from "../pdfTakeoff/corrections";
import type { SteelDecision, SteelTakeoff } from "./index";

const ELEMENT: Record<string, string> = { slab: "Slabs", beam: "Beams", tie_beam: "Tie beams", column: "Columns", wall: "Walls", footing: "Footings", stair: "Stairs", other: "Other" };
const CORRECTION: Record<Correction["kind"], string> = {
  steel: "value corrected", left_out: "taken out of the total", undone: "correction taken back", sections: "sections compared, nothing missing", sections_undone: "sections open again",
  height: "height entered", size: "size entered", scale: "scale entered", placed: "element placed by the AI: kept or not",
};
const pad = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s.padEnd(n));
const num = (v: number, n = 11) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).padStart(n);

/** A decision in one line. The weight of something open is only an indication, and says so. */
const decisionText = (d: SteelDecision, rulebook: Rulebook): { text: string; weight: string } => {
  const weight = d.kg === null ? "weight not known yet" : d.basis === "counted" ? `${formatKg(d.kg)} in the total` : d.basis === "assumed" ? `${formatKg(d.kg)} assumed, not in the total` : d.basis === "own" ? `${formatKg(d.kg)}, not in the total` : `about ${formatKg(d.kg)}, not in the total (indication from similar bars)`;
  if (d.kind === "rule") return { text: `Rule still being verified: ${ruleOf(d.rule, rulebook.rules).title}`, weight };
  const { count, element, what, reason } = d.item!;
  return { text: d.kind === "sections" ? `Sections: ${reason.replace(/; compare them with the plans$/, "")}` : `${count} × ${ELEMENT[element] ?? element}, ${what}: ${reason}`, weight };
};
/** What the result says once sections were compared. */
const comparedText = (c: SteelTakeoff["compared"][number]) => `Sections of ${c.sheet} compared with the plans, nothing missing: ${c.by || "demo visitor"}, ${c.at.slice(0, 16).replace("T", " ")} UTC`;

/** Lines of one rule, floor and element, added up. */
export const groupLines = (t: SteelTakeoff) => {
  const g = new Map<string, { floor: string; element: string; title: string; lines: number; read: number; estimated: number; assumed: number; open: number; kg: number }>();
  for (const l of t.lines) {
    const title = l.rule === "TIE-BEAM" ? `${ruleOf(l.rule).title}, ${l.role}` : l.rule === "FOOTING" ? `${ruleOf(l.rule).title}, ${l.role}` : ruleOf(l.rule).title;
    const key = [l.floor, l.element, title].join("|");
    const x = g.get(key) ?? { floor: l.floor, element: l.element, title, lines: 0, read: 0, estimated: 0, assumed: 0, open: 0, kg: 0 };
    x.lines += 1;
    x[l.status] += 1;
    if (isCounted(l)) x.kg += l.kg;
    g.set(key, x);
  }
  return [...g.values()];
};

/** The total in parts that add up to it, the empty ones left out. */
const basisRows = ({ basis_kg: b }: SteelTakeoff): [string, number][] =>
  ([
    ["Printed on the drawings, by confirmed rules", b.printed],
    ["Uses a measured length or area, or a default; by confirmed rules", b.measured],
    ["Printed on the drawings, by rules still being verified", b.printed_unconfirmed],
    ["Uses a measured length or area, or a default; rules still being verified", b.measured_unconfirmed],
  ] as [string, number][]).filter(([, kg]) => kg > 0);

export const renderText = (t: SteelTakeoff, rulebook: Rulebook = STANDARD_RULEBOOK): string => {
  const part = t.partial ? " (partial)" : "";
  const out: string[] = [];
  out.push(`STEEL TOTAL: ${t.label}`, t.claim.text, "");
  if (t.decisions.length) out.push("NOT CERTAIN YET, the largest first:", ...t.decisions.map((d, i) => { const x = decisionText(d, rulebook); return `  ${String(i + 1).padStart(2)}. ${x.text} [${x.weight}]`; }), "");
  // an assumed line is not in the total, so its weight is not in this table of the total either
  out.push(`${pad("Floor", 28)}${pad("Element", 11)}${pad("Item", 38)}${"Read".padStart(5)}${"Est.".padStart(6)}${"Ass.".padStart(6)}${"Open".padStart(6)}${"kg".padStart(12)}`);
  for (const g of groupLines(t))
    out.push(`${pad(g.floor, 28)}${pad(ELEMENT[g.element] ?? g.element, 11)}${pad(g.title, 38)}${String(g.read).padStart(5)}${String(g.estimated).padStart(6)}${String(g.assumed).padStart(6)}${String(g.open).padStart(6)}${num(g.kg, 12)}`);
  out.push("", `By floor${part}:`, ...Object.entries(t.by_floor).map(([k, v]) => `  ${pad(k, 32)}${num(v)} kg`));
  out.push(`By element${part}:`, ...Object.entries(t.by_element).map(([k, v]) => `  ${pad(ELEMENT[k] ?? k, 32)}${num(v as number)} kg`));
  out.push(`By diameter${part}:`, ...Object.entries(t.by_dia).map(([k, v]) => `  ${pad(`Ø${k}`, 32)}${num(v)} kg`));
  const m3 = Object.entries(t.kg_per_m3);
  if (m3.length) out.push("kg per m³ of concrete (without the open bars):", ...m3.map(([k, v]) => `  ${pad(ELEMENT[k] ?? k, 32)}${num(v as number)}`));
  const basis = basisRows(t);
  if (basis.length) out.push("", "What the total rests on (each kg is in one row only):", ...basis.map(([k, v]) => `  ${pad(k, 74)}${num(v)} kg`));
  if (t.claim.unconfirmedRules.length) out.push(`Awaiting confirmation: ${t.claim.unconfirmedRules.map((r) => ruleOf(r).title.toLowerCase()).join(", ")}.`);
  if (t.assumed.length) out.push("", `ASSUMED, by rules still being verified and not in the total: ${num(t.assumed_kg).trim()} kg`, ...t.assumed.map((a) => `  ${String(a.count).padStart(4)} × ${ELEMENT[a.element] ?? a.element}, ${ruleOf(a.rule, rulebook.rules).title}: ${num(a.kg).trim()} kg`));
  if (t.allowance.kg) out.push("", `Allowance for the open bars, rough and not in the total: ${Math.round(t.allowance.kg).toLocaleString("en-US")} kg.`);
  if (t.open.length) out.push("", "OPEN, not in the total:", ...t.open.map((o) => `  ${String(o.count).padStart(4)} × ${ELEMENT[o.element] ?? o.element}, ${o.what}: ${o.reason}`));
  if (t.compared.length) out.push("", ...t.compared.map(comparedText));
  out.push("", `Not included: ${t.notIncluded.join(", ")}.`);
  if (t.unread.length) out.push("", "Not read:", ...t.unread.map((u) => `  ${u.where}: ${u.what}: ${u.reason}`));
  if (t.remarks.length) out.push("", "Remarks:", ...t.remarks.map((r) => `  ${r}`));
  return out.join("\n");
};

/** Workbook with live formulas: change a length in "Lines" and the totals follow. */
export const buildWorkbook = (t: SteelTakeoff, rulebook: Rulebook = STANDARD_RULEBOOK, corrections: Correction[] = []): ExcelJS.Workbook => {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet("Summary");
  const lines = wb.addWorksheet("Lines", { views: [{ state: "frozen", ySplit: 1 }] });
  const assumed = wb.addWorksheet("Assumed", { views: [{ state: "frozen", ySplit: 1 }] });
  const open = wb.addWorksheet("Open");

  const columns = () => [
    { header: "ID", key: "id", width: 22 }, { header: "Floor", key: "floor", width: 26 }, { header: "Element", key: "element", width: 11 },
    { header: "Mark", key: "mark", width: 8 }, { header: "Rule", key: "rule", width: 14 }, { header: "On the drawing", key: "evidence", width: 48 },
    { header: "Ø mm", key: "dia", width: 7 }, { header: "Total bar length m", key: "metres", width: 18 }, { header: "kg/m", key: "kgm", width: 8 },
    { header: "kg", key: "kg", width: 11 }, { header: "Status", key: "status", width: 11 }, { header: "How", key: "working", width: 52 }, { header: "Why", key: "reason", width: 60 },
  ];
  lines.columns = columns();
  assumed.columns = columns();
  for (const l of t.lines) {
    if (l.status === "open") continue;
    const row = (isCounted(l) ? lines : assumed).addRow({ id: l.id, floor: l.floor, element: ELEMENT[l.element], mark: l.mark, rule: l.rule, evidence: l.evidence, dia: l.dia_mm, metres: l.metres, kgm: kgPerMetre(l.dia_mm, rulebook.settings.weights), status: l.status, working: l.working, reason: l.reason });
    row.getCell("kg").value = { formula: `H${row.number}*I${row.number}`, result: l.kg };
  }
  const last = Math.max(2, lines.rowCount);
  for (const ws of [lines, assumed]) for (const [k, fmt] of [["metres", "#,##0.00"], ["kg", "#,##0.00"]] as const) ws.getColumn(k).numFmt = fmt;
  const lastAssumed = assumed.rowCount;

  open.columns = [{ header: "Number", key: "count", width: 9 }, { header: "Element", key: "element", width: 11 }, { header: "Bars", key: "what", width: 16 }, { header: "Why it is not in the total", key: "reason", width: 80 }, { header: "Rough kg, not in the total", key: "kg", width: 26 }, { header: "IDs", key: "ids", width: 80 }];
  const rough = new Map(t.allowance.items.map((i) => [i.ids.join(), i.kg]));
  for (const o of t.open) open.addRow({ count: o.count, element: ELEMENT[o.element], what: o.what, reason: o.reason, kg: rough.get(o.ids.join()) ?? "no weight yet", ids: o.ids.join(", ") });
  open.getColumn("kg").numFmt = "#,##0";

  sum.columns = [{ width: 46 }, { width: 18 }, { width: 70 }];
  sum.addRow([t.partial ? "Steel total (partial)" : "Steel total", { formula: `SUM(Lines!J2:J${last})`, result: t.total_kg }, t.partial ? `Partial: ${[t.open.length ? `${t.open.length} kind${t.open.length === 1 ? "" : "s"} of bars still open, see the sheet "Open"` : "", t.assumed.length ? "more is assumed, see below" : ""].filter(Boolean).join("; ")}.` : ""]);
  if (t.assumed.length) sum.addRow(["Assumed, not in the total above", { formula: `SUM(Assumed!J2:J${lastAssumed})`, result: t.assumed_kg }, 'By Meterz rules still being verified, see the sheet "Assumed".']);
  else wb.removeWorksheet(assumed.id);
  if (t.allowance.kg) sum.addRow(["Allowance, not in the total above", Math.round(t.allowance.kg), 'Rough weight of the bars in the sheet "Open". Not counted from the drawings.']);
  sum.addRow([t.claim.text]);
  sum.addRow([]);
  if (t.decisions.length) {
    sum.addRow(["Not certain yet, the largest first", "kg", "How sure the weight is"]).font = { bold: true };
    for (const d of t.decisions) {
      const r = sum.addRow([decisionText(d, rulebook).text, d.kg ?? "", decisionText(d, rulebook).weight]);
      r.getCell(1).alignment = { wrapText: true, vertical: "top" };
    }
    sum.addRow([]);
  }
  for (const c of t.compared) sum.addRow([comparedText(c)]);
  if (t.compared.length) sum.addRow([]);
  const part = t.partial ? " (partial)" : "";
  const block = (title: string, col: string, entries: [string | number, string, number][]) => {
    sum.addRow([title, "kg"]).font = { bold: true };
    for (const [match, label, kg] of entries) {
      const r = sum.addRow([label]);
      const q = typeof match === "number" ? String(match) : `"${match}"`;
      r.getCell(2).value = { formula: `SUMIF(Lines!${col}2:${col}${last},${q},Lines!J2:J${last})`, result: kg };
    }
    sum.addRow([]);
  };
  block(`By floor${part}`, "B", Object.entries(t.by_floor).map(([k, v]) => [k, k, v]));
  block(`By element${part}`, "C", Object.entries(t.by_element).map(([k, v]) => [ELEMENT[k], ELEMENT[k], v as number]));
  block(`By diameter${part}`, "G", Object.entries(t.by_dia).map(([k, v]) => [Number(k), `Ø${k}`, v]));
  sum.addRow([`Not included: ${t.notIncluded.join(", ")}.`]);
  for (const r of t.claim.unconfirmedRules) sum.addRow([`Awaiting confirmation: ${ruleOf(r, rulebook.rules).title}`]);
  for (const x of rulebook.edited) sum.addRow([`Changed in the steel rules: ${x}`]);
  for (const r of t.remarks) sum.addRow([r]);
  for (const u of t.unread) sum.addRow([`Not read: ${u.where}: ${u.what}: ${u.reason}`]);
  sum.getColumn(2).numFmt = "#,##0.00";
  sum.getRow(1).font = { bold: true, size: 13 };

  // the record of the review: it explains the numbers above and changes no rule
  const sheets = [lines, ...(t.assumed.length ? [assumed] : []), open];
  if (corrections.length) {
    const ws = wb.addWorksheet("Corrections", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "When (UTC)", key: "at", width: 18 }, { header: "Who", key: "by", width: 22 }, { header: "What", key: "what", width: 34 }, { header: "Sheet", key: "sheet", width: 22 },
      { header: "Floor", key: "floor", width: 22 }, { header: "Element", key: "element", width: 11 }, { header: "Mark", key: "mark", width: 9 }, { header: "On the drawing", key: "note", width: 48 },
      { header: "Value", key: "field", width: 14 }, { header: "From", key: "from", width: 12 }, { header: "To", key: "to", width: 12 }, { header: "kg before", key: "kgFrom", width: 12 }, { header: "kg after", key: "kgTo", width: 12 }, { header: "Was open because", key: "reason", width: 60 }, { header: "ID", key: "id", width: 24 },
    ];
    for (const c of corrections)
      for (const [i, x] of (c.changes.length ? c.changes : [{ field: "", from: "", to: "" }]).entries())
        ws.addRow({
          at: c.at.slice(0, 16).replace("T", " "), by: c.by || "demo visitor", what: CORRECTION[c.kind], sheet: c.about.sheet, floor: c.about.floor, element: ELEMENT[c.about.element] ?? c.about.element, mark: c.about.mark, note: c.about.note,
          field: x.field, from: x.from ?? "", to: x.to ?? "", ...(i === 0 && c.kg ? { kgFrom: c.kg.from, kgTo: c.kg.to } : {}), reason: c.reason ?? "", id: c.line ?? c.place?.polygonId ?? c.place?.viewId ?? "",
        });
    for (const k of ["kgFrom", "kgTo"]) ws.getColumn(k).numFmt = "#,##0.00";
    sheets.push(ws);
  }
  for (const ws of sheets) ws.getRow(1).font = { bold: true };
  return wb;
};
