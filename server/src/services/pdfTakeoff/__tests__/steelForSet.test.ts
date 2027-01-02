import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { PdfTakeoffDraft } from "../../../models/types/pdfTakeoff";
import type { Box, ReadView, SheetRebar } from "../../steelTakeoff";
import { buildTakeoffWorkbook } from "../../boq/takeoffWorkbook";
import { recomputeFromDrafts, takeoffFile } from "../../PdfTakeoffService";
import { MalformedDraftError, sheetNames } from "../steelForSet";

const box: Box = [0, 0, 1, 1];
const layer = (dia: number) => ({ dia, grade: "T" as const, spacing: 200 });
const view = (x: Partial<ReadView> = {}): ReadView => ({
  view_id: "v1", title: "FIRST FLOOR PLAN", scale: null, thickness: [], marks: { footing: [], column: [], slab: [] }, levels: [],
  mesh: [{ top: layer(10), bottom: layer(12), bbox: box }], sets: [], counted: [], beams: [],
  slab: { outline: [], gross_m2: 100, openings: [], panels: [], mesh_m2: 100 } as unknown as ReadView["slab"], unread: [], ...x,
});
const rebar = (views: ReadView[]): SheetRebar => ({ schedules: [], shape_codes: [], notes: {}, views });
const openSet = { dia: 12, grade: "T" as const, spacing: 200, text: "T12-200", both_faces: false, length_mm: null, width_mm: null, width_from: null, stair: false, bbox: box };

/** One 10 × 10 m slab and one raft of the same size at 1:100, both drawn on the same plan. */
const side = (10000 / 100) * (72 / 25.4);
const draft = (fileName: string, r?: SheetRebar, bars: object[] = []): PdfTakeoffDraft => {
  const points = (dx: number) => [[dx, 0], [dx + side, 0], [dx + side, side], [dx, side]];
  const scale = { ratio: 100, sourceText: "1:100", confidence: "high", source: "user" };
  return {
    fileName, model: null, warnings: [],
    pages: [{
      pageIndex: 0, pageNumber: 1, width_pt: 1000, height_pt: 1000, sheetType: "plan", title: "", scale, scaleCheck: null, warnings: [],
      views: [{ id: "v1", bbox: [0, 0, 1000, 1000], kind: "plan", title: "FIRST FLOOR PLAN", measure: true, repeat: 1, scale, scaleCheck: null }],
      polygons: [0, 1].map((i) => ({ id: `P${i}`, viewId: "v1", points: points(i * 400), area_pt2: side * side, bbox: [i * 400, 0, i * 400 + side, side] })),
      elements: [
        { polygonId: "P0", elementType: "slab", tag: null, thicknessMm: 200, heightMm: null, include: true, source: "user" },
        { polygonId: "P1", elementType: "raft", tag: null, thicknessMm: 500, heightMm: null, include: true, source: "user" },
      ],
      rebarSchedule: bars, meshReinforcement: [], tagDimensions: [], dimensions: [], projectData: null, rebar: r,
    }],
  } as unknown as PdfTakeoffDraft;
};
const steelItems = (r: ReturnType<typeof recomputeFromDrafts>) =>
  (r.mergedBoq as { items: { description: string; quantity: number; notes: string }[] }).items.filter((i) => /reinforcement/i.test(i.description));
const MESH_T = (100 * 10 * (0.617 + 0.888)) / 1000;

describe("steel in the BOQ", () => {
  it("is the rate without the steel rules, and the bars with it, never both", () => {
    const before = steelItems(recomputeFromDrafts([draft("a.pdf")], {}));
    expect(before.map((i) => i.description)).toEqual(["Reinforcement in foundations — PROVISIONAL", "Reinforcement in slabs — PROVISIONAL"]);
    const r = recomputeFromDrafts([draft("a.pdf", rebar([view()]))], {});
    const after = steelItems(r);
    expect(after.map((i) => i.description)).toEqual(["Reinforcement in foundations — PROVISIONAL", "Reinforcement steel: slabs"]);
    expect(after[1].quantity).toBeCloseTo(MESH_T, 1);
    // the raft has no bars read, so it keeps its rate
    expect(after[0].quantity).toBe(before[0].quantity);
    expect(r.totalSteel.weight_tonnes).toBeCloseTo(MESH_T, 1);
  });
  it("does not add a bar list for the same elements", () => {
    const list = [{ barMark: "01", diameterMm: 16, numberOfBars: 1000, lengthMm: 6000, elementType: "slab" }];
    const r = recomputeFromDrafts([draft("a.pdf", rebar([view()]), list)], {});
    expect(r.totalSteel.weight_tonnes).toBeCloseTo(MESH_T, 1);
    expect(JSON.stringify(r.fileResults)).toContain("is not counted, because");
    expect(recomputeFromDrafts([draft("a.pdf", undefined, list)], {}).totalSteel.weight_tonnes).toBeGreaterThan(9);
  });
  it("says partial in the BOQ while bars of that element are open", () => {
    const [, slab] = steelItems(recomputeFromDrafts([draft("a.pdf", rebar([view({ sets: [openSet] })]))], {}));
    expect(slab.description).toBe("Reinforcement steel: slabs (partial)");
    expect(slab.notes).toMatch(/1 kind of bars still open/);
  });
  it("keeps the rate when the main bars were not read, and says so", () => {
    const r = recomputeFromDrafts([draft("a.pdf", rebar([view({ mesh: [], sets: [{ ...openSet, length_mm: 2400, width_mm: 3000 }] })]))], {});
    const [rate, bars] = ["Reinforcement in slabs — PROVISIONAL", "Reinforcement steel: slabs (partial)"].map((d) => steelItems(r).find((i) => i.description === d)!);
    expect(r.steel).toMatchObject({ partial: true, rateKept: ["slab"] });
    expect(r.steel!.remarks.join()).toContain("keeps its provisional rate");
    // the bars that were read are in the BOQ and in the total, so the headline, the elements and the sizes agree
    expect(bars.quantity).toBeCloseTo(r.steel!.total_kg / 1000, 2);
    expect(r.totalSteel.weight_tonnes).toBeCloseTo(r.steel!.total_kg / 1000, 2);
    expect(Object.values(r.steel!.by_dia).reduce((a, kg) => a + kg, 0)).toBeCloseTo(r.steel!.total_kg, 6);
    // and the rate is only for the rest
    const all = steelItems(recomputeFromDrafts([draft("a.pdf")], {})).find((i) => i.description === rate.description)!;
    expect(rate.quantity + bars.quantity).toBeCloseTo(all.quantity, 2);
  });
  it("adds the project's extra percentage only when it is set", () => {
    const d = [draft("a.pdf", rebar([view()]))];
    expect(recomputeFromDrafts(d, {}, { upliftMap: { slab: 0.1 } }).steel!.total_kg).toBeCloseTo(MESH_T * 1100, 6);
    expect(recomputeFromDrafts(d, {}).steel!.notIncluded.join()).toMatch(/laps/);
  });
});

describe("the allowance", () => {
  const sets = [openSet, { ...openSet, text: "T12-150", length_mm: 2400, width_mm: 3000 }];
  const open = () => recomputeFromDrafts([draft("a.pdf", rebar([view({ sets })]))], {});
  it("stands beside the total and is in no total", () => {
    const r = open();
    const without = recomputeFromDrafts([draft("a.pdf", rebar([view({ sets: [sets[1]] })]))], {});
    expect(r.steel!.total_kg).toBe(without.steel!.total_kg);
    expect(r.totalSteel).toEqual(without.totalSteel);
    expect(r.steel!.partial).toBe(true);
    expect(r.steel!.allowance.kg).toBeGreaterThan(0);
    const last = r.mergedBoq.items.at(-1)!;
    expect(last).toMatchObject({ allowance: true, unit: "tonnes", description: expect.stringContaining("not in the steel total") });
    expect(r.mergedBoq.items.slice(0, -1)).toEqual(without.mergedBoq.items.map((i, n) => ({ ...i, description: r.mergedBoq.items[n].description, notes: r.mergedBoq.items[n].notes })));
  });
  it("names the kinds that have no weight yet", () => {
    const r = recomputeFromDrafts([draft("a.pdf", rebar([view({ sets: [openSet] })]))], {});
    expect(r.steel!.allowance).toMatchObject({ kg: null, items: [{ kg: null, count: 1 }] });
    expect(r.mergedBoq.items.some((i) => i.allowance)).toBe(false);
  });
  it("leaves out what a person took out of the total", () => {
    const line = open().steel!.lines.find((l) => l.status === "open")!;
    const r = recomputeFromDrafts([draft("a.pdf", rebar([view({ sets })]))], {}, {}, { added: [{ kind: "left_out", line: line.id }] });
    expect(r.steel!.partial).toBe(true);
    expect(r.steel!.open).toHaveLength(1);
    expect(r.steel!.allowance).toEqual({ kg: null, items: [] });
  });
});

describe("a drawing set", () => {
  it("keeps the bars of a second plan with the same title and shapes, unless it has the same bars", () => {
    const second = (v: ReadView) => recomputeFromDrafts([draft("a.pdf", rebar([view({ mesh: [] })])), draft("b.pdf", rebar([v]))], {}).steel;
    expect(second(view())!.total_kg).toBeGreaterThan(0);
    const same = recomputeFromDrafts([draft("a.pdf", rebar([view()])), draft("b.pdf", rebar([view()]))], {}).steel!;
    expect(same.total_kg).toBeCloseTo(recomputeFromDrafts([draft("a.pdf", rebar([view()]))], {}).steel!.total_kg, 6);
  });
  it("adds up files of the same name, and edits reach the right one", () => {
    expect(sheetNames(["a.pdf", "a.pdf", "b.PDF"])).toEqual(["a", "a (2)", "b"]);
    const other = view({ title: "SECOND FLOOR PLAN" });
    const drafts = [draft("a.pdf", rebar([view()])), draft("a.pdf", rebar([other]))];
    const r = recomputeFromDrafts(drafts, {});
    expect(r.steel!.total_kg).toBeCloseTo(2 * MESH_T * 1000, 6);
    expect(r.totalSteel.weight_tonnes).toBeCloseTo(2 * MESH_T, 2);
    const line = r.steel!.lines.find((l) => l.sheet === "a (2)" && l.dia_mm === 12)!;
    expect(recomputeFromDrafts(drafts, {}, {}, { added: [{ kind: "steel", line: line.id, set: { area_m2: 50 } }] }).steel!.total_kg).toBeCloseTo(2 * MESH_T * 1000 - 50 * 10 * 0.888, 6);
  });
  it("without steel is as before", () => expect(recomputeFromDrafts([draft("a.pdf")], {}).steel).toBeNull());
  it("says what each file gives the others: schedules and sections, not only quantities", () => {
    const tables: SheetRebar = {
      ...rebar([]),
      schedules: [{ kind: "column", title: "", table_id: "t", bbox: box, rows: [{ mark: "C1", unread: [] }] }, { kind: "beam", title: "", table_id: "u", bbox: box, rows: [] }],
      section_bars: { sections: ["1-1", "2-2"], bars: ["T12"], notes: 3, bbox: box },
    };
    const r = recomputeFromDrafts([draft("plans.pdf", rebar([view()])), draft("tables.pdf", tables)], {});
    expect(r.steel!.sheets).toEqual([
      { sheet: "plans", fileName: "plans.pdf", schedules: [], sections: 0 },
      // a table without a row that could be read gives nothing
      { sheet: "tables", fileName: "tables.pdf", schedules: ["column"], sections: 2 },
    ]);
  });
  it("names two shapes on top of each other by element and mark, never by an internal number", () => {
    const d = draft("a.pdf");
    d.pages[0].polygons[1] = { ...d.pages[0].polygons[0], id: "P1" };
    const meta = recomputeFromDrafts([d], {}).fileResults[0].qtoResult.metadata as { overlaps: unknown; overlap_warnings: string[] };
    expect(meta.overlaps).toEqual([{ page: 1, view: "FIRST FLOOR PLAN", types: ["raft", "slab"], marks: [null, null] }]);
    expect(meta.overlap_warnings.join()).not.toMatch(/P0|P1/);
  });
  it("refuses drafts it did not make", () => {
    const broken = draft("a.pdf", { schedules: [], shape_codes: [], notes: {}, views: [{ title: "x" }] } as unknown as SheetRebar);
    expect(() => recomputeFromDrafts([broken], {})).toThrow(MalformedDraftError);
  });
  it("can be downloaded with live formulas", async () => {
    const file = await buildTakeoffWorkbook(await takeoffFile([draft("a.pdf", rebar([view()]))], {}));
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(file as unknown as ArrayBuffer);
    let formulas = 0;
    book.eachSheet((s) => s.eachRow((row) => row.eachCell((c) => void (c.formula && formulas++))));
    expect(formulas).toBeGreaterThan(3);
    expect(book.worksheets.map((s) => s.name).slice(0, 4)).toEqual(["BOQ", "Steel summary", "Lines", "Open"]);
    const plain = new ExcelJS.Workbook();
    await plain.xlsx.load((await buildTakeoffWorkbook(await takeoffFile([draft("a.pdf")], {}))) as unknown as ArrayBuffer);
    expect(plain.worksheets.map((s) => s.name)).toEqual(["BOQ"]);
  });
});
