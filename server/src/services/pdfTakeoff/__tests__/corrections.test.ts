import ExcelJS from "exceljs";
import { afterEach, describe, expect, it } from "vitest";
import type { PdfTakeoffDraft } from "../../../models/types/pdfTakeoff";
import { STANDARD_RULEBOOK, type Box, type ReadView, type SheetRebar } from "../../steelTakeoff";
import { currentRulebook, memoryRulebookStore, readEdits, saveRuleEdit, setRulebookStore } from "../../steelTakeoff/rulebookEdits";
import { buildTakeoffWorkbook } from "../../boq/takeoffWorkbook";
import { recomputeFromDrafts, takeoffFile } from "../../PdfTakeoffService";
import { CorrectionError, readCorrectionInputs, readCorrections, type CorrectionInput } from "../corrections";

const box: Box = [0, 0, 1, 1];
const set = (x: object) => ({ dia: 12, grade: "T" as const, spacing: 200, text: "T12-200", both_faces: false, length_mm: 2000, width_mm: 3000, width_from: "arrow", stair: false, bbox: box, ...x });
const view: ReadView = {
  view_id: "v1", title: "FIRST FLOOR PLAN", scale: null, thickness: [], marks: { footing: [], column: [], slab: [] }, levels: [], mesh: [], counted: [], beams: [], slab: null, unread: [],
  sets: [set({}), set({ dia: 16, text: "T16-200", width_mm: null, width_from: null })],
} as unknown as ReadView;
const rebar = (sections: string[]): SheetRebar => ({ schedules: [], shape_codes: [], notes: {}, views: [view], section_bars: { sections, bars: ["2T10"], notes: 1, bbox: box } }) as unknown as SheetRebar;
const draft = (fileName: string, sections = ["SECTION (1-1)"]): PdfTakeoffDraft => {
  const scale = { ratio: 100, sourceText: "1:100", confidence: "high", source: "ai" };
  return {
    fileName, model: null, warnings: [],
    pages: [{
      pageIndex: 0, pageNumber: 1, width_pt: 1000, height_pt: 1000, sheetType: "plan", title: "", scale, scaleCheck: null, warnings: [],
      views: [{ id: "v1", bbox: [0, 0, 1000, 1000], kind: "plan", title: "FIRST FLOOR PLAN", measure: true, repeat: 1, scale, scaleCheck: null }],
      polygons: [{ id: "P0", viewId: "v1", points: [[0, 0], [20, 0], [20, 20], [0, 20]], area_pt2: 400, bbox: [0, 0, 20, 20] }],
      elements: [{ polygonId: "P0", elementType: "column", tag: "C1", thicknessMm: null, heightMm: null, widthMm: null, lengthMm: null, confidence: "medium", include: true, source: "ai" }],
      rebarSchedule: [], meshReinforcement: [], tagDimensions: [], dimensions: [], projectData: null, rebar: rebar(sections),
    }],
  } as unknown as PdfTakeoffDraft;
};
/** b.pdf repeats the plan of a.pdf, which counts once, and has other sections. */
const two = [draft("a.pdf"), draft("b.pdf", ["SECTION (2-2)"])];
const KG12 = 15 * 2 * 0.888;
const plain = recomputeFromDrafts(two, {});
const openSet = plain.steel!.lines.find((l) => l.sheet === "a" && l.dia_mm === 16)!;
const counted = plain.steel!.lines.find((l) => l.sheet === "a" && l.dia_mm === 12)!;
const sectionsOf = (sheet: string) => plain.steel!.lines.find((l) => l.sheet === sheet && l.check === "sections")!;
const by = "Test User";
const now = new Date("2027-01-01T10:00:00Z");
/** As the app does it: each step sends the whole record so far and what is new. */
const steps = (...all: CorrectionInput[]) => {
  let r = plain;
  for (const x of all) r = recomputeFromDrafts(two, {}, {}, { saved: readCorrections(JSON.parse(JSON.stringify(r.corrections ?? []))), added: readCorrectionInputs([x]), by, now });
  return r;
};
const openIds = (r: typeof plain) => r.steel!.open.flatMap((o) => o.ids).sort();

describe("sections compared, nothing missing", () => {
  const confirm = { kind: "sections" as const, line: sectionsOf("a").id };
  it("closes that one line, with who and when, and nothing else", () => {
    const r = steps(confirm);
    expect(openIds(r)).toEqual(openIds(plain).filter((id) => id !== confirm.line));
    expect(r.steel!.partial).toBe(true);
    expect(r.steel!.total_kg).toBe(plain.steel!.total_kg);
    expect(r.steel!.compared).toEqual([{ id: confirm.line, sheet: "a", evidence: "SECTION (1-1): 2T10", reason: sectionsOf("a").reason, at: now.toISOString(), by }]);
    expect(r.corrections).toEqual([expect.objectContaining({ kind: "sections", by, at: now.toISOString(), reason: sectionsOf("a").reason })]);
  });
  it("can be taken back, and the record keeps both", () => {
    const r = steps(confirm, { kind: "sections_undone", line: confirm.line });
    expect(openIds(r)).toEqual(openIds(plain));
    expect(r.steel!.compared).toEqual([]);
    expect(r.corrections!.map((c) => c.kind)).toEqual(["sections", "sections_undone"]);
  });
  it("does not count for other sections than the ones that were compared", () => {
    const { corrections } = steps(confirm);
    const changed = recomputeFromDrafts([draft("a.pdf", ["SECTION (1-1)", "SECTION (3-3)"]), two[1]], {}, {}, { saved: corrections });
    expect(changed.steel!.open.filter((o) => o.check === "sections")).toHaveLength(2);
    expect(changed.steel!.compared).toEqual([]);
  });
  it("cannot close bars that are open for another reason", () => {
    expect(() => steps({ kind: "sections", line: openSet.id })).toThrow(CorrectionError);
    // nor when such an entry is written into the record by hand
    const forged = { ...steps(confirm).corrections![0], line: openSet.id, reason: openSet.reason };
    expect(openIds(recomputeFromDrafts(two, {}, {}, { saved: [forged] }))).toEqual(openIds(plain));
  });
  it("is the only way to close them", () => expect(() => steps({ kind: "left_out", line: confirm.line })).toThrow(CorrectionError));
});

describe("the record of corrections", () => {
  it("says what, from what to what, who, when and where", () => {
    const r = steps({ kind: "steel", line: openSet.id, set: { width_mm: 3000 } });
    expect(r.corrections).toEqual([{
      kind: "steel", line: openSet.id, by, at: now.toISOString(),
      changes: [{ field: "width_mm", from: null, to: 3000 }],
      about: { sheet: "a", page: 1, floor: openSet.floor, element: openSet.element, mark: "", role: "additional", rule: "ADD-SET", note: openSet.evidence },
      reason: openSet.reason,
      kg: { from: 0, to: expect.closeTo(15 * 2 * 1.58, 9) },
    }]);
    expect(r.steel!.total_kg).toBeCloseTo(plain.steel!.total_kg + 15 * 2 * 1.58, 9);
  });
  it("builds on earlier corrections of the line, and undoing gives back what was read", () => {
    const r = steps({ kind: "steel", line: counted.id, set: { width_mm: 4000 } }, { kind: "steel", line: counted.id, set: { length_mm: 1000, width_mm: 4000 } });
    expect(r.corrections!.at(-1)!.changes).toEqual([{ field: "length_mm", from: 2000, to: 1000 }]);
    expect(r.steel!.lines.find((l) => l.id === counted.id)!.kg).toBeCloseTo(20 * 1 * 0.888, 9);
    const undone = recomputeFromDrafts(two, {}, {}, { saved: r.corrections, added: [{ kind: "undone", line: counted.id }], by, now });
    expect(undone.corrections!.at(-1)).toMatchObject({ kind: "undone", changes: expect.arrayContaining([{ field: "width_mm", from: 4000, to: 3000 }, { field: "length_mm", from: 1000, to: 2000 }]) });
    expect(undone.steel!.lines).toEqual(plain.steel!.lines);
  });
  it("a line taken out stays open, with its weight named in the decisions", () => {
    const r = steps({ kind: "left_out", line: counted.id });
    expect(r.corrections![0].kg).toEqual({ from: expect.closeTo(KG12, 9), to: 0 });
    expect(r.steel!.decisions.find((d) => d.ids.includes(counted.id))).toMatchObject({ kind: "open", basis: "own", kg: 27 });
  });
  it("covers heights, sizes, scales and placed elements too", () => {
    const place = { fileName: "a.pdf", pageIndex: 0, polygonId: "P0" };
    const r = steps({ kind: "height", place, set: { heightMm: 3200 } }, { kind: "size", place, set: { widthMm: 300, lengthMm: 600 } }, { kind: "placed", place, set: { include: false } }, { kind: "scale", place: { fileName: "a.pdf", pageIndex: 0, viewId: "v1" }, set: { ratio: 50 } });
    expect(r.corrections!.map((c) => c.changes)).toEqual([
      [{ field: "heightMm", from: null, to: 3200 }],
      [{ field: "widthMm", from: null, to: 300 }, { field: "lengthMm", from: null, to: 600 }],
      [{ field: "include", from: true, to: false }],
      [{ field: "ratio", from: 100, to: 50 }],
    ]);
    expect(r.corrections![0].about).toMatchObject({ sheet: "a", page: 1, element: "column", mark: "C1" });
    const page = r.pdfTakeoff.files[0].draft.pages[0];
    expect(page.elements[0]).toMatchObject({ heightMm: 3200, widthMm: 300, include: false, source: "user" });
    expect(page.views[0].scale).toMatchObject({ ratio: 50, source: "user" });
    // the other file is untouched
    expect(r.pdfTakeoff.files[1].draft).toEqual(two[1]);
  });
  it("gives the same result from the corrected drafts and from the first ones", () => {
    const r = steps({ kind: "steel", line: openSet.id, set: { width_mm: 3000 } }, { kind: "height", place: { fileName: "a.pdf", pageIndex: 0, polygonId: "P0" }, set: { heightMm: 3200 } });
    expect(recomputeFromDrafts(two, {}, {}, { saved: r.corrections }).totalConcrete).toEqual(recomputeFromDrafts(r.pdfTakeoff.files.map((f) => f.draft), {}, {}, { saved: r.corrections }).totalConcrete);
  });
  it("is in the workbook", async () => {
    const r = steps({ kind: "steel", line: openSet.id, set: { width_mm: 3000 } }, { kind: "sections", line: sectionsOf("a").id });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildTakeoffWorkbook(await takeoffFile(two, {}, {}, { saved: r.corrections }))) as unknown as ArrayBuffer);
    const ws = book.getWorksheet("Corrections")!;
    expect(ws.rowCount).toBe(3);
    expect((ws.getRow(2).values as unknown[]).slice(1, 4)).toEqual(["2027-01-01 10:00", by, "value corrected"]);
    const summary = JSON.stringify(book.getWorksheet("Steel summary")!.getSheetValues());
    expect(summary).toContain("compared with the plans, nothing missing: Test User, 2027-01-01 10:00 UTC");
    expect(summary).toContain("By floor (partial)");
  });
});

describe("nothing is learned from a correction", () => {
  afterEach(() => setRulebookStore(undefined));
  it("leaves the rules, the defaults, the drawings and other takeoffs as they were", async () => {
    setRulebookStore(memoryRulebookStore());
    const before = JSON.stringify([STANDARD_RULEBOOK, await currentRulebook(), two]);
    steps({ kind: "steel", line: openSet.id, set: { width_mm: 3000 } }, { kind: "left_out", line: counted.id }, { kind: "sections", line: sectionsOf("a").id });
    expect(JSON.stringify([STANDARD_RULEBOOK, await currentRulebook(), two])).toBe(before);
    expect(await readEdits()).toEqual({ rules: {}, settings: {}, log: [] });
    expect(recomputeFromDrafts(two, {}).steel).toEqual(plain.steel);
  });
});

describe("decisions", () => {
  it("come largest first, with what has no weight at the end", () => {
    const d = plain.steel!.decisions;
    // T16 as heavy as the T12 set that was counted: 26.64 × (16 / 12)², not exact and marked so
    expect(d.map((x) => [x.kind, x.kg, x.basis])).toEqual([["open", 47, "similar"], ["sections", null, null], ["sections", null, null]]);
    const kg = steps({ kind: "left_out", line: counted.id }).steel!.decisions.map((x) => x.kg);
    expect(kg).toEqual([27, null, null, null]);
  });
  it("include the rules awaiting confirmation, until they are confirmed", async () => {
    setRulebookStore(memoryRulebookStore());
    await saveRuleEdit("ADD-SET", { confirmed: false }, { id: "1", name: "Test Admin" });
    const r = recomputeFromDrafts(two, {}, { steelRulebook: await currentRulebook() });
    expect(r.steel!.decisions.find((x) => x.kind === "rule")).toMatchObject({ kind: "rule", rule: "ADD-SET", basis: "counted", kg: expect.closeTo(r.steel!.total_kg, 9) });
    await saveRuleEdit("ADD-SET", { confirmed: true }, { id: "1", name: "Test Admin" });
    const again = recomputeFromDrafts(two, {}, { steelRulebook: await currentRulebook() });
    expect(again.steel!.decisions.some((x) => x.kind === "rule")).toBe(false);
    expect(again.steel!.rulesUsed[0]).toMatchObject({ id: "ADD-SET", confirmed: true, at: expect.stringMatching(/^\d{4}-/) });
    expect(JSON.stringify(again.steel)).not.toContain("Test Admin");
    expect(again.steel!.rulesVersion).not.toBe(r.steel!.rulesVersion);
    expect(again.steel!.partial).toBe(true);
    setRulebookStore(undefined);
  });
  it("never add a weight to the total", () => expect(plain.steel!.total_kg).toBeCloseTo(KG12, 9));
});

describe("what a request may say", () => {
  const line = counted.id;
  it.each<[string, unknown]>([
    ["no list", {}],
    ["an unknown kind", [{ kind: "rule", line }]],
    ["no line", [{ kind: "steel", set: { dia_mm: 12 } }]],
    ["no value", [{ kind: "steel", line, set: {} }]],
    ["a value out of range", [{ kind: "steel", line, set: { dia_mm: 12, width_mm: -5 } }]],
    ["a value as text", [{ kind: "steel", line, set: { dia_mm: "12" } }]],
    ["an unknown field", [{ kind: "steel", line, set: { kg: 99999 } }]],
    ["no place", [{ kind: "height", set: { heightMm: 3000 } }]],
    ["a height out of range", [{ kind: "height", place: { fileName: "a.pdf", pageIndex: 0, polygonId: "P0" }, set: { heightMm: 1 } }]],
  ])("refuses %s", (_n, raw) => expect(() => readCorrectionInputs(raw)).toThrow(CorrectionError));
  it("refuses a line or an element that is not there", () => {
    expect(() => steps({ kind: "steel", line: "nope", set: { dia_mm: 12 } })).toThrow(CorrectionError);
    expect(() => steps({ kind: "height", place: { fileName: "a.pdf", pageIndex: 0, polygonId: "P9" }, set: { heightMm: 3000 } })).toThrow(CorrectionError);
  });
  it("refuses a record it cannot read", () => {
    for (const raw of ["x", [{}], [{ kind: "steel", line, at: "yesterday", changes: [], about: {} }], [{ kind: "steel", line, at: now.toISOString(), changes: [{ field: "dia_mm", from: 1, to: "x" }], about: {} }]])
      expect(() => readCorrections(raw)).toThrow(CorrectionError);
  });
});
