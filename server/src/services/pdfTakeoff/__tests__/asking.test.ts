import { beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ calls: [] as any[], answer: {} as any }));
vi.mock("../../../utils/openRouterClient", async (original) => ({
  ...(await original<object>()),
  handleOpenRouterAIRequest: async (model: string, messages: unknown, options: any) => {
    ai.calls.push({ model, messages, options });
    return ai.answer;
  },
}));

import type { PdfPageExtraction } from "../../../models/types/pdfTakeoff";
import { keepAnswersIn, memoryAnswerStore } from "../../ai/answers";
import { withAiRun } from "../../ai/run";
import { asker, sanitizeViewPass, VIEW_SCHEMA } from "../sheetLabeller";

const text = (t: string) => [{ type: "text" as const, text: t }];
const reply = (content: string, finish_reason = "stop") => ({ choices: [{ message: { content }, finish_reason }] });
const ask = (question: string, model?: string) => asker(model, "")("system", text(question), "takeoff_review", { type: "object" }, "sheet 1", []);

beforeEach(() => {
  ai.calls.length = 0;
  ai.answer = reply('{"a":1}');
  keepAnswersIn(memoryAnswerStore());
  delete process.env.PDF_TAKEOFF_REPLAY_DIR;
});

describe("asking the AI", () => {
  it("pays once for the same question", async () => {
    expect([await ask("x"), await ask("x")]).toEqual([{ a: 1 }, { a: 1 }]);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0].options).toMatchObject({ pass: "takeoff_review", reasoning: { effort: "low" } });
    await ask("y");
    await ask("x", "another/model");
    expect(ai.calls).toHaveLength(3);
  });
  it("does not keep an answer that was cut off", async () => {
    ai.answer = reply('{"a":1}', "length");
    await ask("x");
    await ask("x");
    expect(ai.calls).toHaveLength(2);
  });
  it("still asks when the store is down", async () => {
    const down = async () => Promise.reject(new Error("down"));
    keepAnswersIn({ get: down, set: down });
    expect(await ask("x")).toEqual({ a: 1 });
  });
  it("is not asked when the run has no money left, and a stored answer still counts", async () => {
    await ask("x");
    const run = <T,>(work: () => Promise<T>) => withAiRun({ surface: "demo", kind: "pdf", files: 1, limitUsd: 0.01 }, work);
    expect(await run(() => ask("x"))).toEqual({ a: 1 });
    await expect(run(() => ask("new"))).rejects.toThrow(/limit/);
    expect(ai.calls).toHaveLength(1);
  });
});

describe("one entry for shapes that are the same", () => {
  const polygon = (id: string) => ({ id, viewId: "v1", kind: "face", area_pt2: 10, bbox: [0, 0, 1, 1], points: [] });
  const page = { index: 0, views: [{ id: "v1" }], polygons: ["p1", "p2", "p3"].map(polygon), texts: [] } as unknown as PdfPageExtraction;
  const entry = (x: object) => ({ elementType: "column", tag: "C1", thicknessMm: 0, heightMm: 0, widthMm: 0, confidence: "high", evidence: "C1", ...x });
  const read = (elements: object[]) => sanitizeViewPass({ scaleChecks: [], meshReinforcement: [], missedElements: [], warnings: [], elements }, page, "v1").elements;

  it("stands for each of them, and the older form is still read", () => {
    const grouped = read([entry({ polygonIds: ["p1", "p2", "p3", "p1", "p9"] })]);
    expect(grouped.map((e) => e.polygonId)).toEqual(["p1", "p2", "p3"]);
    expect(grouped).toEqual(read(["p1", "p2", "p3"].map((polygonId) => entry({ polygonId }))));
    expect(JSON.stringify(VIEW_SCHEMA)).toContain("polygonIds");
  });
});
