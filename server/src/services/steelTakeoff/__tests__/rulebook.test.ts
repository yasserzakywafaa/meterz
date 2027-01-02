import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadBar, ReadView, SheetFacts } from "../facts";
import { buildWorkbook } from "../report";
import { steelFromSheets } from "../index";
import { DEFAULT_SETTINGS, PRINCIPLES, RULES, SETTING_SPECS, STANDARD_RULEBOOK, TOPICS, type RuleId, type SettingKey } from "../rulebook";
import { currentRulebook, memoryRulebookStore, readEdits, readRuleEdit, RuleChangedError, RuleEditError, saveRuleEdit, setRulebookStore, usableEdits, withEdits } from "../rulebookEdits";
import { EXAMPLES, workedExample } from "../rulebookExamples";
import { TRANSLATIONS } from "../rulebookText";
import { rulebookTexts, rulebookView } from "../rulebookView";

const NONE = { rules: {}, settings: {}, log: [] };
const admin1 = { id: "a1", name: "Test Admin" };
const admin2 = { id: "a2", name: "Second Admin" };
const bar = (text: string, dia: number, count: number | null, spacing: number | null = null): ReadBar => ({ text, dia, count, spacing, grade: "T" });

/** One deep beam and one spread of additional bars: every default has a part in them. */
const sheets: SheetFacts[] = [{
  sheet: "S1", page: 1,
  rebar: {
    shape_codes: [], notes: {},
    schedules: [{ kind: "beam", title: "", table_id: "t", bbox: [], rows: [{ mark: "B1", unread: [], bottom: [bar("2T16", 16, 2)], top_external: [bar("3T16", 16, 3)], links_ends: [bar("R8-150", 8, null, 150)], links_middle: [bar("R8-200", 8, null, 200)] }] }],
    views: [{
      view_id: "v1", title: "FIRST FLOOR PLAN", scale: null, thickness: [{ mm: 200, at: [0, 0] }], marks: { footing: [], column: [], slab: [] }, levels: [], mesh: [], counted: [], slab: null, unread: [],
      sets: [{ text: "T12-200", dia: 12, grade: "T", spacing: 200, bbox: [0, 0, 1, 1], both_faces: false, length_mm: 2000, width_mm: 2500, width_from: "arrow", stair: false }],
      beams: [{ mark: "B1", text: "B1 (250X1000)", b_mm: 250, h_mm: 1000, stepped: false, tie: false, bbox: [0, 0, 1, 1], length_clear_mm: 4000, length_centre_mm: 5000, ends: ["column", "column"], continues: [false, false] }],
    } as unknown as ReadView],
  },
}];
// one stair note and one starter note, for the defaults only their rules use
const stairs = structuredClone(sheets);
{
  const v = stairs[0].rebar.views[0];
  const [set] = v.sets;
  v.slab = { gross_m2: 50, openings_m2: 0, stairs_m2: 6, mesh_m2: 44, panels: [{ mark: "S1", area_m2: 10, bbox: [0, 0, 100, 100] }], openings: [], outline: [] };
  stairs[0].rebar.schedules[0].rows[0].top_outer = [bar("2T16", 16, 2)];
  v.scale = { ratio: 100, pt_per_mm: 0.02835 } as never;
  v.sets.push({ ...set, stair: true, length_mm: null, width_mm: null }, { ...set, starter: true, drawn_count: 6, length_mm: null, width_mm: null });
  stairs[0].rebar.schedules.push({ kind: "slab", title: "", table_id: "s", bbox: [], rows: [{ mark: "S1", unread: [], bottom: [], top: [{ text: "T10-200", grade: "T", dia: 10, spacing: 200, count: null }] }] });
}
/** counted and assumed: a default of a rule that fills a gap shows in the second sum */
const allSteel = async () => {
  const t = steelFromSheets(stairs, { rulebook: await currentRulebook() });
  return t.total_kg + t.assumed_kg;
};
const inForce = async () => steelFromSheets(sheets, { rulebook: await currentRulebook() });
const ruleUsing = (key: SettingKey) => RULES.find((r) => r.uses.includes(key))!.id;

afterEach(() => setRulebookStore(undefined));

describe("the page is generated from the rulebook", () => {
  const view = rulebookView(NONE);
  const rules = view.topics.flatMap((t) => t.rules);

  it("shows every rule once, with its own formula, inputs, defaults and source", () => {
    expect(rules.map((r) => r.id).sort()).toEqual(RULES.map((r) => r.id).sort());
    for (const r of RULES) {
      const shown = rules.find((x) => x.id === r.id)!;
      expect(shown).toMatchObject({ title: r.title, formula: r.formula, note: r.note, source: r.source, confirmed: r.confirmed });
      expect(shown.inputs.map((i) => i.key)).toEqual(r.inputs.map((i) => i.key));
      expect(shown.settings.map((s) => [s.key, s.value])).toEqual(r.uses.map((k) => [k, DEFAULT_SETTINGS[k]]));
    }
  });
  it("covers every topic asked for, and every default belongs to a rule", () => {
    expect(view.topics.map((t) => t.id)).toEqual(["notation", "ai_links", "mesh", "additional", "beams", "columns", "footings", "tie_beams", "totals", "open"]);
    for (const t of view.topics) expect(t.rules.length + t.points.length + t.notation.length, t.id).toBeGreaterThan(0);
    expect(view.topics.flatMap((t) => t.points)).toHaveLength(PRINCIPLES.length);
    expect(SETTING_SPECS.map((s) => s.key).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    for (const s of SETTING_SPECS) expect(RULES.some((r) => r.uses.includes(s.key)), s.key).toBe(true);
    expect(TOPICS).toHaveLength(view.topics.length);
  });
  it("works its examples out with the calculator", () => {
    for (const [id, x] of Object.entries(EXAMPLES)) expect(Object.keys(x!.values).sort(), id).toEqual(RULES.find((r) => r.id === id)!.inputs.map((i) => i.key).sort());
    const kg = (id: RuleId) => workedExample(id, DEFAULT_SETTINGS)!.kg;
    expect(kg("MESH")).toBeCloseTo(170 * 2 * 5 * 0.888, 9);
    expect(kg("ADD-SET")).toBeCloseTo(15 * 2.4 * 1.58, 9);
    expect(kg("BEAM-TOP")).toBeCloseTo(2 * 7 * 1.58, 9);
    expect(kg("BEAM-LINK")).toBeCloseTo(1.7 * 2.5 * 10 * 0.395, 9);
    expect(kg("BEAM-SIDE")).toBeCloseTo(2 * 2 * 5 * 0.617, 9);
    expect(kg("COPIES")).toBeCloseTo(3 * 4 * 5 * 1.58, 9);
    expect(workedExample("BEAM-TOP", { ...DEFAULT_SETTINGS, topExtension_m: 2 })!.kg).toBeCloseTo(2 * 9 * 1.58, 9);
    expect(workedExample("BEAM-SIDE", { ...DEFAULT_SETTINGS, sideBars: { ...DEFAULT_SETTINGS.sideBars, over_depth_mm: 3000 } })!.kg).toBeNull();
  });
  it("has every text in Arabic, German and French, and no translation too many", () => {
    const texts = rulebookTexts();
    expect(texts.filter((t) => !TRANSLATIONS[t]?.every(Boolean))).toEqual([]);
    expect(Object.keys(TRANSLATIONS).filter((t) => !texts.includes(t))).toEqual([]);
    const ar = rulebookView(NONE, "ar");
    expect(ar.topics.find((t) => t.id === "beams")!.title).toBe("الكمرات");
    expect(JSON.stringify(ar.topics.flatMap((t) => t.rules.map((r) => [r.title, r.formula, r.note, r.example?.working])))).not.toMatch(/bars|spacing|count|per m/);
  });
});

describe("edits", () => {
  it("without any, the rulebook counts", async () => {
    setRulebookStore(memoryRulebookStore());
    expect(await currentRulebook()).toEqual({ ...STANDARD_RULEBOOK, rules: [...RULES], confirmedAt: {} });
    expect((await inForce()).total_kg).toBe(steelFromSheets(sheets).total_kg);
  });

  // from: an edit that makes the next one count
  const changes: [SettingKey, unknown, Partial<Record<SettingKey, unknown>>?][] = [
    ["weights", "formula"], ["barCount", "round_up_plus_one"], ["linkCount", "whole_per_metre"], ["beamLength", "clear"], ["topExtension_m", 1.5],
    // 25 mm of cover takes off exactly the 200 mm of the hooks, so this one shows with another cover only
    ["linkSize", "cover_and_hooks", { cover_mm: 40 }], ["cover_mm", 40, { linkSize: "cover_and_hooks" }], ["linkHooks_mm", 100, { linkSize: "cover_and_hooks" }],
    ["closeZonePercent", 25], ["fourBranchesFrom_mm", 250], ["hangerDefault", { count: 2, dia_mm: 12 }],
    ["sideBars", { count: 2, dia_mm: 12, spacing_mm: 300, over_depth_mm: 600 }], ["lapsAndWastePercent", 5],
    ["supportReach_m", 1.5], ["stairSlopePercent", 30], ["starterDiameters", 60], ["supportShare", { inner: 40, outer: 30, cantilever: 200 }],
  ];
  it("tries every default there is", () => expect(changes.map(([k]) => k).sort()).toEqual(SETTING_SPECS.map((s) => s.key).sort()));
  it.each(changes)("an edited %s changes the calculated steel, and taking it back restores it", async (key, value, from) => {
    setRulebookStore(memoryRulebookStore());
    for (const [k, v] of Object.entries(from ?? {})) await saveRuleEdit(ruleUsing(k as SettingKey), { settings: { [k]: v } }, admin1);
    const before = await allSteel();
    await saveRuleEdit(ruleUsing(key), { settings: { [key]: value } }, admin1);
    const book = await currentRulebook();
    expect(book.settings[key]).toEqual(value);
    for (const k of [key, ...Object.keys(from ?? {})]) expect(book.edited.some((x) => x.startsWith(`${SETTING_SPECS.find((s) => s.key === k)!.label}: `)), k).toBe(true);
    expect(Math.abs((await allSteel()) - before)).toBeGreaterThan(0.01);
    await saveRuleEdit(ruleUsing(key), { settings: { [key]: null } }, admin1);
    expect(await allSteel()).toBe(before);
  });

  it("gives exactly the edited extension to the top bars", async () => {
    setRulebookStore(memoryRulebookStore());
    await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
    const top = (await inForce()).lines.find((l) => l.role === "special_top")!;
    expect(top.kg).toBeCloseTo(3 * (5 + 3) * 1.58, 10);
  });

  it("an edited confirmed mark changes what the result says, never whether it may be called accurate", async () => {
    setRulebookStore(memoryRulebookStore());
    const unconfirmed = (await inForce()).unconfirmed_kg;
    expect(unconfirmed).toBe(0);
    await saveRuleEdit("BEAM-BOTTOM", { confirmed: false }, admin1);
    const t = await inForce();
    expect(t.unconfirmed_kg).toBeCloseTo(2 * 5 * 1.58, 10);
    expect(t.claim.unconfirmedRules).toEqual(["BEAM-BOTTOM"]);
    for (const r of RULES) if (!r.confirmed) await saveRuleEdit(r.id, { confirmed: true }, admin1);
    await saveRuleEdit("BEAM-BOTTOM", { confirmed: true }, admin1);
    expect((await currentRulebook()).rules.every((r) => r.confirmed)).toBe(true);
    expect((await inForce()).claim).toMatchObject({ accurate: false, unconfirmedRules: [], text: "Follows the Meterz method with confirmed rules. Not checked against a reference total." });
  });

  it("confirming a rule that fills a gap moves its steel from the assumed sum into the total", async () => {
    setRulebookStore(memoryRulebookStore());
    const run = async () => steelFromSheets(stairs, { rulebook: await currentRulebook() });
    const before = await run();
    const stair = before.assumed.find((a) => a.rule === "STAIR")!.kg;
    expect(stair).toBeCloseTo(6 * 1.15 * 5 * 0.888, 10);
    await saveRuleEdit("STAIR", { confirmed: true }, admin1);
    const after = await run();
    expect(after.total_kg - before.total_kg).toBeCloseTo(stair, 10);
    expect(before.assumed_kg - after.assumed_kg).toBeCloseTo(stair, 10);
    expect(after.assumed.map((a) => a.rule)).not.toContain("STAIR");
  });

  it("the workbook uses the edits and lists them", async () => {
    setRulebookStore(memoryRulebookStore());
    await saveRuleEdit("TOTAL", { settings: { weights: "formula" } }, admin1);
    await saveRuleEdit("BEAM-BOTTOM", { title: "Bottom bars", confirmed: false }, admin1);
    const book = await currentRulebook();
    const wb = buildWorkbook(steelFromSheets(sheets, { rulebook: book }), book);
    const text = JSON.stringify(wb.getWorksheet("Summary")!.getSheetValues());
    expect(text).toContain("Changed in the steel rules: Weight of a bar per metre: d² / 162.2, not rounded (rulebook:");
    expect(text).toContain("Awaiting confirmation: Bottom bars");
    const row = wb.getWorksheet("Lines")!.getRow(2);
    expect(row.getCell("kgm").value).toBeCloseTo((row.getCell("dia").value as number) ** 2 / 162.2, 12);
  });

  it("remembers who and when, and tells only admins who", async () => {
    setRulebookStore(memoryRulebookStore());
    await saveRuleEdit("FOOTING", { note: "  Ask about the top bars.  ", settings: { barCount: "round_up_plus_one" } }, admin1);
    const find = (v: ReturnType<typeof rulebookView>) => v.topics.flatMap((t) => t.rules).find((r) => r.id === "FOOTING")!;
    const admin = find(rulebookView(await readEdits(), "ar", true));
    expect(admin.note).toBe("Ask about the top bars.");
    expect(admin.edited.note).toMatchObject({ by: "Test Admin", at: expect.stringMatching(/^\d{4}-/) });
    expect(admin.settings[0]).toMatchObject({ value: "round_up_plus_one", standard: "exact", edited: { by: "Test Admin" } });
    expect(admin.settings[0].alsoUsedBy).toEqual(["أسياخ إضافية موزعة على عرض", "أسياخ إضافية بلا طول مكتوب", "أسياخ الحوائط"]);
    expect(JSON.stringify(rulebookView(await readEdits(), "en", false))).not.toContain("Test Admin");
  });

  it("the rulebook's own value is not kept as an edit", () => {
    expect(readRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1 } })).toEqual({ set: {}, unset: ["settings.topExtension_m"] });
    expect(readRuleEdit("BEAM-HANGER", { settings: { hangerDefault: { dia_mm: 10, count: 2 } } }).unset).toEqual(["settings.hangerDefault"]);
  });

  it("keeps who confirmed a rule and when, also when the rulebook says so already, and the way back", async () => {
    setRulebookStore(memoryRulebookStore());
    const find = async () => rulebookView(await readEdits(), "en", true).topics.flatMap((t) => t.rules).find((r) => r.id === "FOOTING")!;
    for (const confirmed of [true, false]) {
      await saveRuleEdit("FOOTING", { confirmed }, admin1);
      expect(await find()).toMatchObject({ confirmed, edited: { confirmed: { by: "Test Admin", at: expect.stringMatching(/^\d{4}-/) } } });
    }
    expect((await currentRulebook()).edited).toEqual([]);
    expect((await currentRulebook()).confirmedAt).toEqual({});
  });

  describe("a confirmation covers the rule with its defaults", () => {
    const rule = async (id: RuleId) => rulebookView(await readEdits(), "en", true).topics.flatMap((t) => t.rules).find((r) => r.id === id)!;
    const unconfirmed = async () => (await currentRulebook()).rules.filter((r) => !r.confirmed).map((r) => r.id);
    const standard = RULES.filter((r) => !r.confirmed).map((r) => r.id);
    beforeEach(() => setRulebookStore(memoryRulebookStore()));

    it.each(changes)("a changed %s takes it back for every rule that uses it, and for no other", async (key, value) => {
      await saveRuleEdit(ruleUsing(key), { settings: { [key]: value } }, admin1);
      expect(await unconfirmed()).toEqual(RULES.filter((r) => !r.confirmed || r.uses.includes(key)).map((r) => r.id));
    });

    it("a title, a note, or saving the value it has already does not", async () => {
      await saveRuleEdit("BEAM-TOP", { title: "Top bars", note: "Other words" }, admin1);
      await saveRuleEdit("BEAM-TOP", { title: null, note: null }, admin1);
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1 } }, admin1);
      expect(await unconfirmed()).toEqual(standard);
      expect(await readEdits()).toEqual(NONE);
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      await saveRuleEdit("BEAM-TOP", { confirmed: true }, admin2);
      const before = await readEdits();
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      expect(await readEdits()).toEqual(before);
      await saveRuleEdit("BEAM-TOP", { note: "Other words" }, admin1);
      expect((await rule("BEAM-TOP")).confirmed).toBe(true);
    });

    it("confirming it again restores it, and both are kept with who and when", async () => {
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      const at = expect.stringMatching(/^\d{4}-/);
      const changed = { kind: "default", key: "topExtension_m", from: 1, to: 1.5, by: "Test Admin", at };
      expect(await rule("BEAM-TOP")).toMatchObject({ confirmed: false, reset: [changed], history: [changed] });
      await saveRuleEdit("BEAM-TOP", { confirmed: true, covers: { topExtension_m: 1.5, beamLength: "centre" } }, admin2);
      const again = { kind: "confirmed", by: "Second Admin", at };
      expect(await rule("BEAM-TOP")).toMatchObject({ confirmed: true, reset: [], history: [again, changed], edited: { confirmed: { by: "Second Admin" } } });
      expect((await currentRulebook()).confirmedAt).toEqual({ "BEAM-TOP": at });
      // the next change starts a new round, and the earlier ones stay on record
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 2 } }, admin2);
      const next = { ...changed, from: 1.5, to: 2, by: "Second Admin" };
      expect(await rule("BEAM-TOP")).toMatchObject({ confirmed: false, reset: [next], history: [next, again, changed] });
      expect((await currentRulebook()).confirmedAt).toEqual({});
      const forUsers = JSON.stringify(rulebookView(await readEdits(), "en", false));
      expect(forUsers).not.toMatch(/Test Admin|Second Admin/);
    });

    it("the old value coming back is another change, not a confirmation", async () => {
      await saveRuleEdit("BEAM-TOP", { confirmed: true }, admin1);
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: null } }, admin2);
      const r = await rule("BEAM-TOP");
      expect(r.confirmed).toBe(false);
      expect(r.reset.map((e) => e.kind === "default" && [e.from, e.to, e.by])).toEqual([[1.5, 1, "Second Admin"], [1, 1.5, "Test Admin"]]);
    });

    it("a confirmation of values the rule no longer has is refused", async () => {
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      const before = await readEdits();
      await expect(saveRuleEdit("BEAM-TOP", { confirmed: true, covers: { topExtension_m: 1, beamLength: "centre" } }, admin2)).rejects.toThrow(RuleChangedError);
      expect(await readEdits()).toEqual(before);
    });

    it("never counts for defaults it was not given for, also when both were saved at the same moment", async () => {
      const edit = (value: unknown, more = {}) => ({ value, updatedAt: new Date(), updatedBy: admin1, ...more });
      const stored = (rules: object, settings: object) => withEdits(usableEdits({ rules, settings } as never)).rules.find((r) => r.id === "BEAM-TOP")!.confirmed;
      const covers = { topExtension_m: 1, beamLength: "centre" };
      expect(stored({ "BEAM-TOP": { confirmed: edit(true, { covers }) } }, {})).toBe(true);
      expect(stored({ "BEAM-TOP": { confirmed: edit(true, { covers }) } }, { topExtension_m: edit(1.5) })).toBe(false);
      expect(stored({}, { topExtension_m: edit(1.5) })).toBe(false);
    });

    it("the result says it: claim, weight, decisions and workbook follow", async () => {
      const sure = { unconfirmed_kg: 0, claim: { unconfirmedRules: [], text: "Follows the Meterz method with confirmed rules. Not checked against a reference total." } };
      expect(await inForce()).toMatchObject(sure);
      await saveRuleEdit("BEAM-TOP", { settings: { topExtension_m: 1.5 } }, admin1);
      const t = await inForce();
      const top = t.lines.filter((l) => l.rule === "BEAM-TOP" && l.status !== "open").reduce((a, l) => a + l.kg, 0);
      expect(t.unconfirmed_kg).toBeCloseTo(top, 9);
      expect(t.claim).toMatchObject({ unconfirmedRules: ["BEAM-TOP"], text: "Follows the Meterz method. Some of its rules are awaiting confirmation." });
      expect(t.decisions.filter((d) => d.kind === "rule")).toEqual([expect.objectContaining({ rule: "BEAM-TOP", kg: expect.closeTo(top, 9) })]);
      const book = await currentRulebook();
      const summary = JSON.stringify(buildWorkbook(t, book).getWorksheet("Summary")!.getSheetValues());
      expect(summary).toContain(`Awaiting confirmation: ${RULES.find((r) => r.id === "BEAM-TOP")!.title}`);
      await saveRuleEdit("BEAM-TOP", { confirmed: true }, admin2);
      const again = await inForce();
      expect(again).toMatchObject({ ...sure, total_kg: t.total_kg, partial: t.partial });
    });

    it("the weight table and the percentage belong to the total, so all of it then awaits confirmation", async () => {
      for (const settings of [{ weights: "formula" }, { lapsAndWastePercent: 5 }]) {
        await saveRuleEdit("TOTAL", { settings }, admin1);
        const t = await inForce();
        expect(t.unconfirmed_kg).toBeCloseTo(t.total_kg, 9);
        expect(t.claim.unconfirmedRules).toEqual(["TOTAL"]);
        await saveRuleEdit("TOTAL", { confirmed: true }, admin2);
        expect((await inForce()).unconfirmed_kg).toBe(0);
      }
    });
  });

  it.each<[string, string, unknown]>([
    ["an unknown rule", "NOPE", { note: "x" }],
    ["a path in the rule id", "FOOTING.note", { note: "x" }],
    ["nothing", "FOOTING", {}],
    ["no body", "FOOTING", undefined],
    ["the formula", "FOOTING", { formula: "1 × 1" }],
    ["an unknown field", "FOOTING", { $set: { a: 1 } }],
    ["an empty title", "FOOTING", { title: "  " }],
    ["a title that is too long", "FOOTING", { title: "x".repeat(81) }],
    ["a note that is too long", "FOOTING", { note: "x".repeat(601) }],
    ["a note that is not text", "FOOTING", { note: { $gt: "" } }],
    ["confirmed as text", "FOOTING", { confirmed: "yes" }],
    ["a confirmation back to the rulebook, which would leave no name", "MESH", { confirmed: null }],
    ["a confirmation together with a changed default", "FOOTING", { confirmed: true, settings: { barCount: "round_up_plus_one" } }],
    ["a default of another rule", "FOOTING", { settings: { topExtension_m: 2 } }],
    ["the project's uplift", "TOTAL", { settings: { uplift: { slab: 1 } } }],
    ["an unknown choice", "FOOTING", { settings: { barCount: "guess" } }],
    ["a number as text", "BEAM-TOP", { settings: { topExtension_m: "2" } }],
    ["a number out of range", "BEAM-TOP", { settings: { topExtension_m: 6 } }],
    ["a negative percentage", "TOTAL", { settings: { lapsAndWastePercent: -1 } }],
    ["not a number", "BEAM-TOP", { settings: { topExtension_m: NaN } }],
    ["a bar size that does not exist", "BEAM-HANGER", { settings: { hangerDefault: { count: 2, dia_mm: 11 } } }],
    ["half a bar", "BEAM-HANGER", { settings: { hangerDefault: { count: 2.5, dia_mm: 10 } } }],
    ["a figure missing", "BEAM-HANGER", { settings: { hangerDefault: { count: 2 } } }],
    ["a figure too many", "BEAM-HANGER", { settings: { hangerDefault: { count: 2, dia_mm: 10, x: 1 } } }],
  ])("refuses %s", (_name, id, body) => expect(() => readRuleEdit(id, body)).toThrow(RuleEditError));

  it("saves nothing when one part is wrong", async () => {
    setRulebookStore(memoryRulebookStore());
    await expect(saveRuleEdit("BEAM-TOP", { note: "ok", settings: { topExtension_m: 99 } }, admin1)).rejects.toThrow("must be between 0 and 5 m");
    expect(await readEdits()).toEqual(NONE);
  });

  it("leaves out saved values that no longer fit, and keeps the rest", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const edit = (value: unknown) => ({ value, updatedAt: new Date(), updatedBy: admin1 });
    const e = usableEdits({ rules: { GONE: { note: edit("x") }, FOOTING: { confirmed: edit(true), title: edit("") } }, settings: { topExtension_m: edit(99), cover_mm: edit(30), gone: edit(1) } } as never);
    expect(Object.keys(e.rules)).toEqual(["FOOTING"]);
    expect(Object.keys(e.rules.FOOTING!)).toEqual(["confirmed"]);
    expect(Object.keys(e.settings)).toEqual(["cover_mm"]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("a takeoff does not fall back quietly when the edits cannot be read", async () => {
    setRulebookStore({ read: async () => { throw new Error("no database"); }, write: async () => undefined });
    await expect(currentRulebook()).rejects.toThrow("no database");
  });
});
