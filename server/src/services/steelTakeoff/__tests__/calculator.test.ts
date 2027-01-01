import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { claimOf, computeLine, computeSteel, kgPerMetre, linkPerimeter } from "../calculator";
import type { BarRecord, Measure } from "../records";
import { DEFAULT_SETTINGS, RULES, type RuleId } from "../rulebook";
import { renderRulesDoc } from "../rulesDoc";
import { buildWorkbook, renderText } from "../report";

let n = 0;
const rec = (rule: RuleId, dia_mm: number, measure: Measure | null, x: Partial<BarRecord> = {}): BarRecord => ({
  id: `r${++n}`, rule, sheet: "S", floor: "Floor", element: "slab", mark: "", role: "additional", dia_mm, measure, times: 1, status: "read", reason: "", evidence: "", ...x,
});
const spread = (spacing_mm: number, length_mm: number, width_mm: number): Measure => ({ kind: "spread", spacing_mm, length_mm, width_mm });
const total = (rs: BarRecord[], settings = {}) => computeSteel(rs, { settings }).total_kg;

// [diameter, spacing, length, width] of the additional bars of two floors, numbers only
const ROOF: [number, number, number, number][] = JSON.parse(fs.readFileSync(path.join(__dirname, "sets.json"), "utf8")).a;
const FIRST: [number, number, number, number][] = JSON.parse(fs.readFileSync(path.join(__dirname, "sets.json"), "utf8")).b;

describe("bar weights", () => {
  it("gives the bar tables to three figures", () => {
    expect([8, 10, 12, 16, 18].map((d) => kgPerMetre(d))).toEqual([0.395, 0.617, 0.888, 1.58, 2]);
  });
  it("can use the plain formula", () => expect(kgPerMetre(12, "formula")).toBeCloseTo(144 / 162.2, 12));
  it("refuses a diameter of 0", () => expect(() => kgPerMetre(0)).toThrow());
});

describe("slab mesh", () => {
  const area = (area_m2: number, spacing_mm: number): Measure => ({ kind: "area", area_m2, spacing_mm, directions: 2 });
  it("is 15.05 kg per m² for T12-200 bottom and T10-200 top", () => {
    expect(total([rec("MESH", 12, area(1, 200)), rec("MESH", 10, area(1, 200))])).toBeCloseTo(15.05, 10);
  });
  it("is 2,558.50 kg for 170 m²", () => {
    expect(total([rec("MESH", 12, area(170, 200)), rec("MESH", 10, area(170, 200))])).toBeCloseTo(2558.5, 8);
  });
});

describe("additional bars", () => {
  it("adds up 19 sets to 491.24 kg", () => {
    expect(ROOF).toHaveLength(19);
    expect(total(ROOF.map(([d, s, l, w]) => rec("ADD-SET", d, spread(s, l, w))))).toBeCloseTo(491.24, 2);
  });
  it("adds up 35 sets to 1,630.32 kg", () => {
    expect(FIRST).toHaveLength(35);
    expect(total(FIRST.map(([d, s, l, w]) => rec("ADD-SET", d, spread(s, l, w))))).toBeCloseTo(1630.32, 2);
  });
  it("counts whole bars plus one when that is chosen", () => {
    const r = [rec("ADD-SET", 12, spread(200, 1000, 2400))];
    expect(total(r)).toBeCloseTo(12 * 0.888, 10);
    expect(total(r, { barCount: "round_up_plus_one" })).toBeCloseTo(13 * 0.888, 10);
  });
});

describe("beam", () => {
  const count = (c: number, length_m: number): Measure => ({ kind: "count", count: c, length_m });
  it("gives the handbook's 38.74 kg for a 2.40 m beam of 250×600", () => {
    const perimeter_m = linkPerimeter(250, 600, DEFAULT_SETTINGS);
    expect(perimeter_m).toBeCloseTo(1.7, 12);
    const rs = [
      rec("BEAM-BOTTOM", 16, count(2, 2.4)),
      rec("BEAM-TOP", 16, count(2, 4.4)),
      rec("BEAM-HANGER", 16, count(2, 2.4)),
      rec("BEAM-LINK", 8, { kind: "links", perimeter_m, run_m: 2.4, spacing_mm: 150 }),
    ];
    // the handbook counts 150 mm as 6 whole stirrups per metre
    const r = computeSteel(rs, { settings: { linkCount: "whole_per_metre" } });
    expect(r.lines.map((l) => Number(l.kg.toFixed(4)))).toEqual([7.584, 13.904, 7.584, 9.6696]);
    expect(r.total_kg).toBeCloseTo(38.7416, 4);
  });
  it("can take the cover off the stirrup and add its hooks", () => {
    expect(linkPerimeter(250, 600, { ...DEFAULT_SETTINGS, linkSize: "cover_and_hooks" })).toBeCloseTo(1.7, 10);
    expect(linkPerimeter(250, 600, { ...DEFAULT_SETTINGS, linkSize: "cover_and_hooks", linkHooks_mm: 0 })).toBeCloseTo(1.5, 10);
  });
});

describe("what the total rests on", () => {
  const rs = () => [
    rec("ADD-SET", 12, spread(200, 2400, 3000)),
    rec("ADD-SET", 12, spread(200, 1000, 3000), { status: "estimated" }),
    rec("FOOTING", 16, spread(150, 1800, 2000), { element: "footing" }),
    rec("TIE-BEAM", 16, { kind: "count", count: 4, length_m: 5.37 }, { element: "tie_beam", status: "estimated" }),
    rec("BEAM-LINK", 8, null, { status: "open", reason: "shape not known", element: "beam", role: "link" }),
  ];
  it("is four parts that add up to it, while the two older figures overlap", () => {
    const r = computeSteel(rs());
    const b = r.basis_kg;
    expect(Object.values(b).every((v) => v > 0)).toBe(true);
    expect(b.printed + b.measured + b.printed_unconfirmed + b.measured_unconfirmed).toBeCloseTo(r.total_kg, 10);
    expect(b.measured + b.measured_unconfirmed).toBeCloseTo(r.estimated_kg, 10);
    expect(b.printed_unconfirmed + b.measured_unconfirmed).toBeCloseTo(r.unconfirmed_kg, 10);
  });
  it("has nothing in the unconfirmed parts once every rule is confirmed", () => {
    const b = computeSteel(rs(), { rules: RULES.map((x) => ({ ...x, confirmed: true })) }).basis_kg;
    expect([b.printed_unconfirmed, b.measured_unconfirmed]).toEqual([0, 0]);
  });
});

describe("open lines and the partial label", () => {
  const good = () => rec("ADD-SET", 12, spread(200, 2400, 3000));
  const open = (x: Partial<BarRecord> = {}) => rec("BEAM-LINK", 8, null, { status: "open", reason: "shape not known", element: "beam", role: "link", ...x });

  it("says partial and lists what is missing while anything is open", () => {
    const r = computeSteel([good(), open(), open()]);
    expect(r.partial).toBe(true);
    expect(r.label).toMatch(/partial/);
    expect(r.open).toEqual([expect.objectContaining({ count: 2, reason: "shape not known" })]);
    expect(r.total_kg).toBeCloseTo(15 * 2.4 * 0.888, 10);
  });
  it("cannot be hidden by a setting, a reference total or an output", () => {
    const r = computeSteel([good(), open()], { settings: { partial: false, hidePartial: true } as never, reference: { total_kg: 32, source: "client" } });
    expect(r.partial).toBe(true);
    expect(r.label).toMatch(/partial/);
    expect(r.claim.accurate).toBe(false);
    const t = { ...r, decisions: [], allowance: { kg: 500, items: [] }, compared: [], unread: [], remarks: [], concrete: [], concreteGaps: [], repeated: [] };
    expect(renderText(t).split("\n")[0]).toMatch(/partial/);
    expect(renderText(t)).toMatch(/Allowance.*not in the total: 500 kg/);
    expect(String(buildWorkbook(t).getWorksheet("Summary")?.getCell("A1").value)).toMatch(/partial/);
  });
  it("keeps the weight of a rule that fills a gap out of the total, and says partial, until the rule is confirmed", () => {
    const filled = rec("ADD-DRAWN", 12, spread(200, 1500, 3000), { status: "estimated" });
    const r = computeSteel([good(), filled]);
    const kg = 15 * 1.5 * 0.888;
    expect(r.total_kg).toBeCloseTo(15 * 2.4 * 0.888, 10);
    expect(r.assumed_kg).toBeCloseTo(kg, 10);
    expect(r).toMatchObject({ partial: true, open: [], assumed: [{ rule: "ADD-DRAWN", count: 1 }] });
    expect(r.label).toMatch(/partial: .*assumed/);
    expect(r.claim.accurate).toBe(false);
    for (const split of [r.by_element, r.by_floor]) expect(Object.values(split).reduce((a, b) => a + b, 0)).toBeCloseTo(r.total_kg, 10);
    const t = { ...r, decisions: [], allowance: { kg: null, items: [] }, compared: [], unread: [], remarks: [], concrete: [], concreteGaps: [], repeated: [] };
    expect(renderText(t)).toMatch(/ASSUMED, by rules awaiting confirmation and not in the total: 19\.98 kg/);
    const wb = buildWorkbook(t);
    expect([wb.getWorksheet("Lines")!.rowCount, wb.getWorksheet("Assumed")!.rowCount]).toEqual([2, 2]);
    const done = computeSteel([good(), filled], { rules: RULES.map((x) => ({ ...x, confirmed: true })) });
    expect(done).toMatchObject({ partial: false, assumed_kg: 0 });
    expect(done.total_kg).toBeCloseTo(r.total_kg + kg, 10);
  });
  it("opens a line with a missing or zero number instead of counting it as 0 or NaN", () => {
    for (const m of [null, spread(0, 2400, 3000), spread(200, 2400, NaN), { kind: "count", count: 3, length_m: 0 } as Measure]) {
      const r = computeSteel([rec("ADD-SET", 12, m)]);
      expect(r.partial).toBe(true);
      expect(r.total_kg).toBe(0);
    }
    expect(computeLine(rec("ADD-SET", 0, spread(200, 2400, 3000))).status).toBe("open");
  });
  it("has no label when nothing is open", () => {
    const r = computeSteel([good()]);
    expect(r.partial).toBe(false);
    expect(r.label).not.toMatch(/partial/);
  });
  it("refuses the same record twice", () => {
    const r = good();
    expect(() => computeSteel([r, r])).toThrow(/same id/);
  });
});

describe("the claim", () => {
  const ref = { total_kg: 1000, source: "client" };
  it("is accurate only with confirmed rules, nothing open and a reference total", () => {
    const ok = computeSteel([rec("ADD-SET", 12, spread(200, 2400, 3000))]).lines;
    const column = computeSteel([rec("COLUMN-BAR", 16, { kind: "count", count: 4, length_m: 3 })]).lines;
    expect(claimOf(ok, false, ref).accurate).toBe(true);
    expect(claimOf(ok, false, null).accurate).toBe(false);
    expect(claimOf(ok, true, ref).accurate).toBe(false);
    expect(claimOf(column, false, ref).accurate).toBe(false);
    expect(claimOf(ok, false, null).text).toMatch(/Not checked against a reference total/);
  });
  it("keeps the column, footing and tie beam rules unconfirmed until they are accepted", () => {
    for (const id of ["COLUMN-BAR", "COLUMN-LINK", "FOOTING", "TIE-BEAM"]) expect(RULES.find((r) => r.id === id)?.confirmed).toBe(false);
  });
});

describe("totals", () => {
  it("multiplies identical floors, and splits by diameter, element and floor", () => {
    const r = computeSteel(
      [rec("ADD-SET", 12, spread(200, 1000, 1000), { times: 3 }), rec("COLUMN-BAR", 16, { kind: "count", count: 4, length_m: 3 }, { element: "column", floor: "Upper" })],
      { volumes: [{ element: "column", floor: "Upper", m3: 0.5 }] },
    );
    expect(r.by_dia["12"]).toBeCloseTo(3 * 5 * 0.888, 10);
    expect(r.by_element.column).toBeCloseTo(18.96, 10);
    expect(r.by_floor.Upper).toBeCloseTo(18.96, 10);
    expect(r.kg_per_m3.column).toBeCloseTo(37.92, 10);
    expect(r.total_kg).toBeCloseTo(13.32 + 18.96, 10);
  });
  it("adds laps and waste only when a percentage is set, and says what is not included", () => {
    const r = [rec("ADD-SET", 12, spread(200, 1000, 1000))];
    expect(computeSteel(r).notIncluded).toContain("laps");
    const x = computeSteel(r, { settings: { lapsAndWastePercent: 10 } });
    expect(x.total_kg).toBeCloseTo(5 * 0.888 * 1.1, 10);
    expect(x.notIncluded).not.toContain("laps");
  });
});

describe("the rules chapter of the skill", () => {
  it("is the rulebook, word for word (run yarn steel:rules after a change)", () => {
    const file = path.resolve(__dirname, "../../../../../.claude/skills/steel-takeoff/references/rules.md");
    expect(fs.readFileSync(file, "utf8")).toBe(renderRulesDoc());
  });
});
