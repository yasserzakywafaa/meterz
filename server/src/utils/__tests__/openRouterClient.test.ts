import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../config", () => ({
  default: { OPENROUTER_API_KEY: "test", APP_URL: "http://localhost", AI_MAX_TOKENS: { DEFAULT: 100 } },
}));

describe("handleOpenRouterAIRequest", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lets OpenRouter choose the provider for openai models", async () => {
    vi.resetModules();
    const { handleOpenRouterAIRequest } = await import("../openRouterClient");
    const format = { type: "json_object" as const };
    await handleOpenRouterAIRequest("openai/gpt-5-mini:online", [{ role: "user", content: "hi" }], {
      max_tokens: 50,
      response_format: format,
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: "openai/gpt-5-mini:online", max_tokens: 50, response_format: format });
    expect(body.provider).toBeUndefined();
  });
});
