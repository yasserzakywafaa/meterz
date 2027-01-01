import { describe, expect, it } from "vitest";
import type { ReadBar, ReadBeam, ReadView, ScheduleRow, SheetFacts } from "../facts";
import { steelFromSheets } from "../index";

const box: [number, number, number, number] = [0, 0, 1, 1];
const bar = (text: string): ReadBar => {
  const m = text.match(/^(\d+)?([TR])(\d+)(?:-(\d+))?$/) as RegExpMatchArray;
  return { text, count: m[1] ? Number(m[1]) : null, grade: m[2] as "T", dia: Number(m[3]), spacing: m[4] ? Number(m[4]) : null };
};
const view = (x: Partial<ReadView>): ReadView => ({
  view_id: "v1", title: "FIRST FLOOR FRAMING PLAN", scale: null, thickness: [{ mm: 200, at: [0, 0] }], marks: { footing: [], column: [], slab: [] },
  levels: [], mesh: [], sets: [], counted: [], beams: [], slab: null, unread: [], ...x,
});
const beam = (x: Partial<ReadBeam> = {}): ReadBeam => ({
  mark: "B2", text: "B2 (250X600)", b_mm: 250, h_mm: 600, stepped: false, tie: false, bbox: box,
  length_clear_mm: 4000, length_centre_mm: 5000, ends: ["column", "column"], continues: [false, false], ...x,
});
const sheet = (views: ReadView[], kind?: "beam" | "tie_beam" | "slab" | "column" | "footing", rows: ScheduleRow[] = [], more: Partial<SheetFacts["rebar"]> = {}): SheetFacts => ({
  sheet: "S1", page: 1,
  rebar: { schedules: kind ? [{ kind, title: "", table_id: "t", bbox: [], rows }] : [], shape_codes: [], notes: {}, views, ...more },
});
const B2: ScheduleRow = {
  mark: "B2", unread: [], bottom: [bar("2T16")], top_external: [bar("3T16")], hangers: [bar("2T12")], links_ends: [bar("R8-150")], links_middle: [bar("R8-200")],
};
const kgOf = (t: ReturnType<typeof steelFromSheets>, role: string) => t.lines.filter((l) => l.role === role).reduce((a, l) => a + l.kg, 0);

describe("beams", () => {
  it("joins the mark on the plan with its schedule row", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam()] })]), sheet([], "beam", [B2])]);
    expect(kgOf(t, "bottom")).toBeCloseTo(2 * 5 * 1.58, 10);
    expect(kgOf(t, "special_top")).toBeCloseTo(3 * 7 * 1.58, 10);
    expect(kgOf(t, "hanger")).toBeCloseTo(2 * 5 * 0.888, 10);
    expect(kgOf(t, "link")).toBeCloseTo(1.7 * (2.5 / 0.15 + 2.5 / 0.2) * 0.395, 10);
    expect(t.partial).toBe(false);
    expect(t.lines.every((l) => l.status === "estimated")).toBe(true);
  });
  it("gives C1 bars to external spans only, and leaves common bars open", () => {
    const row = { ...B2, common: [bar("3T12")], common_between: "B2-B2" };
    const t = steelFromSheets([sheet([view({ beams: [beam({ continues: [true, true] })] })], "beam", [row])]);
    expect(t.lines.filter((l) => l.role === "special_top").map((l) => l.status)).toEqual(["open"]);
    expect(t.partial).toBe(true);
  });
  it("uses 2T10 hangers when the schedule gives none, and says so", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [{ ...B2, hangers: undefined }])]);
    expect(t.lines.find((l) => l.role === "hanger")).toMatchObject({ dia_mm: 10, status: "estimated", reason: expect.stringContaining("2T10") });
  });
  it("doubles the stirrups of beams 400 mm wide or more", () => {
    const one = kgOf(steelFromSheets([sheet([view({ beams: [beam({ b_mm: 390 })] })], "beam", [B2])]), "link") / 1.98;
    const two = kgOf(steelFromSheets([sheet([view({ beams: [beam({ b_mm: 400 })] })], "beam", [B2])]), "link") / 2;
    expect(two).toBeCloseTo(2 * one, 10);
  });
  it("adds side bars to deep beams, and leaves them open when the slab thickness decides", () => {
    const deep = steelFromSheets([sheet([view({ beams: [beam({ h_mm: 1000 })] })], "beam", [B2])]);
    expect(deep.lines.find((l) => l.role === "side")?.kg).toBeCloseTo(2 * 2 * 5 * 0.617, 10);
    const unsure = steelFromSheets([sheet([view({ beams: [beam({ h_mm: 790 })], thickness: [{ mm: 180, at: [0, 0] }, { mm: 220, at: [0, 0] }] })], "beam", [B2])]);
    expect(unsure.lines.find((l) => l.role === "side")?.status).toBe("open");
  });
  it("counts the straight bars of a stepped beam but leaves its stirrups open", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam({ stepped: true, h_mm: 1000 })] })], "beam", [B2])]);
    expect(t.lines.filter((l) => l.status === "open").map((l) => l.role).sort()).toEqual(["link", "link", "side"]);
    expect(kgOf(t, "bottom")).toBeGreaterThan(0);
    // its concrete is not known, so a kg/m³ of the other beams alone would be too high
    expect(steelFromSheets([sheet([view({ beams: [beam(), beam({ stepped: true })] })], "beam", [B2])]).kg_per_m3.beam).toBeUndefined();
    expect(steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [B2])]).kg_per_m3.beam).toBeGreaterThan(0);
  });
  it("opens a beam without a schedule row or a span, and counts one span once", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam({ mark: "B9" }), beam({ length_clear_mm: null, length_centre_mm: undefined }), beam({ same_as: box })] })], "beam", [B2])]);
    expect(t.lines.map((l) => l.status)).toEqual(["open", "open"]);
    expect(t.total_kg).toBe(0);
  });
  it("can use the clear length instead", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [B2])], { settings: { beamLength: "clear" } });
    expect(kgOf(t, "bottom")).toBeCloseTo(2 * 4 * 1.58, 10);
  });
});

describe("slabs", () => {
  const slab = { gross_m2: 120, openings_m2: 5, stairs_m2: 5, mesh_m2: 100, panels: [{ mark: "S1", area_m2: 10, bbox: box }], openings: [], outline: [] };
  const mesh = { top: { dia: 10, grade: "T" as const, spacing: 200 }, bottom: { dia: 12, grade: "T" as const, spacing: 200 }, bbox: box };
  it("puts the mesh on the net area and the slab mark's own bars on its panel", () => {
    const t = steelFromSheets([sheet([view({ slab, mesh: [mesh, mesh] })], "slab", [{ mark: "S1", unread: [], bottom: [bar("T10-200")], top: [bar("T10-200")] }])]);
    expect(t.total_kg).toBeCloseTo(1505 + 10 * 2 * 5 * 0.617, 8);
    expect(t.open.map((o) => o.reason)).toEqual(["the length of slab top bars (C1) is not given"]);
  });
  it("does not guess when a plan has two different meshes or no measured area", () => {
    const other = { ...mesh, bottom: { ...mesh.bottom, dia: 16 } };
    expect(steelFromSheets([sheet([view({ slab: { ...slab, panels: [] }, mesh: [mesh, other] })])]).total_kg).toBe(0);
    expect(steelFromSheets([sheet([view({ mesh: [mesh] })])])).toMatchObject({ total_kg: 0, partial: true });
  });
  const set = { dia: 12, grade: "T" as const, spacing: 200, text: "T12-200", both_faces: false, length_mm: null, width_mm: 4000, width_from: null, stair: false, bbox: box };
  it("leaves a bar without a printed length open", () => {
    const t = steelFromSheets([sheet([view({ mesh: [mesh], slab: { ...slab, panels: [] }, sets: [set] })])]);
    expect(t.open[0].reason).toMatch(/no length/);
  });
  it("keeps the bars of a slab part with its own note open, and says its mesh is not counted", () => {
    const own = { ...set, both_faces: true, length_mm: null, width_mm: null, own_area_m2: 2.4 };
    const t = steelFromSheets([sheet([view({ mesh: [mesh], slab: { ...slab, panels: [] }, sets: [own] })])]);
    expect(t.lines.find((l) => l.rule === "ADD-SET")).toMatchObject({ status: "open", element: "slab", reason: expect.stringContaining("2.40 m²") });
    expect(t.partial).toBe(true);
  });
});

describe("footings and columns", () => {
  it("counts the marks and takes both directions of a footing", () => {
    const marks = { footing: [{ mark: "F1", bbox: box }, { mark: "F1", bbox: box }], column: [], slab: [] };
    const t = steelFromSheets([sheet([view({ title: "FOUNDATION PLAN", marks })], "footing", [{ mark: "F1", unread: [], rc_mm: [2000, 1000, 400], bottom: [bar("T12-200"), bar("T16-100")] }])]);
    // along 2.0 m: 1000/200 bars; along 1.0 m: 2000/100 bars
    expect(t.total_kg).toBeCloseTo(2 * (5 * 2 * 0.888 + 20 * 1 * 1.58), 10);
    expect(t.claim.unconfirmedRules).toEqual(["FOOTING"]);
    expect(t.kg_per_m3.footing).toBeCloseTo(t.total_kg / 1.6, 10);
  });
  it("takes storey heights from the printed levels and leaves inner links open", () => {
    const col = view({ view_id: "v2", title: "COLUMNS PLAN", marks: { footing: [], column: [{ mark: "C1", bbox: box }], slab: [] } });
    const row: ScheduleRow = { mark: "C1", unread: [], storeys: [{ span: "FROM FIRST FLOOR TO ROOF", bars: [bar("4T16")], b_mm: 250, h_mm: 400, shape: "2" }] };
    const shape_codes = [{ shape: "2", bars: 4, links: [bar("2R8-200")] }];
    const floors = [view({ levels: [10.5, 10.5, 10.44] }), view({ view_id: "v3", title: "ROOF FRAMING PLAN", levels: [14] })];
    const t = steelFromSheets([sheet([col, ...floors], "column", [row], { shape_codes })]);
    expect(kgOf(t, "vertical")).toBeCloseTo(4 * 3.5 * 1.58, 10);
    expect(kgOf(t, "link")).toBeCloseTo(1.3 * 17.5 * 0.395, 10);
    expect(t.open).toHaveLength(1);
    const noLevels = steelFromSheets([sheet([col], "column", [row], { shape_codes })]);
    expect(noLevels.total_kg).toBe(0);
  });
});

describe("steel drawn only in sections", () => {
  const sections = { sections: ["SECTION (1-1)", "SECTION (2-2)"], bars: ["2T10", "T12-200"], notes: 5, bbox: box };
  it("keeps the total partial until someone has compared them", () => {
    const plan = sheet([view({ beams: [beam()] })], "beam", [B2]);
    expect(steelFromSheets([plan]).partial).toBe(false);
    const t = steelFromSheets([plan, { ...sheet([], undefined, [], { section_bars: sections }), sheet: "S9" }]);
    expect(t.total_kg).toBe(steelFromSheets([plan]).total_kg);
    expect(t.label).toMatch(/partial: 1 kind/);
    expect(t.open[0]).toMatchObject({ element: "other", count: 2, reason: "bars drawn in the sections of S9 (1-1, 2-2) are not taken off; compare them with the plans" });
  });
  it("makes no takeoff out of sections alone", () => {
    expect(steelFromSheets([sheet([], undefined, [], { section_bars: sections })]).lines).toEqual([]);
  });
});

describe("the same drawings", () => {
  it("give the same result twice", () => {
    const s = [sheet([view({ beams: [beam(), beam({ mark: "B9" })] })], "beam", [B2])];
    expect(JSON.stringify(steelFromSheets(s))).toBe(JSON.stringify(steelFromSheets(s)));
  });
});
