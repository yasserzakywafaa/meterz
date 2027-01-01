/**
 * The one Excel file of a takeoff, the same for PDF drawings, CAD files and models: the BOQ first,
 * then the steel with its lines, what is open and what was corrected, then what the quantities rest on.
 */

import ExcelJS from "exceljs";
import type { BoqItem } from "../../models/types/boq";
import type { Correction } from "../pdfTakeoff/corrections";
import type { Rulebook, SteelTakeoff } from "../steelTakeoff";
import { buildWorkbook } from "../steelTakeoff/report";
import { isAllowance } from "./allowanceLine";

export interface TakeoffFile {
  items: BoqItem[];
  steel?: SteelTakeoff;
  rulebook?: Rulebook;
  corrections?: Correction[];
  /** what the quantities rest on, in words */
  notes?: string[];
}

export const buildTakeoffWorkbook = async ({ items, steel, rulebook, corrections, notes = [] }: TakeoffFile): Promise<Buffer> => {
  const wb = steel ? buildWorkbook(steel, rulebook, corrections) : new ExcelJS.Workbook();
  // with steel, "Summary" is the first sheet of the steel: name it so beside a BOQ
  const summary = wb.getWorksheet("Summary");
  if (summary) summary.name = "Steel summary";

  const boq = wb.addWorksheet("BOQ", { views: [{ state: "frozen", ySplit: 1 }] });
  boq.columns = [
    { header: "No.", key: "no", width: 8 },
    { header: "Description", key: "description", width: 70 },
    { header: "Quantity", key: "quantity", width: 14 },
    { header: "Unit", key: "unit", width: 10 },
    { header: "Notes", key: "notes", width: 80 },
  ];
  boq.getColumn("quantity").numFmt = "#,##0.00";
  boq.getRow(1).font = { bold: true };
  const add = (i: BoqItem) => {
    const row = boq.addRow({ no: i.item_no, description: i.description, quantity: i.quantity, unit: i.unit, notes: i.notes });
    for (const key of ["description", "notes"]) row.getCell(key).alignment = { wrapText: true, vertical: "top" };
    return row;
  };
  for (const i of items.filter((x) => !isAllowance(x))) add(i);
  const allowance = items.filter(isAllowance);
  if (allowance.length) {
    boq.addRow([]);
    for (const i of allowance) add(i).font = { italic: true };
  }

  const unique = [...new Set(notes)];
  if (unique.length) {
    const ws = wb.addWorksheet("Notes");
    ws.columns = [{ header: "What the quantities rest on", key: "note", width: 140 }];
    ws.getRow(1).font = { bold: true };
    for (const note of unique) ws.addRow({ note }).getCell(1).alignment = { wrapText: true, vertical: "top" };
  }

  // ExcelJS orders the sheets by this number
  const order = (name: string) => (name === "BOQ" ? 0 : 1);
  [...wb.worksheets]
    .sort((a, b) => order(a.name) - order(b.name))
    .forEach((ws, i) => ((ws as unknown as { orderNo: number }).orderNo = i));
  return Buffer.from(await wb.xlsx.writeBuffer());
};
