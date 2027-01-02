import { afterEach, describe, expect, it } from "vitest";
import { listPrice } from "../prices";
import { createAiRouter } from "../router";
import { demoMoneyLeft, readDemoCostWith, AiLimitError, AiRun, aiAnswers, currentAiRun, recordAiCall, saveAiRunsWith, withAiRun, type AiRunOptions, type AiRunRecord } from "../run";

const route = createAiRouter("default/model");
const call = (pass: string, usd: number) => ({ pass, model: "default/model", tokensIn: 1, tokensOut: 1, tokensThinking: 0, usd, ms: 1, stored: false, ok: true });
const run = (o: Partial<AiRunOptions>) => new AiRun({ surface: "demo", kind: "pdf", files: 1, ...o });
/** Make calls of a pass until the run refuses, each billed `usd`; how many were made. */
const until = (r: AiRun, pass: Parameters<typeof route>[0], usd: number, most = 100) => {
  for (let n = 0; n < most; n++) {
    try {
      r.begin(route(pass))();
      r.calls.push(call(pass, usd));
    } catch (e) {
      expect(e).toBeInstanceOf(AiLimitError);
      return n;
    }
  }
  return most;
};

describe("the model of a pass", () => {
  it("is the default one until a pass gets its own", () => {
    const r = createAiRouter("big", { AI_MODEL_SHEET_READING: "small", AI_EFFORT_VIEW_LABELS: "medium", AI_EFFORT_SHEET_READING: "nonsense" });
    expect(r("sheet_reading")).toMatchObject({ model: "small", effort: undefined });
    expect(r("view_labels")).toMatchObject({ model: "big", effort: "medium" });
    expect(r("sheet_reading", "other").model).toBe("other");
  });
  it("is the light one first where code can check the answer, once there is one", () => {
    const passes = ["sheet_reading", "view_labels", "steel_links", "takeoff_review", "dwg_hybrid_read", "dwg_hybrid_merge", "dwg_takeoff_review"] as const;
    const without = createAiRouter("big");
    expect(passes.filter((p) => without(p).strongModel)).toEqual([]);
    expect(passes.every((p) => without(p).model === "big")).toBe(true);
    const r = createAiRouter("big", { AI_LIGHT_MODEL: "small", AI_MODEL_TAKEOFF_REVIEW: "named" });
    expect(passes.filter((p) => r(p).model === "small")).toEqual(["sheet_reading", "steel_links", "dwg_takeoff_review"]);
    expect(r("sheet_reading").strongModel).toBe("big");
    expect(r("takeoff_review")).toMatchObject({ model: "named" });
    expect(r("takeoff_review").strongModel).toBeUndefined();
    expect(r("sheet_reading", "other").strongModel).toBeUndefined();
  });
  it("thinks less only where code checks the answer or nothing but flags come back", () => {
    const less = (["sheet_reading", "view_labels", "steel_links", "takeoff_review", "dwg_hybrid_read", "dwg_hybrid_merge", "dwg_takeoff_review"] as const).filter((p) => route(p).effort);
    expect(less).toEqual(["steel_links", "takeoff_review", "dwg_takeoff_review"]);
  });
});

describe("the limit of a run", () => {
  it("is never passed in the demo, however many sheets there are", () => {
    const r = run({ limitUsd: 1.5 });
    until(r, "sheet_reading", 0.1);
    until(r, "view_labels", 0.26);
    until(r, "takeoff_review", 0.11);
    expect(r.usd).toBeLessThanOrEqual(1.5);
    expect(r.refused).toEqual({ sheet_reading: 1, view_labels: 1, takeoff_review: 1 });
  });
  it("leaves half for the plans when there are many sheets", () => {
    const r = run({ limitUsd: 1.5 });
    expect(until(r, "sheet_reading", 0.1)).toBe(7);
    expect(until(r, "view_labels", 0.24)).toBe(3);
  });
  it("counts the calls that are still running", () => {
    const r = run({ limitUsd: 0.5 });
    const first = r.begin(route("view_labels"));
    r.begin(route("view_labels"));
    expect(() => r.begin(route("view_labels"))).toThrow(AiLimitError);
    first();
    first();
    expect(() => r.begin(route("view_labels"))).not.toThrow();
  });
  it("grows with the sheets of a signed-in user, up to the most sheets that are read", () => {
    const r = run({ surface: "app", limitUsdPerSheet: 0.35, maxSheets: 60 });
    expect(r.limitUsd).toBeCloseTo(0.35);
    r.atLeastSheets(3);
    expect(r.limitUsd).toBeCloseTo(1.05);
    r.atLeastSheets(2);
    r.atLeastSheets(300);
    expect(r.limitUsd).toBeCloseTo(21);
  });
  it("finishes the last plan of a signed-in user, and nothing after it", () => {
    const r = run({ surface: "app", limitUsdPerSheet: 0.35, lastPlanMayGoOver: true });
    r.atLeastSheets(1);
    r.calls.push(call("sheet_reading", 0.1), call("steel_links", 0.045));
    expect(until(r, "view_labels", 0.26)).toBe(1);
    expect(() => r.begin(route("takeoff_review"))).toThrow(AiLimitError);
    expect(r.usd).toBeLessThan(0.35 + 0.26);
  });
  it("keeps the price of the merge free while the views are read", () => {
    const r = run({ limitUsd: 1 });
    r.hold(route("dwg_hybrid_merge"));
    expect(until(r, "dwg_hybrid_read", 0.1)).toBe(8);
    expect(() => r.begin(route("dwg_hybrid_merge"))).not.toThrow();
  });
  it("does not take the price of one model for that of another", () => {
    const r = run({ limitUsd: 0.15 });
    r.calls.push({ ...call("takeoff_review", 0.001), model: "small" });
    r.begin(route("takeoff_review"));
    r.begin(route("takeoff_review"));
    expect(() => r.begin(route("takeoff_review"))).toThrow(AiLimitError);
  });
  it("uses what a pass was billed in this run instead of the usual price", () => {
    const r = run({ limitUsd: 1 });
    r.calls.push(call("view_labels", 0.6));
    expect(() => r.begin(route("view_labels"))).toThrow(AiLimitError);
  });
});

describe("the demo's money of one day", () => {
  afterEach(() => readDemoCostWith(async () => 0));
  it("gives each takeoff its own limit until the day is spent, then nothing", async () => {
    const left = (spent: number) => (readDemoCostWith(async () => spent), demoMoneyLeft(4, 60));
    expect([await left(0), await left(57), await left(61)]).toEqual([4, 3, 0]);
  });
  it("does not stop the demo when the record cannot be read", async () => {
    readDemoCostWith(async () => { throw new Error("no database"); });
    expect(await demoMoneyLeft(4, 60)).toBe(4);
  });
});

describe("the record of a run", () => {
  const kept: AiRunRecord[] = [];
  afterEach(() => void kept.splice(0));
  saveAiRunsWith(async (r) => void kept.push(r));

  it("holds every call with its price, also when the takeoff fails, and keeps two runs apart", async () => {
    const one = withAiRun({ surface: "app", kind: "pdf", files: 2, userId: "u1", jobId: "j1", limitUsdPerSheet: 0.35 }, async () => {
      currentAiRun()!.atLeastSheets(2);
      await new Promise((r) => setTimeout(r, 5));
      recordAiCall(call("sheet_reading", 0.1));
      recordAiCall(call("view_labels", 0.2));
      throw new Error("no");
    });
    const two = withAiRun({ surface: "demo", kind: "cad", files: 1, limitUsd: 1.5 }, async () => recordAiCall(call("dwg_hybrid_read", 0.05)));
    await expect(one).rejects.toThrow("no");
    await two;
    expect(kept.find((r) => r.surface === "app")).toMatchObject({ userId: "u1", jobId: "j1", sheets: 2, limitUsd: 0.7, usd: 0.3, calls: [{ pass: "sheet_reading" }, { pass: "view_labels" }] });
    expect(kept.find((r) => r.surface === "demo")).toMatchObject({ limitUsd: 1.5, usd: 0.05 });
  });
  it("tells the result how many answers were stored, and nothing when the AI was not needed", async () => {
    const run = (...calls: ReturnType<typeof call>[]) =>
      withAiRun({ surface: "demo", kind: "pdf", files: 1 }, async () => {
        calls.forEach(recordAiCall);
        return aiAnswers();
      });
    expect(await run()).toEqual({});
    expect(await run({ ...call("sheet_reading", 0), ok: false })).toEqual({});
    expect(await run({ ...call("sheet_reading", 0), stored: true }, call("view_labels", 0.2))).toEqual({ aiAnswers: { total: 2, stored: 1 } });
  });
  it("is kept without any AI call only when asked", async () => {
    await withAiRun({ surface: "app", kind: "cad", files: 1 }, async () => undefined);
    expect(kept).toEqual([]);
    await withAiRun({ surface: "demo", kind: "cad", files: 1, types: ["dwg"], always: true }, async () => undefined);
    expect(kept).toMatchObject([{ surface: "demo", calls: [], usd: 0, failed: false, types: ["dwg"] }]);
  });
  it("has a list price for an answer without a bill, and none for a model it does not know", () => {
    expect(listPrice("anthropic/claude-opus-5.5", 10_000, 2_000)).toBeCloseTo(0.08, 9);
    expect(listPrice("somebody/else", 10_000, 2_000)).toBeUndefined();
  });
  it("keeps a call outside a takeoff on its own", () => {
    recordAiCall(call("other", 0.01));
    expect(kept).toMatchObject([{ kind: "single", usd: 0.01, calls: [{ pass: "other" }] }]);
  });
});
