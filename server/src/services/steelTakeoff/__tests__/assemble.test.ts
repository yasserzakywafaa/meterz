import { describe, expect, it } from "vitest";
import type { ReadBar, ReadBeam, ReadSchedule, ReadView, ScheduleRow, SheetFacts } from "../facts";
import { floorsNamed } from "../assemble";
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
const sheet = (views: ReadView[], kind?: ReadSchedule["kind"], rows: ScheduleRow[] = [], more: Partial<SheetFacts["rebar"]> = {}): SheetFacts => ({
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
  it("gives C1 bars to external spans only, and leaves common bars without a neighbour out", () => {
    const row = { ...B2, common: [bar("3T12")], common_between: "B2-B2" };
    const t = steelFromSheets([sheet([view({ beams: [beam({ continues: [true, true] })] })], "beam", [row])]);
    expect(t.lines.filter((l) => l.role === "special_top")).toEqual([]);
  });
  const scale = { ratio: 100, pt_per_mm: 0.01 } as never;
  const pair = (second: string) => [beam({ strip: [0, 0, 40, 2], continues: [false, true] }), beam({ mark: second, strip: [44, 0, 84, 2], continues: [true, false], bbox: [44, 0, 45, 1] })];
  it("takes the common bars of two beams once, over their support, and only for the pair the schedule names", () => {
    const row = { ...B2, common: [bar("3T12"), bar("2T16")], common_between: "B2-B3, B2-B2" };
    const B3 = { ...B2, mark: "B3" };
    const run = (second: string) => steelFromSheets([sheet([view({ scale, beams: pair(second) })], "beam", [row, B3])]).lines.filter((l) => l.rule === "BEAM-COMMON");
    expect(run("B2")).toMatchObject([{ status: "assumed", dia_mm: 16, kg: expect.closeTo(2 * 2.4 * 1.58, 10) }]);
    // 400 mm of support and 1 m to each side
    expect(run("B3")[0].kg).toBeCloseTo(3 * 2.4 * 0.888, 10);
    expect(steelFromSheets([sheet([view({ scale, beams: pair("B2") })], "beam", [{ ...row, common_between: "B2-B3, B4-B5" }])]).lines.find((l) => l.rule === "BEAM-COMMON")).toMatchObject({ status: "open", kg: 0 });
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
  it("adds side bars to deep beams, and assumes the thinnest slab when the thickness decides", () => {
    const deep = steelFromSheets([sheet([view({ beams: [beam({ h_mm: 1000 })] })], "beam", [B2])]);
    expect(deep.lines.find((l) => l.role === "side")?.kg).toBeCloseTo(2 * 2 * 5 * 0.617, 10);
    const unsure = steelFromSheets([sheet([view({ beams: [beam({ h_mm: 790 })], thickness: [{ mm: 180, at: [0, 0] }, { mm: 220, at: [0, 0] }] })], "beam", [B2])]);
    expect(unsure.lines.find((l) => l.role === "side")).toMatchObject({ rule: "SIDE-SLAB", status: "assumed" });
  });
  it("counts the straight bars of a stepped beam and opens its stirrups without two widths", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam({ stepped: true, h_mm: 1000 })] })], "beam", [B2])]);
    expect(t.lines.filter((l) => l.status === "open").map((l) => l.role).sort()).toEqual(["link", "link"]);
    expect(kgOf(t, "bottom")).toBeGreaterThan(0);
    // its concrete is not known, so a kg/m³ of the other beams alone would be too high
    expect(steelFromSheets([sheet([view({ beams: [beam(), beam({ stepped: true })] })], "beam", [B2])]).kg_per_m3.beam).toBeUndefined();
    expect(steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [B2])]).kg_per_m3.beam).toBeGreaterThan(0);
  });
  it("puts a closed stirrup around each part of a stepped beam, and takes its side bars from the note", () => {
    const stepped = beam({ stepped: true, text: "B2 (120/250X1000)", b_mm: 120, h_mm: 1000 });
    const t = steelFromSheets([sheet([view({ beams: [stepped] })], "beam", [B2], { notes: { broken_beams: { side: { count: 2, dia: 12, spacing: 200 } } } as never })]);
    const links = t.lines.filter((l) => l.rule === "STEP-LINK");
    expect(links.map((l) => l.status)).toEqual(["assumed", "assumed"]);
    expect(links.reduce((a, l) => a + l.kg, 0)).toBeCloseTo(2 * (0.12 + 0.25 + 1) * (2.5 / 0.15 + 2.5 / 0.2) * 0.395, 10);
    expect(t.lines.find((l) => l.rule === "STEP-SIDE")).toMatchObject({ status: "assumed", dia_mm: 12 });
    expect(t.concrete.find((m) => m.element === "beam")).toMatchObject({ width_mm: 185, depth_mm: 800, assumed: expect.any(String) });
  });
  it("gives a short piece beside another beam the length that is left", () => {
    const t = steelFromSheets([sheet([view({ beams: [beam({ length_clear_mm: null, length_centre_mm: null, piece_mm: 750 } as never)] })], "beam", [B2])]);
    expect(t.lines.every((l) => l.status === "assumed" && l.rule === "SHORT-PIECE")).toBe(true);
    expect(t.total_kg).toBe(0);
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
  it("takes the top bars of a slab mark over the edges of its panel, as assumed", () => {
    const t = steelFromSheets([sheet([view({ scale: { ratio: 100, pt_per_mm: 0.01 } as never, slab: { ...slab, panels: [{ mark: "S1", area_m2: 20, bbox: [0, 0, 50, 40] }] } })], "slab", [{ mark: "S1", unread: [], bottom: [], top: [bar("T10-200")] }])]);
    // 18 m of edges, 1 m to each side
    expect(t.assumed_kg).toBeCloseTo((18 / 0.2) * 2 * 0.617, 10);
    expect(t.total_kg).toBe(0);
  });
  it("gives the concrete of a slab by printed thickness, and leaves it out without one", () => {
    const run = (x: object) => steelFromSheets([sheet([view({ mesh: [mesh], slab: { ...slab, panels: [], ...x } })])]);
    const t = run({ by_thickness: [{ mm: 200, area_m2: 80, split: false }, { mm: 160, area_m2: 30, split: true }] });
    expect(t.concrete.filter((m) => m.element === "slab").map((m) => [m.m3, !!m.assumed])).toEqual([[16, false], [expect.closeTo(4.8, 10), true]]);
    expect(t.concreteGaps.map((g) => g.element)).toEqual(["stair"]);
    expect(run({}).concreteGaps.map((g) => g.element)).toContain("slab");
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
  it("takes the bars of a slab part with its own note as assumed, one way, over its own area", () => {
    const own = { ...set, both_faces: true, length_mm: null, width_mm: null, own_area_m2: 2.4 };
    const t = steelFromSheets([sheet([view({ mesh: [mesh], slab: { ...slab, panels: [] }, sets: [own] })])]);
    expect(t.lines.find((l) => l.rule === "ADD-SET")).toBeUndefined();
    expect(t.lines.find((l) => l.rule === "ADD-PART")).toMatchObject({ status: "assumed", element: "slab", kg: expect.closeTo(2 * 2.4 * 5 * 0.888, 10) });
    expect(t.partial).toBe(true);
  });
  it("measures a drawn bar with the scale, and shares the stair between its notes", () => {
    const run = (sets: object[]) => steelFromSheets([sheet([view({ mesh: [mesh], slab: { ...slab, panels: [] }, sets: sets as never })])]);
    expect(run([{ ...set, drawn_length_mm: 2100 }]).lines.find((l) => l.rule === "ADD-DRAWN")).toMatchObject({ status: "assumed", kg: expect.closeTo((4000 / 200) * 2.1 * 0.888, 10) });
    const stairs = run([{ ...set, stair: true, width_mm: null }, { ...set, stair: true, width_mm: null }]).lines.filter((l) => l.rule === "STAIR");
    expect(stairs.reduce((a, l) => a + l.kg, 0)).toBeCloseTo(5 * 1.15 * 5 * 0.888, 10);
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
  it("takes storey heights from the printed levels, and a tie for two bars on a side is left open", () => {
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

describe("other drawing styles", () => {
  const colPlan = view({ view_id: "v2", title: "COLUMNS PLAN", marks: { footing: [], column: [{ mark: "C1", bbox: box }], slab: [] } });
  const storey = (span: string, x: object = {}) => ({ span, bars: [bar("4T16")], b_mm: 250, h_mm: 400, shape: null, ...x });

  it("takes extra top bars as a share of the span, at the ends they belong to, as assumed", () => {
    const row: ScheduleRow = { mark: "B2", unread: [], bottom: [bar("2T16")], hangers: [bar("2T12")], links: [bar("R8-200")], top_inner: [bar("3T16")], top_outer: [bar("2T18")] };
    const run = (continues: [boolean, boolean]) => steelFromSheets([sheet([view({ beams: [beam({ continues })] })], "beam", [row])]).lines.filter((l) => l.rule === "BEAM-SUPPORT");
    // a 5 m span: 30% over the inner support, 25% at the outer end
    expect(run([true, false]).map((l) => [l.status, l.dia_mm, l.metres])).toEqual([["assumed", 16, expect.closeTo(3 * 1.5, 10)], ["assumed", 18, expect.closeTo(2 * 1.25, 10)]]);
    expect(run([true, true]).map((l) => l.metres)).toEqual([expect.closeTo(2 * 3 * 1.5, 10)]);
  });
  it("does not count the same bars again when left, middle and right are one run", () => {
    const row: ScheduleRow = { mark: "B2", unread: [], bottom: [bar("2T16")], hangers: [bar("3T16")], links: [bar("R8-200")], top_left: [bar("3T16")], top_right: [bar("5T16")] };
    const lines = steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [row])]).lines.filter((l) => l.rule === "BEAM-SUPPORT");
    expect(lines.map((l) => l.measure)).toEqual([expect.objectContaining({ count: 5 })]);
  });

  const plan = (footprints: object[]) => view({ title: "FOUNDATION PLAN", thickness: [], footprints: footprints as never });
  const F = (mark: string, rc_mm: number[]): ScheduleRow => ({ mark, unread: [], rc_mm, pc_mm: [rc_mm[0] + 200, rc_mm[1] + 200, 100], bottom: [bar("T12-200"), bar("T12-200")] });
  const print = (size_mm: number[], x: object = {}) => ({ size_mm, plain_mm: 100, corners: 4, bbox: box, ...x });
  it("gives a footing without a mark the only type with its drawn size", () => {
    const t = steelFromSheets([sheet([plan([print([2010, 1000]), print([2000, 1000], { bbox: [5, 5, 6, 6] })])], "footing", [F("F1", [2000, 1000, 400]), F("F2", [3000, 2000, 500])])]);
    expect(t.total_kg).toBeCloseTo(2 * (5 * 2 + 10 * 1) * 0.888, 10);
    expect(t.lines.every((l) => l.mark === "F1" && l.status === "estimated" && /only type/.test(l.reason))).toBe(true);
    expect(t.concrete.filter((m) => !m.plain).reduce((a, m) => a + m.m3, 0)).toBeCloseTo(1.6, 10);
  });
  it("never picks a type when two have the size, or none has it", () => {
    const two = steelFromSheets([sheet([plan([print([2000, 1000])])], "footing", [F("F1", [2000, 1000, 400]), F("F2", [2000, 1000, 500])])]);
    expect(two).toMatchObject({ total_kg: 0, partial: true });
    expect(two.open[0].reason).toMatch(/several types/);
    expect(steelFromSheets([sheet([plan([print([2500, 1000])])], "footing", [F("F1", [2000, 1000, 400])])]).open[0].reason).toMatch(/no type of the schedule/);
    // plain concrete reaching further out than the schedule says: another footing
    expect(steelFromSheets([sheet([plan([print([2000, 1000], { plain_mm: 300 })])], "footing", [F("F1", [2000, 1000, 400])])]).total_kg).toBe(0);
  });

  it("ignores the outline around two footings", () => {
    const prints = [print([2000, 1000], { bbox: [0, 0, 20, 10] }), print([2000, 1000], { bbox: [60, 0, 80, 10] }), print([8000, 1000], { bbox: [0, 0, 80, 10] })];
    const t = steelFromSheets([sheet([plan(prints)], "footing", [F("F1", [2000, 1000, 400])])]);
    expect([t.open, t.concreteGaps, t.concreteMissing]).toEqual([[], [], []]);
  });

  it("takes wall bars in both faces, the end bars twice, and the ties as assumed", () => {
    const wall = view({ view_id: "v2", title: "COLUMNS PLAN", marks: { footing: [], column: [], slab: [], wall: [{ mark: "W1", bbox: box }] } });
    const row: ScheduleRow = { mark: "W1", unread: [], storeys: [{ span: "FROM FIRST FLOOR TO ROOF", bars: [bar("4T16")], b_mm: 250, h_mm: 3000, shape: null, vertical: [bar("T12-200")], horizontal: [bar("T10-200")], ties: [bar("T8-400")] }] };
    const floors = [view({ levels: [10] }), view({ view_id: "v3", title: "ROOF FRAMING PLAN", levels: [14] })];
    const t = steelFromSheets([sheet([wall, ...floors], "wall", [row, { mark: "W2", unread: [], storeys: [] }])]);
    const metres = (id: string) => t.lines.filter((l) => l.rule === id && l.status !== "open").map((l) => l.metres);
    expect(metres("WALL")).toEqual([2 * 4 * 4, 2 * 15 * 4, 2 * 20 * 3].map((n) => expect.closeTo(n, 8)));
    expect(metres("WALL-TIE")).toEqual([expect.closeTo((3000 / 400) * (4000 / 400) * 2 * 0.25, 8)]);
    expect(t.concrete.find((m) => m.element === "wall")?.m3).toBeCloseTo(3, 10);
    expect(t.lines.find((l) => l.mark === "W2")).toMatchObject({ status: "open", kg: 0 });
    expect(t.total_kg + (t.assumed_kg ?? 0)).toBeCloseTo(t.lines.reduce((a, l) => a + l.kg, 0), 8);
  });

  it("assumes equal storeys between two printed levels, outside the total, and only for a likely height", () => {
    const run = (top: number) => steelFromSheets([sheet([colPlan, view({ title: "GROUND FLOOR PLAN", levels: [0] }), view({ view_id: "v3", title: "SECOND FLOOR PLAN", levels: [top] })], "column", [{ mark: "C1", unread: [], storeys: [storey("FROM GROUND FLOOR TO FIRST FLOOR")] }])]);
    const t = run(7);
    expect(t.total_kg).toBe(0);
    expect(t.assumed_kg).toBeCloseTo(4 * 3.5 * 1.58, 8);
    expect(t.assumed?.map((a) => a.rule)).toEqual(["STOREY-EVEN"]);
    expect(t.lines[0].reason).toMatch(/equal storeys between the printed levels 0\.00 and 7\.00/);
    expect(run(14).assumed_kg).toBe(0);
  });

  it("marks every line that rests on a row the AI copied", () => {
    const copied = { mark: "F1", unread: [], copied: true as const, rc_mm: [2000, 1000, 400], bottom: [bar("T12-200")] };
    const marks = { footing: [{ mark: "F1", bbox: box }], column: [], slab: [] };
    const t = steelFromSheets([sheet([view({ title: "FOUNDATION PLAN", marks })], "footing", [copied])]);
    expect(t.total_kg).toBeGreaterThan(0);
    expect(t.lines.every((l) => l.status === "estimated" && l.reason.includes("linked by the AI: its schedule row"))).toBe(true);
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

describe("one floor on two sheets", () => {
  const beams = Array.from({ length: 8 }, (_, i) => beam({ length_clear_mm: 4000 + 500 * i, bbox: [i, 0, i + 1, 1] }));
  const mesh = [{ top: null, bottom: { dia: 12, grade: "T" as const, spacing: 200 }, bbox: box }];
  const slab = { gross_m2: 100, openings_m2: 0, stairs_m2: 0, mesh_m2: 100, outline: [], panels: [], rooms: [], by_thickness: [], own_bars: [] } as unknown as ReadView["slab"];
  const run = (title: string, other = beams) =>
    steelFromSheets([{ ...sheet([view({ beams })], "beam", [B2]), sheet: "S1" }, { ...sheet([view({ title, beams: other, mesh, slab } as never)]), sheet: "S2" }]);
  const bottoms = (t: ReturnType<typeof run>) => t.lines.filter((l) => l.role === "bottom" && l.element === "beam").length;

  it("counts the beams once when the plan with the slab bars names no floor", () => {
    const t = run("REINFORCEMENT DETAIL PLAN", beams.map((b) => ({ ...b, length_clear_mm: b.length_clear_mm! * 1.005 })));
    expect(bottoms(t)).toBe(8);
    expect(t.remarks).toContain("S2, Detail: the same beams as on S1, First floor; they are counted there once.");
    expect(t.lines.find((l) => l.element === "slab")?.floor).toBe("First floor");
  });
  it("keeps both when the other plan names its floor, or has other spans", () => {
    expect(bottoms(run("SECOND FLOOR PLAN"))).toBe(16);
    expect(bottoms(run("REINFORCEMENT DETAIL PLAN", beams.map((b) => ({ ...b, length_clear_mm: b.length_clear_mm! + 777 }))))).toBe(16);
  });
});

describe("a plan for the floors its title lists", () => {
  it.each([
    ["GROUND, 1st, 2nd, 3rd, and Roof", 5],
    ["First & second floor framing plan", 2],
    ["FIRST FLOOR, 1ST FLOOR AND 2ND FLOOR", 2],
    ["FIRST FLOOR PLAN", 1],
    ["TYPICAL FLOOR PLAN", 1],
    ["SECOND TO FIFTH FLOOR PLAN", 1],
    ["ROOF PLAN AND DETAILS", 1],
    ["FOUNDATION AND GROUND FLOOR", 1],
  ])("%s", (title, n) => expect(floorsNamed(title)).toBe(n));
  it("counts its bars and its concrete for each of them", () => {
    const one = steelFromSheets([sheet([view({ beams: [beam()] })], "beam", [B2])]);
    const three = steelFromSheets([sheet([view({ title: "1st, 2nd and 3rd floor", beams: [beam()] })], "beam", [B2])]);
    expect(three.total_kg).toBeCloseTo(3 * one.total_kg, 6);
    expect(three.concrete[0].count).toBe(3 * one.concrete[0].count);
  });
});

describe("foundation plans", () => {
  const set = { dia: 20, grade: "T", spacing: 150, length_mm: 5400, width_mm: null, width_from: null, text: "\u00d820X540@15cm", bbox: box, horizontal: true, stair: false, starter: false } as never;
  it("keep bars without a width open, as footing bars", () => {
    const t = steelFromSheets([sheet([view({ title: "FOUNDATION BOTTOM REINFORCEMENT", sets: [set] })])]);
    expect(t.lines.filter((l) => l.element === "footing" && l.status === "open").length).toBe(1);
    expect(t.lines.some((l) => l.element === "stair")).toBe(false);
  });
});
