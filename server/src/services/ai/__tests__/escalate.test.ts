import { describe, expect, it } from "vitest";
import { withEscalation } from "../escalate";
import { createAiRouter } from "../router";
import { AiLimitError, currentAiRun, recordAiCall, saveAiRunsWith, withAiRun, type AiRunRecord } from "../run";

const route = createAiRouter("big", { AI_LIGHT_MODEL: "small" })("sheet_reading");
const asked: string[] = [];
const answers = (by: Record<string, unknown>) => async ({ model }: { model: string }) => {
  asked.push(model);
  if (by[model] instanceof Error) throw by[model];
  return by[model];
};
const isGood = (a: unknown) => (a === "good" ? null : "not good");
const ask = (by: Record<string, unknown>, r = route, check: typeof isGood | undefined = isGood) => {
  asked.length = 0;
  return withEscalation(r, answers(by), check);
};

describe("the light model first", () => {
  it("is enough when its answer passes the check", async () => {
    expect(await ask({ small: "good", big: "good" })).toBe("good");
    expect(asked).toEqual(["small"]);
  });
  it("is replaced, never mixed, when the answer fails or there is none", async () => {
    expect(await ask({ small: "bad", big: "from big" })).toBe("from big");
    expect(await ask({ small: new Error("down"), big: "from big" })).toBe("from big");
    expect(asked).toEqual(["small", "big"]);
  });
  it("is not asked when nobody checks it", async () => {
    asked.length = 0;
    await withEscalation(route, answers({ big: 1 }));
    expect(asked).toEqual(["big"]);
  });
  it("is not used when its answer failed and there is no money for the other", async () => {
    await expect(ask({ small: "bad", big: new AiLimitError() })).rejects.toThrow(AiLimitError);
    await expect(ask({ small: new AiLimitError(), big: "x" })).rejects.toThrow(AiLimitError);
    expect(asked).toEqual(["small"]);
  });
  it("changes nothing without a light model", async () => {
    expect(await ask({ big: "bad" }, createAiRouter("big")("sheet_reading"))).toBe("bad");
    expect(asked).toEqual(["big"]);
  });
  it("is noted in the record of the run, with the reason", async () => {
    const kept: AiRunRecord[] = [];
    saveAiRunsWith(async (r) => void kept.push(r));
    await withAiRun({ surface: "test", kind: "pdf", files: 1 }, async () => {
      await ask({ small: "bad", big: "x" });
      expect(currentAiRun()!.escalated).toHaveLength(1);
      recordAiCall({ pass: "sheet_reading", model: "big", tokensIn: 1, tokensOut: 1, tokensThinking: 0, usd: 0.1, ms: 1, stored: false, ok: true });
    });
    expect(kept[0].escalated).toEqual([{ pass: "sheet_reading", why: "not good" }]);
  });
});
