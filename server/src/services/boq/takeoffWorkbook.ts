/**
 * The one Excel file of a takeoff, the same for PDF drawings, CAD files and models: the BOQ first,
 * then the steel with its lines, what is open and what was corrected, then what the quantities rest on.
 */

import ExcelJS from "exceljs";
import type { Correction } from "../pdfTakeoff/corrections";
import type { Rulebook, SteelTakeoff } from "../steelTakeoff";
import { buildWorkbook } from "../steelTakeoff/report";
import type { BoqPaper } from "./boqDocument";
import { addBoqSheet } from "./boqSheet";

export interface TakeoffFile extends BoqPaper {
  steel?: SteelTakeoff;
  rulebook?: Rulebook;
  corrections?: Correction[];
  /** what the quantities rest on, in words */
  notes?: string[];
}

export const buildTakeoffWorkbook = async ({ steel, rulebook, corrections, notes = [], ...paper }: TakeoffFile): Promise<Buffer> => {
  const wb = steel ? buildWorkbook(steel, rulebook, corrections) : new ExcelJS.Workbook();
  // with steel, "Summary" is the first sheet of the steel: name it so beside a BOQ
  const summary = wb.getWorksheet("Summary");
  if (summary) summary.name = "Steel summary";

  addBoqSheet(wb, paper);

  const unique = [...new Set(notes)];
  if (unique.length) {
    const ws = wb.addWorksheet("Notes");
    ws.columns = [{ header: "What the quantities rest on", key: "note", width: 140 }];
    ws.getRow(1).font = { bold: true };
    for (const note of unique) ws.addRow({ note }).getCell(1).alignment = { wrapText: true, vertical: "top" };
  }

  // The BOQ has its own page set-up; the others print on landscape pages of full width
  for (const ws of wb.worksheets) {
    if (ws.name !== "BOQ") ws.pageSetup = { ...ws.pageSetup, paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }

  // ExcelJS orders the sheets by this number
  const order = (name: string) => (name === "BOQ" ? 0 : 1);
  [...wb.worksheets]
    .sort((a, b) => order(a.name) - order(b.name))
    .forEach((ws, i) => ((ws as unknown as { orderNo: number }).orderNo = i));
  return Buffer.from(await wb.xlsx.writeBuffer());
};
