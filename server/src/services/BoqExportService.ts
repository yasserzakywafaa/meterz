import ExcelJS from "exceljs";
import type { Project } from "../models/types/project";
import { amountOf, type BoqPaper, figuresOf, sectionsOf } from "./boq/boqDocument";
import { pricesIntro } from "./boq/marketRates";
import { buildBoqPdf } from "./boq/boqPdf";
import { addBoqSheet } from "./boq/boqSheet";

export type BoqExportTemplate = "default" | "detailed";

/** A saved project as a bill of quantities: the same paper as straight after the takeoff, with its prices. */
const paperOf = (project: Project): BoqPaper => ({
  project: project.name || "Project",
  reference: project.tenderInfo?.referenceId || undefined,
  currency: project.boq?.currency ?? project.settings?.location?.currency,
  prices: project.boq?.prices,
  files: project.boq?.sourceFiles,
  items: project.boq?.items ?? [],
  missing: project.boq?.missing,
  basis: project.boq?.basis,
});

const bufferOf = async (wb: ExcelJS.Workbook) => Buffer.from(await wb.xlsx.writeBuffer());

/** The BOQ as one sheet. */
export async function generateBoqXlsx(project: Project): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addBoqSheet(wb, paperOf(project));
  return bufferOf(wb);
}

/** The tender pack: a cover, the amounts by section, and the BOQ. */
export async function generateBoqTenderPackXlsx(project: Project, template: BoqExportTemplate): Promise<Buffer> {
  if (template === "default") return generateBoqXlsx(project);
  const paper = paperOf(project);
  const wb = new ExcelJS.Workbook();
  const sections = sectionsOf(paper.items).map((s) => ({ title: s.title || "All work", lines: s.items.length, amount: s.items.reduce((a, i) => a + (amountOf(i) ?? 0), 0) }));
  const total = sections.reduce((a, s) => a + s.amount, 0);
  const money = `#,##0.00${paper.currency ? ` "${paper.currency.replace(/"/g, "")}"` : ""}`;

  const cover = wb.addWorksheet("Cover");
  cover.getColumn(1).width = 30;
  cover.getColumn(2).width = 50;
  cover.addRow(["Tender pack"]).font = { size: 20, bold: true };
  cover.addRow([]);
  for (const [label, value] of [["Project", paper.project], ["Tender reference", paper.reference], ["Submission deadline", project.tenderInfo?.submissionDeadline], ["Date", new Date().toISOString().slice(0, 10)]]) {
    if (value) cover.addRow([label, value]);
  }
  cover.addRow([]);
  const sum = cover.addRow(["Total amount", total]);
  sum.font = { bold: true };
  sum.getCell(2).numFmt = money;
  sum.getCell(2).alignment = { horizontal: "left" };
  const amount = figuresOf(paper).find((f) => f.note && (f.label === "Amount" || f.label === "Materials at market prices"));
  if (amount) cover.addRow(["", amount.note]);
  if (paper.prices) cover.addRow(["Prices", pricesIntro(paper.prices)]);

  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ header: "Section", width: 34 }, { header: "Lines", width: 10 }, { header: "Amount", width: 22 }];
  summary.getRow(1).font = { bold: true };
  for (const s of sections) summary.addRow([s.title, s.lines, s.amount]);
  const last = summary.rowCount;
  const all = summary.addRow(["Total", null, { formula: `SUM(C2:C${last})`, result: total }]);
  all.font = { bold: true };
  summary.getColumn(3).numFmt = money;

  addBoqSheet(wb, paper);
  return bufferOf(wb);
}

export const generateBoqPdf = (project: Project): Promise<Buffer> => buildBoqPdf(paperOf(project));

const BoqExportService = { generateBoqXlsx, generateBoqTenderPackXlsx, generateBoqPdf };

export default BoqExportService;
