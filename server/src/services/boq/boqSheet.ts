/** The bill of quantities as an Excel sheet: in sections, ready to price (amounts are formulas) and to print. */

import type ExcelJS from "exceljs";
import type { BoqItem } from "../../models/types/boq";
import { amountOf, type BoqPaper, figuresOf, notCounted, sectionsOf } from "./boqDocument";
import { MATERIAL_TEXT, priceText, pricesIntro, rateText } from "./marketRates";

const INK = "FF15212B";
const MUTED = "FF5B6874";
const BLUE = "FF1B4B9B";
const PAPER = "FFF1F4F7";
const LINE = "FFC9D1D9";
const COLUMNS = [7, 60, 10, 14, 13, 18, 34, 62];
const LAST = COLUMNS.length;

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const MONEY = "#,##0.00;-#,##0.00;;@";

export const addBoqSheet = (wb: ExcelJS.Workbook, paper: BoqPaper): ExcelJS.Worksheet => {
  const ws = wb.addWorksheet("BOQ", { properties: { tabColor: { argb: BLUE } } });
  COLUMNS.forEach((width, i) => (ws.getColumn(i + 1).width = width));
  const line = (row: ExcelJS.Row, argb = LINE) => {
    for (let c = 1; c <= LAST; c++) row.getCell(c).border = { bottom: { style: "thin", color: { argb } } };
  };
  const wrap = (row: ExcelJS.Row) => {
    for (let c = 1; c <= LAST; c++) row.getCell(c).alignment = { vertical: "top", wrapText: c === 2 || c >= 7, horizontal: c >= 4 && c <= 6 ? "right" : "left", ...(c >= 7 ? { indent: 1 } : {}) };
  };

  const title = ws.addRow(["Bill of quantities"]);
  title.font = { size: 18, bold: true, color: { argb: INK } };
  title.height = 28;
  const about: [string, string | undefined][] = [
    ["Project", paper.project],
    ["Tender reference", paper.reference],
    ["Measured from", paper.files?.join(", ")],
    ["Date", (paper.date ?? new Date()).toISOString().slice(0, 10)],
  ];
  for (const [label, value] of about) if (value) ws.addRow([`${label}: ${value}`]).font = { color: { argb: MUTED } };
  ws.addRow([]);
  for (const f of figuresOf(paper)) {
    const row = ws.addRow([f.label, "", "", f.value, f.note ? `   ${f.note}` : ""]);
    row.getCell(1).font = { color: { argb: INK } };
    row.getCell(4).font = { bold: true, color: { argb: INK } };
    row.getCell(4).alignment = { horizontal: "right" };
    row.getCell(5).font = { color: { argb: MUTED } };
  }
  if (paper.basis) ws.addRow([paper.basis]).font = { color: { argb: MUTED } };
  ws.addRow([]);

  const head = ws.addRow(["No.", "Description", "Unit", "Quantity", "Rate", paper.currency ? `Amount (${paper.currency})` : "Amount", "Price", "Notes"]);
  const headAt = head.number;
  wrap(head);
  for (let c = 1; c <= LAST; c++) {
    head.getCell(c).fill = fill(BLUE);
    head.getCell(c).font = { bold: true, color: { argb: "FFFFFFFF" } };
  }

  const add = (i: BoqItem, priced: boolean) => {
    const row = ws.addRow([i.item_no, i.description, i.unit, i.quantity, priced ? i.rate ?? null : null, null, paper.prices ? priceText(i) : "", i.notes ?? ""]);
    const n = row.number;
    if (priced) {
      const amount = amountOf(i);
      // an amount that is not its quantity times its rate was set by hand: keep it
      const own = i.rate == null || Math.abs((amount ?? 0) - i.quantity * i.rate) > 0.02;
      row.getCell(6).value = own && amount ? amount : { formula: `D${n}*E${n}`, result: amount ?? 0 };
    }
    row.getCell(4).numFmt = "#,##0.00";
    for (const c of [5, 6]) row.getCell(c).numFmt = MONEY;
    wrap(row);
    for (const c of [7, LAST]) row.getCell(c).font = { color: { argb: MUTED } };
    line(row);
    return n;
  };

  const totals: string[] = [];
  let amount = 0;
  for (const s of sectionsOf(paper.items)) {
    if (s.title) {
      const row = ws.addRow([s.title]);
      row.font = { bold: true, color: { argb: INK } };
      for (let c = 1; c <= LAST; c++) row.getCell(c).fill = fill(PAPER);
      line(row);
    }
    const rows = s.items.map((i) => add(i, true));
    const sum = s.items.reduce((a, i) => a + (amountOf(i) ?? 0), 0);
    amount += sum;
    const range = `SUM(F${rows[0]}:F${rows[rows.length - 1]})`;
    if (!s.title) {
      totals.push(range);
      continue;
    }
    const row = ws.addRow(["", `Total ${s.title.toLowerCase()}`, "", "", "", { formula: range, result: sum }]);
    row.getCell(6).numFmt = MONEY;
    wrap(row);
    row.font = { italic: true, color: { argb: MUTED } };
    line(row);
    totals.push(`F${row.number}`);
  }
  if (totals.length) {
    const row = ws.addRow(["", "Total", "", "", "", { formula: totals.join("+"), result: amount }]);
    row.getCell(6).numFmt = MONEY;
    wrap(row);
    row.font = { bold: true, size: 12, color: { argb: INK } };
    line(row, INK);
  }

  if (paper.prices) {
    const { prices } = paper;
    ws.addRow([]);
    const row = ws.addRow(["Prices used"]);
    row.font = { bold: true, size: 12, color: { argb: INK } };
    line(row, INK);
    ws.addRow([pricesIntro(prices)]).font = { color: { argb: MUTED } };
    for (const r of prices.rates) {
      const at = ws.addRow(["", MATERIAL_TEXT[r.material], r.unit === "m3" ? "m³" : "t", "", r.price, "", "", rateText(r, prices.currency)]);
      at.getCell(5).numFmt = MONEY;
      at.getCell(7).value = { text: r.sourceName, hyperlink: r.sourceUrl };
      wrap(at);
      at.getCell(7).font = { color: { argb: BLUE }, underline: true };
      line(at);
    }
  }

  const aside = notCounted(paper.items);
  const missing = paper.missing ?? [];
  if (aside.length || missing.length) {
    ws.addRow([]);
    const row = ws.addRow(["Not in the quantities above"]);
    row.font = { bold: true, size: 12, color: { argb: INK } };
    line(row, INK);
    for (const i of aside) add(i, false);
    for (const m of missing) {
      const r = ws.addRow(["", m.of === "always" ? m.element : `${m.of === "steel" ? "Steel" : "Concrete"} missing: ${m.element.toLowerCase()}`, "", "", "", "", "", m.what]);
      wrap(r);
      line(r);
    }
  }

  // ExcelJS leaves the name of the font out of a font it is given
  ws.eachRow((row) => row.eachCell({ includeEmpty: false }, (cell) => (cell.font = { name: "Calibri", size: 11, ...cell.font })));
  ws.views = [{ state: "frozen", ySplit: headAt, showGridLines: false }];
  ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${headAt}:${headAt}`, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } };
  ws.headerFooter.oddFooter = "&L&8Bill of quantities, made with Meterz&R&8Page &P of &N";
  return ws;
};
