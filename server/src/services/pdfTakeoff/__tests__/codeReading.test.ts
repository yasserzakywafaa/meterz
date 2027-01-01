import { describe, expect, it } from "vitest";
import type { PdfPageExtraction, PdfTakeoffDraft } from "../../../models/types/pdfTakeoff";
import type { BoqItem } from "../../../models/types/boq";
import { steelFromSheets, type Box, type ReadBeam, type ReadView, type ScheduleRow, type SheetRebar } from "../../steelTakeoff";
import { recomputeFromDrafts } from "../../PdfTakeoffService";
import { codeLabels, notCovered, whatToRead } from "../codeReading";

const box: Box = [0, 0, 1, 1];
const mesh = { dia: 10, grade: "T" as const, spacing: 200 };
const beam: ReadBeam = {
  mark: "B1", text: "B1 (250X600)", b_mm: 250, h_mm: 600, stepped: false, tie: false, bbox: box,
  length_clear_mm: 4000, length_centre_mm: 5000, ends: ["column", "column"], continues: [false, false],
};
const floor = (x: Partial<ReadView> = {}): ReadView => ({
  view_id: "v1", title: "FIRST FLOOR PLAN", scale: { ratio: 100, pt_per_mm: 0.02835 } as ReadView["scale"], thickness: [{ mm: 200, at: [0, 0] }],
  marks: { footing: [], column: [], slab: [] }, levels: [], mesh: [{ top: mesh, bottom: mesh, bbox: box }], sets: [], counted: [], beams: [beam],
  slab: { outline: [], gross_m2: 100, openings_m2: 0, stairs_m2: 0, openings: [], panels: [], mesh_m2: 100, by_thickness: [{ mm: 200, area_m2: 100, split: false }] },
  other_elements: [], unread: [], ...x,
});
const foundation = floor({ view_id: "v2", title: "FOUNDATION PLAN", thickness: [], mesh: [], beams: [], slab: null, marks: { footing: [{ mark: "F1", bbox: box }, { mark: "F1", bbox: box }], column: [], slab: [] } });
const F1: ScheduleRow = { mark: "F1", unread: [], rc_mm: [2000, 1000, 400], pc_mm: [2200, 1200, 300], bottom: [{ text: "T12-200", ...mesh, dia: 12, count: null }] } as unknown as ScheduleRow;
const rebar = (views: ReadView[]): SheetRebar => ({ schedules: [{ kind: "footing", title: "", table_id: "t", bbox: [], rows: [F1] }], shape_codes: [], notes: {}, views });
const at = { sheet: "a", page: 1 };
const code = (views: ReadView[]) => {
  const { concrete, concreteGaps, repeated } = steelFromSheets([{ ...at, rebar: rebar(views) }]);
  return { concrete, concreteGaps, repeated };
};
const why = (v: ReadView, polygons: object[] = []) => notCovered(v, at, code([v]), polygons as never);

describe("what the AI still has to read", () => {
  it("is nothing on a plan the software covers", () => {
    expect(why(floor())).toEqual([]);
    expect(why(foundation)).toEqual([]);
  });
  it("is the plan as soon as one thing is missing or unknown", () => {
    expect(why(floor({ scale: null }))).toContain("no scale");
    expect(why(floor({ title: " " }))).toContain("no title");
    expect(why(floor({ title: "TYPICAL FLOOR PLAN" }))).toContain("a plan for several floors");
    expect(why(floor({ title: "SECOND TO FIFTH FLOOR PLAN" }))).toContain("a plan for several floors");
    expect(why(floor({ other_elements: ["RETAINING WALL"] })).join()).toContain("RETAINING WALL");
    expect(why(floor({ other_elements: undefined })).join()).toContain("unknown");
    expect(why(floor({ beams: [beam, { ...beam, length_clear_mm: null, length_centre_mm: null }] })).join()).toContain("span could not be measured");
    expect(why(floor({ slab: null })).join()).toContain("slab area");
    expect(why({ ...foundation, marks: { ...foundation.marks, footing: [{ mark: "F9", bbox: box }] } }).length).toBeGreaterThan(0);
    expect(why(floor({ marks: { footing: [], column: [{ mark: "C1", bbox: box }], slab: [] }, columns: [box, box] })).join()).toContain("columns without a mark");
  });
  it("is a plan with hatched walls, but not one with hatched squares", () => {
    const shape = (w: number, h: number) => ({ view_id: "v1", hatched: true, bbox: [0, 0, w * 0.02835, h * 0.02835] });
    expect(why(floor(), [shape(250, 5000)])).toEqual(["also shows: hatched walls"]);
    expect(why(floor(), [shape(400, 400), { ...shape(250, 5000), hatched: false }])).toEqual([]);
  });

  const page = (views: ReadView[], more: object[] = [], texts: object[] = []) =>
    ({ index: 0, page_number: 1, rebar: rebar(views), polygons: [], texts, views: [...views.map((v) => ({ id: v.view_id, title: v.title, polygon_count: 50, scale_candidates: [] })), ...more] }) as unknown as PdfPageExtraction;
  const other = (x: object) => ({ id: "v9", title: null, polygon_count: 60, scale_candidates: [], ...x });
  it("is no sheet when all its plans are covered, whatever notes and title block stand beside them", () => {
    const p = page([floor()], [other({ title: "GENERAL NOTES" }), other({ id: "v8", polygon_count: 3 }), other({})], [{ text: "KEY PLAN", region: "v9" }]);
    expect(whatToRead(p, "a", code([floor()]))).toEqual({ covered: new Set(["v1"]), sheet: false });
    expect(codeLabels(p, new Set(["v1"])).views).toEqual([expect.objectContaining({ viewId: "v1", measure: false, title: "FIRST FLOOR PLAN", scale: expect.objectContaining({ ratio: 100 }) })]);
  });
  it("is the sheet when another part of it could be a plan, when one plan is not covered, or when nothing is", () => {
    const c = code([floor()]);
    expect(whatToRead(page([floor()], [other({})]), "a", c)).toMatchObject({ sheet: true, covered: new Set(["v1"]) });
    expect(whatToRead(page([floor(), floor({ view_id: "v3", title: "TYPICAL PLAN" })]), "a", code([floor(), floor({ view_id: "v3", title: "TYPICAL PLAN" })]))).toMatchObject({ sheet: true });
    expect(whatToRead(page([floor()]), "a", null)).toEqual({ sheet: true, covered: new Set() });
  });
});

describe("concrete the software measured", () => {
  const draft = (views: ReadView[], elements: object[] = []): PdfTakeoffDraft => {
    const scale = { ratio: 100, sourceText: "1:100", confidence: "high", source: "user" };
    return {
      fileName: "a.pdf", model: null, warnings: [],
      pages: [{
        pageIndex: 0, pageNumber: 1, width_pt: 1000, height_pt: 1000, sheetType: "plan", title: "", scale, scaleCheck: null, warnings: [],
        views: [...views, floor({ view_id: "v5" })].map((v) => ({ id: v.view_id, bbox: [0, 0, 1000, 1000], kind: "plan", title: v.title, measure: true, repeat: 1, scale, scaleCheck: null })),
        polygons: ["v1", "v5"].map((viewId, i) => ({ id: `P${i}`, viewId, points: [[0, 0], [283.5, 0], [283.5, 283.5], [0, 283.5]], area_pt2: 283.5 ** 2, bbox: [0, 0, 283.5, 283.5] })),
        elements, rebarSchedule: [], meshReinforcement: [], tagDimensions: [], dimensions: [], projectData: null, rebar: rebar(views),
      }],
    } as unknown as PdfTakeoffDraft;
  };
  const items = (r: unknown) => (r as { mergedBoq: { items: BoqItem[] } }).mergedBoq.items;
  const of = (r: unknown, what: RegExp) => items(r).filter((i) => what.test(i.description)).map((i) => i.quantity);

  it("gives the whole bill without any labelled shape", () => {
    const r = recomputeFromDrafts([draft([floor(), foundation])], {});
    expect(of(r, /^Reinforced concrete in slabs/)).toEqual([20]);
    // below the slab: 4.0 × 0.25 × 0.4
    expect(of(r, /^Reinforced concrete in beams/)).toEqual([0.4]);
    expect(of(r, /^Reinforced concrete in foundations/)).toEqual([1.6]);
    expect(of(r, /^Plain concrete under foundations/)).toEqual([expect.closeTo(2 * 2.2 * 1.2 * 0.3, 2)]);
    expect(of(r, /^Plain concrete blinding/)).toEqual([]);
    expect(of(r, /^Formwork to foundations/)).toEqual([expect.closeTo(2 * 2 * 3 * 0.4, 2)]);
    // the soffit under the beam is formed with the beam
    expect(of(r, /^Formwork to slabs/)).toEqual([99]);
    expect(of(r, /^Formwork to beams/)).toEqual([expect.closeTo(4 * (2 * 0.4 + 0.25), 2)]);
    expect(items(r).map((i) => i.notes).join()).not.toMatch(/undefined|NaN/);
    expect(r.totalConcrete.volume_m3).toBeCloseTo(20 + 0.4 + 1.6, 2);
  });
  it("goes before the shapes the AI labelled in the same plan, and leaves the others", () => {
    const slab = (polygonId: string) => ({ polygonId, elementType: "slab", tag: null, thicknessMm: 300, heightMm: null, include: true, source: "ai" });
    const wall = { polygonId: "P0", elementType: "raft", tag: null, thicknessMm: 500, heightMm: null, include: true, source: "ai" };
    expect(of(recomputeFromDrafts([draft([floor()], [slab("P0")])], {}), /^Reinforced concrete in slabs/)).toEqual([20]);
    const both = recomputeFromDrafts([draft([floor()], [slab("P1")])], {});
    expect(of(both, /^Reinforced concrete in slabs/)).toEqual([expect.closeTo(20 + 30, 1)]);
    expect(of(recomputeFromDrafts([draft([floor()], [wall])], {}), /^Reinforced concrete in foundations/)).toEqual([expect.closeTo(50, 1)]);
  });
  it("steps back for an element with a member of unknown size, so the AI's shapes count again", () => {
    const d = draft([floor({ slab: null })], [{ polygonId: "P0", elementType: "slab", tag: null, thicknessMm: 300, heightMm: null, include: true, source: "ai" }]);
    expect(of(recomputeFromDrafts([d], {}), /^Reinforced concrete in slabs/)).toEqual([expect.closeTo(30, 1)]);
  });
});
