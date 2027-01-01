import { describe, expect, it } from "vitest";
import { countUnionFields } from "../../pdfTakeoff/sheetLabeller";
import type { Box, ReadView, SheetFacts } from "../facts";
import { steelFromSheets } from "../index";
import { applyLinks, linkContext, linkProblem, linkTask, readLinkAnswer, STEEL_LINK_SCHEMA, type SteelLinkAnswer } from "../links";
import type { SteelEdits } from "../edits";

const at = (x: number, y: number): Box => [x, y, x + 10, y + 5];
const set = (x: number, over = {}) => ({ dia: 12, grade: "T" as const, spacing: 200, text: "T12-200", both_faces: false, length_mm: null, width_mm: null, width_from: null, stair: false, bbox: at(x, 10), ...over });
const view = (x: Partial<ReadView> = {}): ReadView => ({
  view_id: "v1", title: "FIRST FLOOR PLAN", scale: null, thickness: [], marks: { footing: [], column: [], slab: [] }, levels: [],
  mesh: [], sets: [set(0)], counted: [], beams: [], slab: null, unread: [],
  texts: [
    { id: "T1", kind: "length", text: "L = 2400", bbox: at(5, 20) },
    { id: "T2", kind: "length", text: "3000", bbox: at(20, 20) },
    { id: "T3", kind: "length", text: "4000", bbox: at(2000, 20) },
    { id: "T4", kind: "bar", text: "T16-100 T&B", bbox: at(40, 20) },
    { id: "T5", kind: "bar", text: "3T12", bbox: at(60, 20) },
  ],
  ...x,
});
const sheetOf = (v: ReadView, rows: string[] = []): SheetFacts => ({
  sheet: "S1", page: 1,
  rebar: { schedules: rows.length ? [{ kind: "beam", title: "", table_id: "t", bbox: [], rows: rows.map((mark) => ({ mark, unread: [], bottom: [{ text: "2T16", count: 2, grade: "T", dia: 16, spacing: null }] })) }] : [], shape_codes: [], notes: {}, views: [v] },
});
const answer = (x: Partial<SteelLinkAnswer>): SteelLinkAnswer => ({ links: [], missing: [], notes: [], ...x });
const run = (v: ReadView, a: Partial<SteelLinkAnswer>, rows: string[] = [], notes: string[] = []) => applyLinks(v, linkTask(v, [sheetOf(v, rows)], notes), answer(a));
const link = (item: string, kind: SteelLinkAnswer["links"][number]["kind"], target: string) => ({ item, kind, target, why: "beside it" });

describe("what the AI can answer", () => {
  it("has no number in it, so it cannot give a weight, a length or an area", () => {
    const types: string[] = [];
    JSON.stringify(STEEL_LINK_SCHEMA, (k, v) => (k === "type" && typeof v === "string" && types.push(v), v));
    expect([...new Set(types)].sort()).toEqual(["array", "object", "string"]);
    expect(countUnionFields(STEEL_LINK_SCHEMA)).toBeLessThanOrEqual(16);
  });
  it("drops everything it was not asked for", () => {
    expect(readLinkAnswer({ links: [{ item: "#1", kind: "weight", target: "500 kg" }, "x", null], total_kg: 9 })).toEqual({ links: [], missing: [], notes: [] });
    expect(readLinkAnswer("nonsense")).toEqual({ links: [], missing: [], notes: [] });
  });
  it("is only asked when something is left to join", () => {
    expect(linkTask(view({ sets: [set(0, { length_mm: 2400, width_mm: 3000 })], texts: [] }), []).needed).toBe(false);
    expect(linkTask(view(), []).needed).toBe(true);
  });
  it("gets the lists with ids", () => {
    const v = view();
    const text = linkContext(v, linkTask(v, [sheetOf(v, ["B1"])], ["BARS LAP 50D"]), [0, 0, 100, 100]);
    expect(text).toContain("#1 (5%, 13%) bars T12-200, L ?, width ?; MISSING: length, width");
    expect(text).toContain("R1 beam B1");
    expect(text).toContain("N1 BARS LAP 50D");
    expect(text).not.toContain("T3 ");
  });
});

describe("checked links", () => {
  it("reads the numbers from the texts pointed at, and marks the line as estimated", () => {
    const r = run(view(), { links: [link("#1", "length", "T1"), link("#1", "width", "T2")] });
    expect(r).toMatchObject({ applied: 2, refused: [] });
    const t = steelFromSheets([sheetOf(r.view)]);
    const line = t.lines.find((l) => l.rule === "ADD-SET")!;
    expect(line.kg).toBeCloseTo((3000 / 200) * 2.4 * 0.888, 10);
    expect(line.status).toBe("estimated");
    expect(line.reason).toContain("linked by the AI");
  });
  it("does not change the facts it was given", () => {
    const v = view();
    const before = JSON.stringify(v);
    run(v, { links: [link("#1", "length", "T1")] });
    expect(JSON.stringify(v)).toBe(before);
  });
  it.each([
    ["an item that does not exist", link("#99", "length", "T1")],
    ["a text that does not exist", link("#1", "length", "T99")],
    ["a text on the other side of the plan", link("#1", "length", "T3")],
    ["a bar note given as a length", link("#1", "length", "T4")],
    ["a row that does not exist", link("#1", "schedule_row", "R9")],
    ["a zone for a bar", link("#1", "mesh_zone", "Z1")],
    ["a thickness for a bar", link("#1", "slab_thickness", "H1")],
    ["a number instead of an id", link("#1", "length", "2400")],
  ])("refuses %s", (_what, l) => {
    const r = run(view(), { links: [l] });
    expect(r.applied).toBe(0);
    expect(r.refused).toHaveLength(1);
    expect(r.view.sets[0]).toEqual(view().sets[0]);
  });
  it("never overwrites what the code has read, and uses a text once", () => {
    const v = view({ sets: [set(0, { length_mm: 1800 }), set(5)] });
    const r = run(v, { links: [link("#1", "length", "T1"), link("#2", "length", "T1"), link("#2", "width", "T1")] });
    expect(r.view.sets.map((s) => s.length_mm)).toEqual([1800, 2400]);
    expect(r.refused).toHaveLength(2);
  });
  it("adds a printed bar that was missed, and refuses one that is not printed", () => {
    const r = run(view({ sets: [] }), { missing: [{ bar: "T4", length: "T1", width: "T2", why: "" }, { bar: "T5", length: "", width: "", why: "" }, { bar: "T77", length: "", width: "", why: "" }] });
    expect(r.view.sets[0]).toMatchObject({ dia: 16, spacing: 100, both_faces: true, length_mm: 2400, width_mm: 3000 });
    expect(r.view.counted[0]).toMatchObject({ dia: 12, count: 3, length_mm: null });
    expect(r.refused).toHaveLength(1);
    expect(steelFromSheets([sheetOf(r.view)]).open.length).toBeGreaterThan(0);
  });
  it("joins a mark to a schedule row only when it has none", () => {
    const beam = (mark: string) => ({ mark, text: `${mark} (250X600)`, b_mm: 250, h_mm: 600, stepped: false, tie: false, bbox: at(0, 0), length_clear_mm: 4000, length_centre_mm: 5000, ends: ["column", "column"] as ["column", "column"], continues: [false, false] as [boolean, boolean] });
    const v = view({ sets: [], texts: [], beams: [beam("B2A"), beam("B1")] });
    const r = run(v, { links: [link("#1", "schedule_row", "R2"), link("#2", "schedule_row", "R2")] }, ["B1", "B2"]);
    expect(r.applied).toBe(1);
    expect(r.view.beams.map((b) => b.row_mark)).toEqual(["B2", undefined]);
    expect(steelFromSheets([sheetOf(r.view, ["B1", "B2"])]).lines.filter((l) => l.mark === "B2A" && l.role === "bottom")[0].kg).toBeCloseTo(2 * 5 * 1.58, 10);
  });
  it("shares the slab between two meshes by their zones and leaves the rest open", () => {
    const layer = (dia: number) => ({ dia, grade: "T" as const, spacing: 200 });
    const v = view({
      sets: [], texts: [],
      mesh: [{ top: layer(10), bottom: layer(12), bbox: at(0, 0) }, { top: layer(12), bottom: layer(16), bbox: at(50, 0) }],
      slab: { outline: [], gross_m2: 120, openings: [], panels: [], mesh_m2: 110, rooms: [{ id: "Z1", area_m2: 50, bbox: at(0, 0) }, { id: "Z2", area_m2: 30, bbox: at(0, 0) }, { id: "Z3", area_m2: 20, bbox: at(0, 0) }] } as unknown as ReadView["slab"],
    });
    expect(steelFromSheets([sheetOf(v)]).total_kg).toBe(0);
    const r = run(v, { links: [link("#1", "mesh_zone", "Z1"), link("#2", "mesh_zone", "Z2"), link("#2", "mesh_zone", "Z1")] });
    expect(r.refused).toHaveLength(1);
    const t = steelFromSheets([sheetOf(r.view)]);
    expect(t.total_kg).toBeCloseTo(55 * 10 * (0.617 + 0.888) + 33 * 10 * (0.888 + 1.58), 6);
    expect(t.partial).toBe(true);
    expect(t.open.some((o) => o.reason.includes("22.00 m² of slab has no mesh"))).toBe(true);
  });
  it("only reports a note that changes a rule", () => {
    const r = run(view(), { notes: [{ note: "N1", rule: "MESH", why: "" }, { note: "N7", rule: "MESH", why: "" }] }, [], ["ADD 10% FOR LAPS"]);
    const t = steelFromSheets([sheetOf(r.view)]);
    expect(t.remarks.join()).toContain("ADD 10% FOR LAPS");
    expect(t.total_kg).toBe(steelFromSheets([sheetOf(view())]).total_kg);
    expect(r.refused).toHaveLength(1);
  });
});

describe("links of the light model", () => {
  const v = view();
  const problem = (a: unknown) => linkProblem(v, linkTask(v, [sheetOf(v)]), a);
  it("are used when most of them hold, also when there are none", () => {
    expect(problem(answer({}))).toBeNull();
    expect(problem(answer({ links: [link("#1", "length", "T1"), link("#1", "width", "T99")] }))).toBeNull();
  });
  it("are not used when most of them point at nothing", () => {
    expect(problem(answer({ links: [link("#1", "length", "T1"), link("#7", "width", "T2"), link("#1", "width", "T99")] }))).toMatch(/2 of its 3/);
    expect(problem("nonsense")).toMatch(/no list/);
  });
});

describe("values corrected in the review", () => {
  const full = () => sheetOf(view({ sets: [set(0, { length_mm: 2400, width_mm: 3000 }), set(30, { length_mm: 2400 })], texts: [] }));
  const lines = (edits: SteelEdits = {}) => steelFromSheets([full()], { edits });
  const [done, open] = lines().lines.filter((l) => l.rule === "ADD-SET");

  it("change one line and say so", () => {
    const l = lines({ [done.id]: { width_mm: 5000 } }).lines.find((x) => x.id === done.id)!;
    expect(l.kg).toBeCloseTo(25 * 2.4 * 0.888, 10);
    expect(l).toMatchObject({ status: "estimated", edited: true, reason: "entered in the review: width 5000" });
  });
  it("close an open line with just the missing number", () => {
    expect(open).toMatchObject({ status: "open", kg: 0, known: { spacing_mm: 200, length_mm: 2400 } });
    expect(lines({ [open.id]: { width_mm: 1000 } }).lines.find((x) => x.id === open.id)!.kg).toBeCloseTo(5 * 2.4 * 0.888, 10);
  });
  it("cannot hide an open line, and a line left out keeps the total partial", () => {
    const t = lines({ [open.id]: { leave_out: true }, [done.id]: { leave_out: true } });
    expect(t.lines.filter((l) => l.status === "open" && l.reason === "left out in the review")).toHaveLength(2);
    expect(t.partial).toBe(true);
    expect(t.label).toContain("partial");
  });
  it("ignore nonsense", () => {
    const bad = { [done.id]: { width_mm: -5, length_mm: NaN, kg: 1e6 }, nobody: { width_mm: 1000 } } as unknown as SteelEdits;
    expect(lines(bad).total_kg).toBe(lines().total_kg);
  });
  it("one value back gives the first total again", () => {
    lines({ [done.id]: { width_mm: 5000 } });
    expect(lines({}).total_kg).toBe(lines().total_kg);
  });
});

describe("the whole set", () => {
  it("counts the same plan on two sheets once, and a typical floor as often as it says", () => {
    const sets = Array.from({ length: 6 }, (_, i) => set(i * 20, { length_mm: 2400, width_mm: 3000 }));
    const s = sheetOf(view({ sets, texts: [] }));
    const one = steelFromSheets([s]).total_kg;
    const two = steelFromSheets([s, { ...s, sheet: "S2" }]);
    expect(two.total_kg).toBeCloseTo(one, 10);
    expect(two.remarks.join()).toContain("counted once");
    expect(steelFromSheets([sheetOf(view({ sets, texts: [], repeat: 3 }))]).total_kg).toBeCloseTo(3 * one, 10);
  });
});
