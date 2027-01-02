import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { BoqItem } from "../../../models/types/boq";
import { generateBoqPdf, generateBoqTenderPackXlsx, generateBoqXlsx } from "../../BoqExportService";
import { figuresOf, missingFrom, readMissing, sectionsOf } from "../boqDocument";
import { buildBoqPdf } from "../boqPdf";
import { addBoqSheet } from "../boqSheet";

const item = (item_no: string, description: string, quantity: number, unit: string, more: Partial<BoqItem> = {}): BoqItem => ({ item_no, description, quantity, unit, notes: "", ...more });
const items = [
  item("1", "Excavation for foundations", 100, "m³"),
  item("2", "Plain concrete under foundations", 5, "m³"),
  item("3", "Reinforced concrete in foundations", 20, "m³", { rate: 100 }),
  item("4", "Reinforcement steel: footings", 0.5, "tonnes", { rate: 1000, amount: 500 }),
  item("5", "Reinforced concrete in tie beams", 10, "m³", { amount: 777 }),
  item("6", "Reinforcement steel: tie beams (partial)", 1.25, "tonnes"),
  item("7", "Assumed: reinforcement steel by Meterz rules still being verified (not in the steel total)", 0.2, "tonnes", { allowance: true }),
];
const read = async (wb: ExcelJS.Workbook) => {
  const back = new ExcelJS.Workbook();
  await back.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return back;
};
const rowWith = (ws: ExcelJS.Worksheet, text: string) => {
  for (let n = 1; n <= ws.rowCount; n++) if (ws.getRow(n).getCell(2).text === text || ws.getRow(n).getCell(1).text === text) return ws.getRow(n);
  throw new Error(`no row "${text}"`);
};

describe("the bill of quantities on paper", () => {
  it("stands in sections, and a BOQ in another order stays one list", () => {
    expect(sectionsOf(items).map((s) => [s.title, s.items.length])).toEqual([["Earthworks", 1], ["Foundations", 3], ["Tie beams", 2]]);
    expect(sectionsOf([items[2], items[4], items[3]]).map((s) => [s.title, s.items.length])).toEqual([["", 3]]);
    expect(sectionsOf([])).toEqual([]);
  });

  it("gives counted and assumed steel apart and never their sum", () => {
    const figures = figuresOf({ items, currency: "EGP" });
    expect(figures.map((f) => [f.label, f.value])).toEqual([
      ["Reinforcement steel, counted", "1.75 tonnes"], ["Steel, assumed", "0.20 tonnes"], ["Reinforced concrete", "30.00 m³"], ["Amount", "3,277.00 EGP"],
    ]);
    expect(figures[0].note).toMatch(/^Partial/);
    expect(figures[3].note).toBe("Partial: 3 of 6 lines have no price");
  });

  it("says what is missing as a fact, and keeps only usable ones from a request", () => {
    const missing = missingFrom({ steelGaps: [{ group: "Beams", floors: ["Roof"] }, { group: "Columns", floors: [], linksUpTo: 10 }] });
    expect(missing.map((m) => m.what)).toEqual(["No bars found in the files: Roof", "Only links up to Ø10 are in the files, no main bars"]);
    expect(missing.every((m) => !/\?|please|confirm/i.test(m.what))).toBe(true);
    expect(readMissing([{ of: "steel", element: "Beams", what: "x", more: 1 }, { of: "other", element: "a", what: "b" }, null, "x"])).toEqual([{ of: "steel", element: "Beams", what: "x" }]);
    expect(readMissing("x")).toEqual([]);
  });

  it("is an Excel sheet whose amounts follow a rate that is typed in", async () => {
    const wb = new ExcelJS.Workbook();
    addBoqSheet(wb, { project: "Villa", currency: "EGP", items, missing: [{ of: "steel", element: "Beams", what: "Not shown" }] });
    const ws = (await read(wb)).getWorksheet("BOQ")!;
    const concrete = rowWith(ws, "Reinforced concrete in foundations");
    expect(concrete.getCell(6).value).toMatchObject({ formula: `D${concrete.number}*E${concrete.number}`, result: 2000 });
    expect(rowWith(ws, "Reinforced concrete in tie beams").getCell(6).value).toBe(777);
    expect(rowWith(ws, "Total foundations").getCell(6).value).toMatchObject({ result: 2500 });
    const total = rowWith(ws, "Total").getCell(6).value as ExcelJS.CellFormulaValue;
    expect([total.result, total.formula.split("+").length]).toEqual([3277, 3]);
    // beside the total, without a price
    const aside = rowWith(ws, items[6].description);
    expect(aside.number).toBeGreaterThan(rowWith(ws, "Not in the quantities above").number);
    expect(aside.getCell(6).value).toBeNull();
    expect(rowWith(ws, "Steel missing: beams").getCell(8).text).toBe("Not shown");
  });

  it("is a PDF, also with Arabic, long texts and nothing in it", async () => {
    for (const paper of [{ items }, { items: [] }, { project: "مشروع فيلا (ب).", items: Array.from({ length: 90 }, (_, n) => item(`C-${n}`, n % 2 ? "خرسانة مسلحة C30 للأساسات" : `Concrete ${"x".repeat(120)}`, n, "m³", { rate: 2, notes: "note ".repeat(30) })) }]) {
      const pdf = await buildBoqPdf(paper);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    }
  });

  it("is the same for a saved project, with a tender pack around it", async () => {
    const project = { name: "Villa", tenderInfo: { referenceId: "T-1" }, boq: { items, currency: "EGP" } } as never;
    const load = async (b: Buffer) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b as unknown as ArrayBuffer); return wb; };
    expect((await load(await generateBoqXlsx(project))).worksheets.map((w) => w.name)).toEqual(["BOQ"]);
    const pack = await load(await generateBoqTenderPackXlsx(project, "detailed"));
    expect(pack.worksheets.map((w) => w.name)).toEqual(["Cover", "Summary", "BOQ"]);
    expect(rowWith(pack.getWorksheet("Summary")!, "Total").getCell(3).value).toMatchObject({ result: 3277 });
    expect((await generateBoqPdf(project)).length).toBeGreaterThan(5000);
  });
});
