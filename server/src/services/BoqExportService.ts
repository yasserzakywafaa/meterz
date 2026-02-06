import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { Project } from "../models/types/project";

export type BoqExportTemplate = "default" | "detailed";

/**
 * Generate XLSX buffer for project BOQ (single sheet).
 */
export async function generateBoqXlsx(project: Project): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("BOQ", { properties: { tabColor: { argb: "FF4472C4" } } });

  const name = (project as any).name || "Project";
  const tenderRef = project.tenderInfo?.referenceId || "";
  const date = new Date().toISOString().slice(0, 10);

  sheet.addRow(["Bill of Quantities"]);
  sheet.addRow([`Project: ${name}`]);
  sheet.addRow([`Tender ref: ${tenderRef}`]);
  sheet.addRow([`Date: ${date}`]);
  sheet.addRow([]);

  const headerRow = ["Item No.", "Description", "Quantity", "Unit", "Rate", "Amount", "Notes"];
  sheet.addRow(headerRow);
  const headerRowIndex = sheet.rowCount;
  (sheet.getRow(headerRowIndex) as any).font = { bold: true };
  (sheet.getRow(headerRowIndex) as any).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF4472C4" },
  };

  const items = project.boq?.items ?? [];
  let totalAmount = 0;
  for (const item of items) {
    const amount = item.amount ?? (item.quantity != null && item.rate != null ? item.quantity * item.rate : 0);
    totalAmount += amount;
    sheet.addRow([
      item.item_no,
      item.description,
      item.quantity,
      item.unit,
      item.rate ?? "",
      amount,
      item.notes ?? "",
    ]);
  }

  sheet.addRow([]);
  sheet.addRow(["", "", "", "", "Total:", totalAmount, ""]);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer as ArrayBuffer);
}

/**
 * Generate multi-sheet tender pack XLSX (Cover, Summary, BOQ).
 */
export async function generateBoqTenderPackXlsx(
  project: Project,
  template: BoqExportTemplate,
): Promise<Buffer> {
  if (template === "default") {
    return generateBoqXlsx(project);
  }

  const workbook = new ExcelJS.Workbook();
  const name = (project as any).name || "Project";
  const tenderRef = project.tenderInfo?.referenceId || "";
  const date = new Date().toISOString().slice(0, 10);
  const items = project.boq?.items ?? [];
  let totalAmount = 0;
  for (const item of items) {
    totalAmount +=
      item.amount ?? (item.quantity != null && item.rate != null ? item.quantity * item.rate : 0);
  }

  // Sheet 1: Cover
  const coverSheet = workbook.addWorksheet("Cover", {
    properties: { tabColor: { argb: "FF2E7D32" } },
  });
  coverSheet.addRow(["Tender Pack"]);
  (coverSheet.getRow(1) as any).font = { size: 18, bold: true };
  coverSheet.addRow([]);
  coverSheet.addRow([`Project: ${name}`]);
  coverSheet.addRow([`Tender reference: ${tenderRef}`]);
  coverSheet.addRow([`Date: ${date}`]);
  coverSheet.addRow([]);
  coverSheet.addRow(["Total estimated value:", totalAmount]);
  (coverSheet.getRow(coverSheet.rowCount) as any).font = { bold: true };

  // Sheet 2: Summary
  const summarySheet = workbook.addWorksheet("Summary", {
    properties: { tabColor: { argb: "FF1565C0" } },
  });
  summarySheet.addRow(["Summary"]);
  (summarySheet.getRow(1) as any).font = { bold: true };
  summarySheet.addRow([`Project: ${name}`]);
  summarySheet.addRow([`Date: ${date}`]);
  summarySheet.addRow([]);
  summarySheet.addRow(["Total", totalAmount]);
  (summarySheet.getRow(summarySheet.rowCount) as any).font = { bold: true };

  // Sheet 3: BOQ (full items)
  const boqSheet = workbook.addWorksheet("BOQ", {
    properties: { tabColor: { argb: "FF4472C4" } },
  });
  boqSheet.addRow(["Bill of Quantities"]);
  boqSheet.addRow([`Project: ${name}`]);
  boqSheet.addRow([`Tender ref: ${tenderRef}`]);
  boqSheet.addRow([`Date: ${date}`]);
  boqSheet.addRow([]);
  const headerRow = ["Item No.", "Description", "Quantity", "Unit", "Rate", "Amount", "Notes"];
  boqSheet.addRow(headerRow);
  const headerRowIndex = boqSheet.rowCount;
  (boqSheet.getRow(headerRowIndex) as any).font = { bold: true };
  (boqSheet.getRow(headerRowIndex) as any).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF4472C4" },
  };
  for (const item of items) {
    const amount =
      item.amount ?? (item.quantity != null && item.rate != null ? item.quantity * item.rate : 0);
    boqSheet.addRow([
      item.item_no,
      item.description,
      item.quantity,
      item.unit,
      item.rate ?? "",
      amount,
      item.notes ?? "",
    ]);
  }
  boqSheet.addRow([]);
  boqSheet.addRow(["", "", "", "", "Total:", totalAmount, ""]);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer as ArrayBuffer);
}

/**
 * Generate PDF buffer for project BOQ.
 */
export function generateBoqPdf(project: Project): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const name = (project as any).name || "Project";
    const tenderRef = project.tenderInfo?.referenceId || "";
    const date = new Date().toISOString().slice(0, 10);

    doc.fontSize(18).text("Bill of Quantities", { continued: false });
    doc.fontSize(10).text(`Project: ${name}`, { continued: false });
    doc.text(`Tender ref: ${tenderRef}`, { continued: false });
    doc.text(`Date: ${date}`, { continued: false });
    doc.moveDown(1);

    const items = project.boq?.items ?? [];
    const tableTop = doc.y;
    const colWidths = [50, 180, 60, 40, 50, 60, 120];
    const headers = ["No.", "Description", "Qty", "Unit", "Rate", "Amount", "Notes"];

    doc.fontSize(9).font("Helvetica-Bold");
    let x = 50;
    headers.forEach((h, i) => {
      doc.text(h, x, tableTop, { width: colWidths[i], align: i >= 2 ? "right" : "left" });
      x += colWidths[i];
    });
    doc.moveDown(0.5);

    doc.font("Helvetica");
    let y = doc.y;
    for (const item of items) {
      const amount = item.amount ?? (item.quantity != null && item.rate != null ? item.quantity * item.rate : 0);
      x = 50;
      const row = [
        item.item_no,
        item.description,
        String(item.quantity),
        item.unit,
        item.rate != null ? String(item.rate) : "-",
        amount.toFixed(2),
        (item.notes || "").slice(0, 30),
      ];
      row.forEach((cell, i) => {
        doc.fontSize(8).text(cell, x, y, { width: colWidths[i], align: i >= 2 ? "right" : "left" });
        x += colWidths[i];
      });
      y += 18;
      doc.y = y;
    }

    doc.moveDown(1);
    doc.fontSize(10).text("— End of Bill of Quantities —", { align: "center" });
    doc.end();
  });
}

const BoqExportService = {
  generateBoqXlsx,
  generateBoqTenderPackXlsx,
  generateBoqPdf,
};

export default BoqExportService;
