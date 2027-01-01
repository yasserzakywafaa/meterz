// The logic behind the takeoff screens, without React. Node runs the TypeScript files as they are: `yarn test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { roundToTotal } from "../src/shared/utils/roundToTotal.ts";

const feature = "../src/Pages/Dashboard/DashboardProject/features/BulkUpload";
const { elapsed, jobProgress, resumeProgress, startProgress, uploadProgress } = await import(`${feature}/store/progress.ts`);
const { basisRows, concreteState, decisionCounts, fileRole, groupOverlaps } = await import(`${feature}/resultFacts.ts`);

const { plansOf, shownKg, STEEL_STEPS } = await import(`${feature}/PdfReviewStep/steel/steelSteps.ts`);

const sum = (v) => Number(v.reduce((a, x) => a + x, 0).toFixed(6));

describe("rounding to the total shown", () => {
  it("makes the rows add up to it", () => {
    assert.deepEqual(roundToTotal([7.323, 10.634, 0], 17.96), [7.32, 10.64, 0]);
    assert.deepEqual(roundToTotal([0.335, 0.335, 0.335], 1.005), [0.34, 0.34, 0.33].map(Number));
  });
  it("moves no row by a whole unit, for any number of rows", () => {
    for (let n = 1; n < 60; n++) {
      const values = Array.from({ length: n }, (_, i) => ((i * 7919 + n * 104729) % 1000003) / 997);
      const total = values.reduce((a, v) => a + v, 0);
      const rows = roundToTotal(values, total);
      assert.equal(sum(rows), Number(total.toFixed(2)));
      rows.forEach((r, i) => assert.ok(Math.abs(r - values[i]) < 0.01));
    }
  });
  it("does not hide that rows are not the parts of a total", () => assert.deepEqual(roundToTotal([1.004, 2.004], 9), [1, 2]));
});

it("every weight on the steel steps adds up to the total as shown", () => {
  const line = (rule, element, view, mark, kg, i) => ({ id: `l${i}`, rule, element, sheet: "s", page: 1, view, mark, evidence: `${mark}: 2T16`, floor: "first", status: "read", at: [i >> 1, 0, 1, 1], times: 1, kg });
  const lines = Array.from({ length: 200 }, (_, i) => {
    const [rule, element] = [["MESH", "slab"], ["ADD-COUNT", "slab"], ["BEAM-BOTTOM", "beam"], ["TIE-BEAM", "tie_beam"], ["COLUMN-BAR", "column"], ["FOOTING", "footing"]][(i >> 1) % 6];
    return line(rule, element, i % 4 < 2 ? "A" : "B", `M${i >> 1}`, ((i * 7919) % 10007) / 97, i);
  });
  const steel = { lines, total_kg: lines.reduce((a, l) => a + l.kg, 0) };
  const shown = shownKg(steel);
  const two = (v) => Number(v.toFixed(2));
  assert.equal(shown.total, two(steel.total_kg));
  assert.equal(sum(STEEL_STEPS.map(shown.step)), shown.total);
  assert.equal(sum(["slab", "beam", "tie_beam", "column", "footing"].map(shown.element)), shown.total);
  assert.equal(sum([shown.element("column"), shown.element("footing")]), shown.step("columns"));
  for (const step of STEEL_STEPS) {
    const plans = plansOf(steel, step);
    assert.equal(sum(plans.map((p) => shown.of(p.groups.flatMap((g) => g.lines)))), shown.step(step));
    for (const g of plans.flatMap((p) => p.groups)) {
      assert.equal(sum(g.lines.map((l) => shown.of([l]))), shown.of(g.lines));
      assert.ok(Math.abs(shown.of(g.lines) - g.kg) < 0.02);
    }
  }
});

describe("progress of a takeoff", () => {
  const job = (stage, percent, step) => ({ createdAt: "2027-01-01T10:00:00Z", progress: { stage, percent, step, message: "", files: [] } });
  it("goes from sending to reading, and only forward", () => {
    let p = startProgress("pdf", 0);
    p = uploadProgress(p, 1);
    assert.deepEqual([p.stage, p.percent], ["upload", 5]);
    const seen = [job("queued", 0), job("extract", 10), job("sheets", 20, { done: 1, total: 3 }), job("sheets", 12, { done: 2, total: 3 }), job("links", 75), job("views", 70), job("done", 100)].map((j) => (p = jobProgress(p, j)));
    assert.deepEqual(seen.map((x) => x.stage), ["extract", "extract", "sheets", "sheets", "links", "links", "compute"]);
    const percents = seen.map((x) => x.percent);
    assert.deepEqual(percents, [...percents].sort((a, b) => a - b));
    assert.equal(percents.at(-1), 99, "100 is the result on the screen");
    assert.deepEqual(seen[2].step, { done: 1, total: 3 });
    assert.equal(seen[5].step, undefined, "no sheet count of a stage that is over");
  });
  it("keeps the stage it knows when the server names a new one", () => assert.equal(jobProgress(startProgress("pdf", 0), job("something", 1)).stage, "upload"));
  it("does not pretend to know how far drawings and models are", () => {
    const p = startProgress("cad", 0);
    assert.equal(uploadProgress(p, 0.4).percent, 40);
    assert.deepEqual([uploadProgress(p, 1).stage, uploadProgress(p, 1).percent], ["measure", null]);
  });
  it("counts the time from the start of the job, also after a reload and with a wrong clock", () => {
    const start = Date.parse("2027-01-01T10:00:00Z");
    assert.deepEqual(elapsed(resumeProgress(job("views", 50), start + 125_000).startedAt, start + 125_000), { minutes: 2, seconds: 5 });
    assert.deepEqual(elapsed(resumeProgress(job("views", 50), start - 60_000).startedAt, start - 60_000), { minutes: 0, seconds: 0 });
  });
});

const file = (fileName, m3, t, success = true) => ({ fileName, qtoResult: { success, qto: { summary: { concrete: { volume_m3: m3, weight_tonnes: 0 }, steel: { length_m: 0, weight_tonnes: t } } }, boq: { items: [] } } });

describe("what a file gives", () => {
  const steel = { sheets: [{ sheet: "tables", fileName: "tables.pdf", schedules: ["beam", "column"], sections: 9 }, { sheet: "plan", fileName: "plan.pdf", schedules: ["footing"], sections: 0 }] };
  it("says schedules and sections instead of zero", () => assert.deepEqual(fileRole(file("tables.pdf", 0, 0), steel), { role: "tables", schedules: ["beam", "column"], sections: 9 }));
  it("is quantities when it has any", () => assert.equal(fileRole(file("plan.pdf", 0, 7.3), steel).role, "quantities"));
  it("does not call an empty file useful, or a failed one empty", () => {
    assert.equal(fileRole(file("cover.pdf", 0, 0), steel).role, "nothing");
    assert.equal(fileRole(file("tables.pdf", 0, 0), { sheets: [{ sheet: "tables", fileName: "tables.pdf" }] }).role, "nothing");
    assert.equal(fileRole(file("tables.pdf", 0, 0, false), steel).role, "failed");
  });
});

it("overlaps are grouped by the two elements, then by plan, the most places first", () => {
  const o = (types, marks, page = 1, view = "FIRST FLOOR") => ({ page, view, types, marks });
  const groups = groupOverlaps([
    { fileName: "a.pdf", meta: { overlaps: [o(["column", "slab"], ["C1", "S1"]), o(["column", "slab"], ["C1", "S1"]), o(["column", "slab"], [null, "S1"]), o(["beam", "slab"], ["B1", "S1"])] } },
    { fileName: "b.pdf", meta: { overlaps: [o(["beam", "slab"], ["B1", "S1"], 2, "ROOF")] } },
    { fileName: "c.dxf", meta: { overlap_warnings: ["layer A and layer B"] } },
  ]);
  assert.deepEqual(groups.map((g) => [g.types.join("+"), g.count, g.sheets.length]), [["column+slab", 3, 1], ["beam+slab", 2, 2]]);
  assert.deepEqual(groups[0].sheets[0].marks, [{ text: "C1 / S1", count: 2 }]);
  assert.equal(groups[0].sheets[0].unmarked, 1);
});

describe("what the concrete leaves out", () => {
  const element = (elementType, x = {}) => ({ pageIndex: 0, polygonId: `${elementType}${Math.random()}`, elementType, included: true, volumeM3: 5, confidence: "high", ...x });
  const block = (elements, x = {}) => ({ files: [{ fileName: "a.pdf", elements, pageScales: [], warnings: [], draft: { pages: [{ pageIndex: 0, warnings: [], elements: elements.map((e) => ({ polygonId: e.polygonId, include: true })), ...x }] } }] });
  const steel = (...elements) => ({ lines: elements.map((e) => ({ element: e })) });
  it("names stairs and columns that have bars but no concrete", () =>
    assert.deepEqual(concreteState({ steel: steel("slab", "stair", "column", "tie_beam") }, block([element("slab")])), { partial: true, missing: ["Columns", "Stairs"], unread: 0, low: false }));
  it("names elements that wait for a height, also when others of them are measured", () =>
    assert.deepEqual(concreteState({}, block([element("column"), element("column", { included: false, volumeM3: 0, needs: "height" })])).missing, ["Columns"]));
  it("is low when the takeoff is, and partial when a shape could not be outlined", () => {
    assert.deepEqual(concreteState({}, block([element("slab")]), true), { partial: false, missing: [], unread: 0, low: true });
    assert.equal(concreteState({}, block([element("slab")], { warnings: ["Not outlined, add by hand: F3"] })).partial, true);
    assert.equal(concreteState({ hybrid: { missing: ["roof slab"] } }).partial, true);
  });
  it("says nothing when nothing is known against the figure", () => assert.equal(concreteState({ steel: steel("slab") }, block([element("slab")])), null));
});

it("the decisions add up: bars and sections are the open kinds, rules are in the total", () => {
  const decisions = [...Array(5).fill({ kind: "rule" }), ...Array(10).fill({ kind: "open" }), { kind: "sections" }];
  assert.deepEqual(decisionCounts({ decisions }), { all: 16, bars: 10, sections: 1, rules: 5 });
});

it("the parts of the total leave out the empty ones, and older results have none", () => {
  assert.deepEqual(basisRows({ basis_kg: { printed: 2, measured: 0, printed_unconfirmed: 1, measured_unconfirmed: 3 } }), [{ key: "printed", kg: 2 }, { key: "printed_unconfirmed", kg: 1 }, { key: "measured_unconfirmed", kg: 3 }]);
  assert.equal(basisRows({}), null);
});
