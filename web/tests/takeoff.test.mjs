// The logic behind the takeoff screens, without React. Node runs the TypeScript files as they are: `yarn test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { roundToTotal } from "../src/shared/utils/roundToTotal.ts";

const feature = "../src/Pages/Dashboard/DashboardProject/features/BulkUpload";
const { elapsed, jobProgress, resumeProgress, startProgress, uploadProgress } = await import(`${feature}/store/progress.ts`);
const { basisRows, byCode, concreteState, countedKg, fileRole, filesRead, groupOverlaps, notRead, notReadWhere, provisionalT, roughDigits, roughly, missingOf, steelPartial, steelRows, summaryGaps } = await import(`${feature}/resultFacts.ts`);

const { acceptFiles, byKind, projectNameFrom } = await import(`${feature}/uploadRules.ts`);
const { getBulkUploadInitialState, withShown } = await import(`${feature}/store/state.ts`);
const { keepResult, takeKeptResult } = await import("../src/Pages/Demo/keptResult.ts");

const { sharedResultOf } = await import(`${feature}/share/sharedResult.ts`);
const { allDrawings, drawingNames, elementsOf, firstDrawing, markGroups, shapeAt } = await import(`${feature}/drawings/drawingFacts.ts`);
const { shownKg, stepOf } = await import(`${feature}/PdfReviewStep/steel/steelSteps.ts`);

const sum = (v) => Number(v.reduce((a, x) => a + x, 0).toFixed(6));

describe("a model or DWG takeoff with bars missing", () => {
  const check = (summary_kg, detail_kg) => ({ rebarSchedules: { checks: [{ summary: "s", group: "Columns", detail_files: [], summary_kg, detail_kg }] } });
  it("is never shown as the whole steel", () => {
    assert.equal(steelPartial({}), false);
    assert.equal(steelPartial({ steelGaps: [{ group: "Beams", floors: [] }] }), true);
    assert.equal(steelPartial(check(1000, 800)), true);
    assert.equal(steelPartial(check(1000, 995)), false);
    assert.equal(summaryGaps(check(800, 1000)).length, 0);
    assert.equal(steelPartial({ steel: { partial: true } }), true);
  });
  it("counts the schedules as files read, each file once", () => {
    const rebarSchedules = { schedules: [{ file: "a.xlsx" }, { file: "a.xlsx › Core walls" }, { file: "b.xlsx" }] };
    assert.equal(filesRead({ fileResults: [{ qtoResult: { success: true } }], metadata: { filesProcessed: 1 }, rebarSchedules }), 3);
    assert.equal(filesRead({ fileResults: [], metadata: { filesProcessed: 0 }, rebarSchedules }), 2);
  });
  it("says that slabs without an outline are not in the concrete", () => {
    const bim = (note) => [{ excluded: [{ tag: "", floor: "ROOF", note }] }];
    assert.deepEqual(concreteState({ bim: bim("outline not readable in this file: not measured") }).missing, ["Slabs"]);
    assert.equal(concreteState({ bim: bim("masonry wall") }), null);
  });
});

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
  assert.equal(sum(["slab", "beam", "tie_beam", "column", "footing"].map(shown.element)), shown.total);
  for (const view of ["A", "B"])
    for (const element of ["slab", "beam", "tie_beam", "column", "footing"]) {
      const on = lines.filter((l) => l.view === view && l.element === element);
      const groups = markGroups(on);
      assert.equal(sum(groups.map((g) => shown.of(g.members.flatMap((m) => m.lines)))), shown.of(on));
      for (const m of groups.flatMap((g) => g.members)) {
        assert.equal(sum(m.lines.map((l) => shown.of([l]))), shown.of(m.lines));
        assert.ok(Math.abs(shown.of(m.lines) - m.lines.reduce((a, l) => a + l.kg, 0)) < 0.02);
      }
    }
});

describe("the drawings beside the quantities", () => {
  const line = (x) => ({ id: "a", rule: "BEAM-BOTTOM", element: "beam", sheet: "S1", page: 1, view: "v1", mark: "B1", evidence: "B1, 4.00 m: 2T16", floor: "first", status: "read", at: [10, 10, 20, 14], times: 1, kg: 5, ...x });
  const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const plan = (x) => ({ file: "a.pdf", sheet: "S1", page: 1, view: "v1", title: "First floor", clip: [0, 0, 100, 100], images: [{ src: "x", clip: [0, 0, 100, 100] }], shapes: [], ...x });

  it("no steel line is out of reach, also without a picture of its plan", () => {
    const sheet = plan({ view: "", shapes: [] });
    const lines = [line({}), line({ id: "b", view: null }), line({ id: "c", view: "v9" }), line({ id: "d", sheet: "S7" }), line({ id: "e", element: "other" })];
    const all = allDrawings([plan({}), sheet], { lines });
    assert.deepEqual(all.map((d) => [d.sheet, d.view, d.images.length]), [["S1", "v1", 1], ["S1", "", 1], ["S7", "v1", 0]]);
    const shown = all.flatMap((d) => elementsOf(d, all, { lines }).flatMap((e) => e.lines.map((l) => l.id)));
    assert.deepEqual(shown.sort(), ["a", "b", "c", "d"], "each line once, and steel of the sections only in the list of what is missing");
  });

  it("has a tab for every element that is drawn or counted there, and for no other", () => {
    const d = plan({ shapes: [{ element: "column", points: square(0, 0, 5) }], rows: [{ element: "slab", title: "Slab", concrete_m3: 3, steel_kg: 0, basis: "" }] });
    const on = elementsOf(d, [d], { lines: [line({})] });
    assert.deepEqual(on.map((e) => [e.element, e.counted]), [["column", false], ["beam", true], ["slab", true]]);
  });

  it("gives the concrete of a plan by mark, and names what has no height", () => {
    const e = (x) => ({ pageIndex: 0, viewId: "v1", polygonId: "p", elementType: "column", tag: "C1", volumeM3: 2, included: true, count: 3, ...x });
    const block = { files: [{ fileName: "a.pdf", draft: { pages: [{ pageIndex: 0, pageNumber: 1, elements: [{ polygonId: "h", include: true }] }] }, elements: [e({}), e({ count: 1 }), e({ polygonId: "h", tag: "C2", included: false, needs: "height", volumeM3: 0, count: undefined }), e({ viewId: "v2" }), e({ polygonId: "code:tie_beam:0", elementType: "beam", tag: "TB1" })] }] };
    const d = plan({});
    const on = elementsOf(d, [d], null, block);
    assert.deepEqual(on.map((x) => x.element), ["tie_beam", "column"]);
    assert.deepEqual(on[1].concrete, [{ key: "C1|", mark: "C1", count: 4, volumeM3: 4 }, { key: "C2|height", mark: "C2", count: 1, volumeM3: 0, needs: "height" }]);
  });

  it("joins the bars of one beam, the members of one mark, and a mark with its shape", () => {
    const lines = [line({}), line({ id: "b", rule: "BEAM-LINK", role: "link" }), line({ id: "c", at: [50, 50, 60, 54] }), line({ id: "m", rule: "MESH", element: "slab", mark: "", evidence: "general mesh: T12-200 both ways" })];
    const [b1] = markGroups(lines.filter((l) => l.element === "beam"));
    assert.deepEqual([b1.mark, b1.count, b1.members.map((m) => m.lines.length)], ["B1", 2, [2, 1]]);
    assert.equal(markGroups(lines.filter((l) => l.element === "slab"))[0].kind, "mesh");
    assert.equal(markGroups([line({ element: "column", times: 12 })])[0].count, 12, "a column mark stands for all its places");
    const beam = { element: "beam", points: square(30, 30, 8), at: [10, 10, 20, 14] };
    const big = { element: "footing", points: square(0, 0, 90) };
    assert.equal(shapeAt([big, beam], [10, 10, 20, 14]), beam, "the mark is printed beside the beam");
    assert.equal(shapeAt([big, beam], [32, 32, 34, 34]), beam, "the smallest one around it");
    assert.equal(shapeAt([{ element: "slab", points: square(0, 0, 90) }], [32, 32, 34, 34]), undefined);
  });
});

describe("names of the drawings", () => {
  const plan = (over) => ({ file: "a.pdf", sheet: "a", page: 1, view: "", title: "", shapes: [], ...over });
  const shown = (list) => drawingNames(list).map((d) => [d.title ?? `${d.number.of} ${d.number.n}`, d.sheet ?? d.page]);
  it("never gives two drawings the same name", () => {
    assert.deepEqual(shown([plan({ view: "V1" }), plan({ view: "V2" })]), [["drawing 1", null], ["drawing 2", null]]);
    assert.deepEqual(shown([plan({}), plan({ page: 2, title: "Roof" })]), [["sheet 1", null], ["Roof", 2]]);
    assert.deepEqual(shown([plan({ title: "Roof" }), plan({ file: "b.pdf", sheet: "b" })]), [["Roof", "a"], ["b", null]]);
  });
  it("opens the first one that shows much", () => {
    const of = (...counts) => counts.map((n) => ({ shapes: Array(n).fill({}) }));
    assert.deepEqual([firstDrawing(of(1, 4, 154, 185)), firstDrawing(of(89, 24, 54)), firstDrawing([]), firstDrawing(of(0, 0))], [2, 0, 0, 0]);
  });
});

describe("the texts", () => {
  it("have every Arabic number form, or one that fits all", async () => {
    const { readFileSync } = await import("node:fs");
    const flat = (o, at = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [at + k] : flat(v, `${at}${k}.`)));
    for (const file of ["dashboard", "page", "common", "auth"]) {
      const keys = (lang) => flat(JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}/${file}.json`, import.meta.url))));
      const base = (k) => k.replace(/_(zero|one|two|few|many|other)$/, "");
      const ar = new Set(keys("ar"));
      const plurals = new Set(keys("en").filter((k) => k.endsWith("_other")).map(base));
      assert.deepEqual([...plurals].filter((k) => !ar.has(k) && !["few", "many", "other"].every((f) => ar.has(`${k}_${f}`))), [], file);
      for (const lang of ["ar", "de", "fr"]) assert.deepEqual([...new Set(keys(lang).map(base))].sort(), [...new Set(keys("en").map(base))].sort(), `${lang} ${file}`);
    }
  });
});

describe("links a visitor made", () => {
  it("are kept in the browser until their time is over", async () => {
    const { readLinks } = await import("../src/Pages/Demo/keptLinks.ts");
    const link = (id, days) => ({ id, label: "", createdAt: "", expiresAt: new Date(Date.now() + days * 864e5).toISOString(), answers: 0, stopKey: "k" });
    const box = new Map([["meterz-demo-links", JSON.stringify([link("a", 3), link("b", -1)])]]);
    globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
    assert.deepEqual(readLinks().map((l) => l.id), ["a"]);
    box.set("meterz-demo-links", "broken");
    assert.deepEqual(readLinks(), []);
  });
});

describe("takeoffs found again", async () => {
  const { readJobs, rememberJob } = await import(`${feature}/store/rememberedJobs.ts`);
  const { kindOfJob } = await import(`${feature}/store/progress.ts`);
  it("knows what older pages kept: the id of a PDF takeoff", () => {
    assert.deepEqual([readJobs(null), readJobs("abc"), readJobs("{broken"), readJobs('{"cad":"x"}')], [{}, { pdf: "abc" }, {}, { cad: "x" }]);
  });
  it("remembers one of each kind and forgets each for itself", () => {
    const kept = new Map();
    globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
    rememberJob("k", "pdf", "1");
    rememberJob("k", "cad", "2");
    assert.deepEqual(readJobs(kept.get("k")), { pdf: "1", cad: "2" });
    rememberJob("k", "pdf", null);
    assert.deepEqual(readJobs(kept.get("k")), { cad: "2" });
    rememberJob("k", "cad", null);
    assert.equal(kept.size, 0);
  });
  it("goes on with DWG files and models without a made-up percentage", () => {
    const job = { kind: "cad-takeoff", createdAt: new Date(1000).toISOString(), progress: { stage: "measure", percent: 1, files: [] } };
    const p = resumeProgress(job, 60_000);
    assert.deepEqual([kindOfJob(job), p.kind, p.stage, p.percent, p.startedAt], ["cad", "cad", "measure", null, 1000]);
    assert.equal(jobProgress(p, { progress: { stage: "done", percent: 100 } }).stage, "measure");
  });
});

describe("progress of a takeoff", () => {
  const job = (stage, percent, step) => ({ createdAt: "2027-01-01T10:00:00Z", progress: { stage, percent, step, message: "", files: [] } });
  it("goes from sending to reading, and only forward", () => {
    let p = startProgress("pdf", 0);
    p = uploadProgress(p, 1);
    assert.deepEqual([p.stage, p.percent], ["upload", 5]);
    const seen = [job("queued", 0), job("extract", 10), job("sheets", 20, { done: 1, total: 3 }), job("sheets", 12, { done: 2, total: 3 }), job("views", 70), job("links", 75), job("done", 100)].map((j) => (p = jobProgress(p, j)));
    assert.deepEqual(seen.map((x) => x.stage), ["extract", "extract", "sheets", "sheets", "views", "views", "compute"]);
    const percents = seen.map((x) => x.percent);
    assert.deepEqual(percents, [...percents].sort((a, b) => a - b));
    assert.equal(percents.at(-1), 99, "100 is the result on the screen");
    assert.deepEqual(seen[2].step, { done: 1, total: 3 });
    assert.equal(seen[5].step, undefined, "no sheet count of a stage that is over");
  });
  it("shows the steel as soon as it is known, and keeps it", () => {
    const steel = { kg: 17956.85, partial: true, allowanceKg: 1233 };
    const early = job("sheets", 20);
    early.progress.steel = steel;
    const p = jobProgress(startProgress("pdf", 0), early);
    assert.deepEqual(p.steel, steel);
    assert.deepEqual(jobProgress(p, job("views", 60)).steel, steel);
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

describe("what is not in the BOQ", () => {
  it("adds missing concrete to what the server found, names nothing twice and keeps the standing remarks last", () => {
    const steel = { of: "steel", element: "Beams", what: "no bars" };
    const always = { of: "always", element: "Laps", what: "not included" };
    const found = missingOf({ missing: [always, steel, { of: "concrete", element: "Columns", what: "2 of 9" }], steel: { lines: [{ element: "column" }, { element: "stair" }] }, mergedBoq: { items: [] } }, { files: [{ fileName: "a.pdf", elements: [{ elementType: "slab", included: true, volumeM3: 5 }], pageScales: [], warnings: [], draft: { pages: [] } }] });
    assert.deepEqual(found.map((m) => [m.of, m.element]), [["steel", "Beams"], ["concrete", "Columns"], ["concrete", "Stairs"], ["always", "Laps"]]);
  });
  it("is empty when nothing is missing", () => assert.deepEqual(missingOf({ mergedBoq: { items: [] } }), []));
});

describe("the steel on the quantities page", () => {
  const item = (description, quantity, unit = "tonnes", x = {}) => ({ item_no: description, description, quantity, unit, notes: "", ...x });
  const result = (items, t) => ({ mergedBoq: { items }, totalSteel: { weight_tonnes: t, length_m: 0 } });
  const allowance = item("Allowance: reinforcement steel the drawings do not fully describe (not in the steel total)", 1.2, "tonnes", { allowance: true });
  it("adds up to what was counted, and never with the allowance", () => {
    const rows = steelRows(result([item("Slab concrete", 120, "m³"), item("Reinforcement steel: slabs (partial)", 8.358), item("Reinforcement steel: beams (partial)", 9.599), allowance], 17.957));
    assert.deepEqual(rows.map((r) => r.item.quantity), [8.358, 9.599]);
    assert.equal(sum(rows.map((r) => r.t)), 17.96);
    assert.equal(sum(rows.map((r) => r.share)), 100);
  });
  it("shows a provisional rate beside the total, not in it", () => {
    const rows = steelRows(result([item("Reinforcement steel: slabs", 5), item("Reinforcement steel to columns (PROVISIONAL)", 2)], 5));
    assert.deepEqual(rows.map((r) => [r.t, r.share]), [[5, 100], [2, null]]);
  });
  it("turns the tons of imperial drawings into tonnes", () => assert.deepEqual(steelRows(result([item("Reinforcement steel: slabs", 11.02, "tons")], 10)).map((r) => r.t), [10]));
  it("gives the exact weight only when it is the whole of the total", () => {
    assert.equal(countedKg({ totalSteel: { weight_tonnes: 17.96 }, steel: { total_kg: 17956.85 } }), 17956.85);
    assert.equal(countedKg({ totalSteel: { weight_tonnes: 20 }, steel: { total_kg: 17956.85 } }), null, "other steel is in the total too");
    assert.equal(countedKg({ totalSteel: { weight_tonnes: 5.25 } }), null);
    assert.equal(countedKg({ totalSteel: { weight_tonnes: 3.1 }, rebarSchedules: { total_kg: 3101.2 } }), 3101.2);
  });
  it("keeps a rough weight rough", () => {
    assert.deepEqual([1233, 1.233, 0.0817, 14.6].map(roughly), [1200, 1.2, 0.082, 15]);
    assert.deepEqual([1.233, 0.3, 14.6].map(roughDigits), [1, 2, 0]);
  });
  it("knows how much is only a rate, also when nothing was counted", () => {
    const rate = item("Reinforcement in columns — PROVISIONAL", 7);
    assert.equal(provisionalT(result([item("Reinforcement steel: slabs", 5), rate], 5)), 7);
    assert.equal(provisionalT(result([rate], 0)), 7);
    assert.equal(provisionalT(result([item("Reinforcement steel: slabs", 5), allowance], 5)), 0, "the allowance is another thing");
  });
  it("names the pages that were not read, and the file only when there are several", () => {
    const limited = { sheets: 2, plans: 0, where: [{ fileName: "a.pdf", page: 4 }, { fileName: "a.pdf", page: 7 }] };
    assert.equal(notReadWhere({ limited, fileResults: [{}] }), "4, 7");
    assert.equal(notReadWhere({ limited: { ...limited, where: [...limited.where, { fileName: "b.pdf", page: 1 }] }, fileResults: [{}, {}] }), "a.pdf: 4, 7; b.pdf: 1");
    assert.equal(notReadWhere({ limited: { sheets: 2, plans: 0 }, fileResults: [{}] }), "", "older results do not know them");
  });
  it("is partial concrete when a member is missing from the figure", () => {
    const few = { concreteMissing: [{ element: "tie_beam", count: 1, of: 20, reason: "x" }] };
    assert.equal(concreteState({ steel: few, mergedBoq: { items: [] } })?.partial, true);
  });
  it("counts what the AI did not read, whatever was uploaded", () => {
    assert.equal(notRead({}), 0);
    assert.equal(notRead({ limited: { sheets: 2, plans: 1 } }), 3);
    assert.equal(notRead({ hybrid: { viewsSkipped: 4 } }), 4);
    assert.equal(concreteState({ limited: { sheets: 0, plans: 1 } }).partial, true, "concrete with an unread plan is never complete");
  });
});

it("the parts of the total leave out the empty ones, and older results have none", () => {
  assert.deepEqual(basisRows({ basis_kg: { printed: 2, measured: 0, printed_unconfirmed: 1, measured_unconfirmed: 3 } }), [{ key: "printed", kg: 2 }, { key: "printed_unconfirmed", kg: 1 }, { key: "measured_unconfirmed", kg: 3 }]);
  assert.equal(basisRows({}), null);
});

describe("steel that is only assumed", () => {
  const line = (id, rule, status, kg) => ({ id, rule, element: "beam", sheet: "s", page: 1, view: "A", mark: "B1", evidence: "B1: 2T16", floor: "first", status, at: [0, 0, 1, 1], times: 1, kg });
  const steel = { lines: [line("a", "BEAM-BOTTOM", "read", 100.004), line("b", "STEP-SIDE", "assumed", 30.126), line("c", "STEP-LINK", "assumed", 9.877), line("d", "BEAM-COMMON", "open", 0)], total_kg: 100.004, assumed_kg: 40.003 };
  it("is in no sum of counted steel, and its rows add up to its own sum", () => {
    const shown = shownKg(steel);
    assert.deepEqual([shown.total, shown.element("beam"), shown.of(steel.lines)], [100, 100, 100]);
    assert.equal(shown.assumed(steel.lines), 40);
    assert.equal(sum(steel.lines.filter((l) => l.status === "assumed").map((l) => shown.assumed([l]))), 40);
  });
  it("is known by its kind", () => {
    const steps = { mesh: ["MESH", "SLAB-TOP"], additional: ["ADD-DRAWN", "ADD-PART", "STAIR", "STARTER"], beams: ["BEAM-COMMON", "STEP-LINK", "STEP-SIDE", "SIDE-SLAB", "SHORT-PIECE"], columns: ["COLUMN-INNER"] };
    for (const [step, rules] of Object.entries(steps)) for (const rule of rules) assert.equal(stepOf({ rule, element: rule === "COLUMN-INNER" ? "column" : "slab" }), step, rule);
  });
});

it("one row the software measured can stand for several members", () => {
  const e = (x) => ({ included: true, volumeM3: 1, elementType: "column", viewId: "v", pageIndex: 0, netAreaM2: 1, ...x });
  const block = { files: [{ fileName: "a.pdf", elements: [e({ byCode: true, count: 12 }), e({ elementType: "raft" })] }] };
  assert.deepEqual(byCode(block), { code: 12, all: 13 });
});

describe("files of an upload", () => {
  const MB = 1024 * 1024;
  const file = (name, mb = 1) => ({ name, size: mb * MB });
  const limits = { maxFiles: 30, maxPdfs: 2, maxPdfMB: 50 };
  const add = (staged, files, l = limits) => {
    const { added, problems } = acceptFiles(staged, files, l);
    return [added.map((f) => f.name), problems.map((p) => p.code)];
  };
  it("takes PDF drawings and DWG files or models together", () => {
    const { added } = acceptFiles([], [file("a.pdf"), file("b.dwg"), file("c.ifc", 400), file("bars.xlsx")], limits);
    assert.deepEqual(byKind(added).map((g) => [g.kind, g.files.map((f) => f.name)]), [["pdf", ["a.pdf"]], ["cad", ["b.dwg", "c.ifc", "bars.xlsx"]]]);
    assert.deepEqual(byKind([file("b.dwg")]).map((g) => g.kind), ["cad"]);
  });
  it("says why a file is not taken", () => {
    assert.deepEqual(add([file("a.pdf")], [file("a.pdf"), file("x.docx"), file("big.pdf", 51), file("b.pdf"), file("c.pdf"), file("d.pdf")]), [["b.pdf"], ["duplicate", "fileType", "fileSize", "tooManyPdfs"]]);
    assert.deepEqual(add([], [file("a.dwg", 90), file("b.dwg", 90), file("c.dwg", 30)], { maxFiles: 10, maxTotalMB: 200 }), [["a.dwg", "b.dwg"], ["uploadTooLarge"]]);
    assert.deepEqual(add([file("a.dwg")], [file("b.dwg"), file("c.dwg")], { maxFiles: 2 }), [["b.dwg"], ["tooManyFiles"]]);
  });
  it("counts bar schedules apart where the limits say so", () => {
    const sheets = (n) => Array.from({ length: n }, (_, i) => file(`bars ${i}.xlsx`));
    const demo = { maxFiles: 2, maxSchedules: 3 };
    assert.deepEqual(add([file("model.rvt", 190)], sheets(3), demo)[1], []);
    assert.deepEqual(add(sheets(3), [file("a.dwg"), file("b.dwg"), file("c.dwg")], demo), [["a.dwg", "b.dwg"], ["tooManyFiles"]]);
    assert.deepEqual(add([], sheets(4), demo)[1], ["tooManySchedules"]);
    assert.deepEqual(add([], sheets(3), { maxFiles: 2 })[1], ["tooManyFiles"]);
    assert.deepEqual(add([], [file("set.zip", 190)], {}), [["set.zip"], []]);
  });
  it("keeps a ZIP apart from other DWG files, never from PDF drawings", () => {
    assert.deepEqual(add([file("a.pdf")], [file("set.zip")]), [["set.zip"], []]);
    assert.deepEqual(add([file("set.zip")], [file("a.dwg"), file("b.dwg"), file("a.pdf")]), [["a.pdf"], ["zipAlone"]]);
    assert.deepEqual(add([file("a.dwg")], [file("set.zip")]), [[], ["zipAlone"]]);
  });
});

it("names a project after its drawings", () => {
  const named = (...names) => projectNameFrom(names);
  assert.equal(named("Villa_12 foundations.pdf"), "Villa 12 foundations");
  assert.equal(named("Villa 12 - S101.pdf", "Villa 12 - S102.pdf"), "Villa 12");
  assert.equal(named("S101.pdf", "S102.pdf", "S601.pdf"), "S101 + 2");
  assert.equal(named("لوحة الأساسات.pdf", "لوحة الأعمدة.pdf"), "لوحة");
  assert.equal(named(), "");
  assert.ok(named(`${"long ".repeat(40)}.pdf`).length <= 80);
  assert.ok(named(`${"long".repeat(40)}.pdf`, "b.pdf").length <= 80);
});

it("shows one result of an upload with two, and never adds them", () => {
  const result = (m3) => ({ aggregatedResult: { totalConcrete: { volume_m3: m3 } }, pdfTakeoff: null, drawings: [] });
  const data = { ...getBulkUploadInitialState(), results: { pdf: result(10), cad: result(7) } };
  assert.equal(withShown(data).currentStep, "stage");
  assert.equal(withShown({ ...data, shown: "pdf" }).aggregatedResult.totalConcrete.volume_m3, 10);
  assert.equal(withShown({ ...data, shown: "cad" }).aggregatedResult.totalConcrete.volume_m3, 7);
});

it("keeps a demo takeoff for the first project, once and for a day", () => {
  const box = new Map();
  globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
  const items = [{ item_no: "C-1", description: "Concrete", quantity: 3, unit: "m³", notes: "" }];
  keepResult({ mergedBoq: { items }, totalConcrete: { volume_m3: 3, weight_tonnes: 7.2, area_m2: 0 }, totalSteel: { length_m: 0, weight_tonnes: 0 }, fileResults: [{ fileName: "Villa 12.pdf" }] });
  const { kept, back } = takeKeptResult();
  assert.deepEqual([kept.name, kept.boq.items, kept.boq.sourceFiles], ["Villa 12", items, ["Villa 12.pdf"]]);
  assert.equal(takeKeptResult(), null);
  back();
  assert.equal(takeKeptResult().kept.name, "Villa 12");
  box.set("meterz-demo-result", JSON.stringify({ ...kept, at: Date.now() - 25 * 3600e3 }));
  assert.equal(takeKeptResult(), null);
});

describe("a takeoff behind a link", () => {
  const line = (over) => ({ id: "x", rule: "COLUMN-BAR", status: "read", kg: 10, evidence: "8T16", working: "8 x 3 m x 1.58", at: [1, 2, 3, 4], ...over });
  const result = {
    totalSteel: { weight_tonnes: 1.5, length_m: 9 },
    totalConcrete: { volume_m3: 20 },
    mergedBoq: { items: [{ item_no: "1", description: "Columns", quantity: 1.5, unit: "t", notes: "private note", rate: 5 }] },
    fileResults: [{ fileName: "client tower.pdf" }, { fileName: "client tower.pdf" }],
    steel: {
      partial: true, total_kg: 1500, unconfirmed_kg: 30, assumed_kg: 7, by_dia: { 16: 1500 },
      lines: [line({}), line({ kg: 20, evidence: "10T20" }), line({ kg: 7, status: "assumed", rests: "STOREY-EVEN" }), line({ kg: 0, status: "open" })],
      open: [], allowance: { kg: 90, items: [{ element: "beam", what: "main", reason: "bars drawn in the sections of client tower.pdf", check: "sections", count: 2, kg: null }] },
    },
  };
  it("carries the numbers and the weight of each rule", () => {
    const shared = sharedResultOf(result, null, { files: false, examples: false });
    assert.deepEqual([shared.steelT, shared.concreteM3, shared.partial, shared.steel.assumed_kg, shared.steel.allowance_kg], [1.5, 20, true, 7, 90]);
    assert.deepEqual(shared.rules, [
      { id: "COLUMN-BAR", counted: 30, assumed: 7, lines: 3 },
      { id: "STOREY-EVEN", counted: 0, assumed: 7, lines: 1 },
    ]);
  });
  it("names no file and shows no bar or note of the drawing unless chosen", () => {
    const text = JSON.stringify(sharedResultOf(result, null, { files: false, examples: false }));
    for (const gone of ["client tower", "private note", "8T16", "10T20", "working", '"at"', "rate"]) assert.ok(!text.includes(gone), gone);
    const chosen = sharedResultOf(result, null, { files: true, examples: true });
    assert.deepEqual(chosen.files, ["client tower.pdf"]);
    assert.equal(chosen.rules[0].example.note, "10T20");
    assert.ok(!JSON.stringify(chosen).includes("private note"));
  });
});

describe("the prices of a BOQ", async () => {
  const { priceFacts, priceKind } = await import("../src/Pages/Dashboard/DashboardProject/features/shared/boqPrices.ts");
  const { countryOf } = await import("../src/shared/utils/priceCountry.ts");
  const market = { material: "rebar", date: "2027-01-02" };
  const items = [
    { quantity: 2, rate: 10, amount: 20, market },
    { quantity: 3, rate: 10, amount: 30, market: { ...market, assumed: "grade" } },
    { quantity: 1, rate: 5, amount: 5 },
    { quantity: 9 },
    { quantity: 1, allowance: true },
  ];
  it("names each line: market, assumed, own, without a price", () => {
    assert.deepEqual(items.map(priceKind), ["market", "grade", "own", "none", "allowance"]);
  });
  it("counts the assumed part and leaves the allowance out", () => {
    assert.deepEqual(priceFacts(items), { lines: 4, priced: 3, total: 55, assumed: 30, own: true });
    assert.equal(priceFacts(items.slice(0, 2)).own, false);
  });
  it("starts with a country it has prices for", () => {
    assert.equal(countryOf(["xx-XX", "de-DE", "ar-EG"]), "DE");
    assert.equal(countryOf(["en"]), undefined);
  });
});

describe("the time saver", async () => {
  const { compare, squareHours, STANDARD, PRESETS } = await import("../src/components/shared/TimeSaver/timeSaver.ts");
  it("counts reading and checking with Meterz, not only by hand", () => {
    // 12 drawings of 40 elements at 2 minutes: 16 h. 12 × (2 + 15) minutes: 3.4 h
    const r = compare(STANDARD);
    assert.equal(r.byHand, 16);
    assert.equal(Number(r.withMeterz.toFixed(6)), 3.4);
    assert.equal(Number(r.money.toFixed(6)), 378);
  });
  it("never shows a saving that is not there", () => {
    assert.equal(compare({ ...STANDARD, elements: 5, minutesPerElement: 1 }).saved, 0);
    assert.ok(Object.values(PRESETS).every((p) => compare({ ...STANDARD, ...p }).saved > 0));
  });
  it("draws working days when there are too many hours", () => {
    assert.deepEqual([squareHours(16), squareHours(96), squareHours(200)], [1, 1, 8]);
  });
});

it("shows a small share as less than one percent, never as nothing", async () => {
  const { percentOf } = await import("../src/shared/utils/percentOf.ts");
  assert.deepEqual([percentOf(1, 1000), percentOf(0, 10), percentOf(5, 10), percentOf(1, 0)], ["\u200e<1", "0", "50", "0"]);
});
