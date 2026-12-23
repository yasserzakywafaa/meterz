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

  it.each(["openai/gpt-5-mini:online", "anthropic/claude-opus-5.5"])("lets OpenRouter choose the provider for %s", async (model) => {
    vi.resetModules();
    fetchMock.mockClear();
    const { handleOpenRouterAIRequest } = await import("../openRouterClient");
    const format = { type: "json_object" as const };
    await handleOpenRouterAIRequest(model, [{ role: "user", content: "hi" }], {
      max_tokens: 50,
      response_format: format,
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ model, max_tokens: 50, response_format: format });
    expect(body.provider).toBeUndefined();
  });
});
