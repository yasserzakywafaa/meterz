import CONFIG from "../config";
import { OpenAI } from "openai";

export const createOpenRouterClient = (externalApiKey?: string): OpenAI => {
  // Scenario 1: User provided their own OpenAI key - use OpenAI directly
  if (externalApiKey) {
    return new OpenAI({
      apiKey: externalApiKey,
      // This bypasses OpenRouter and uses user's OpenAI credits directly
    });
  }

  // Scenario 2: No user key provided - use OpenRouter
  // OpenRouter will use provider keys configured in dashboard (BYOK)
  const openRouterApiKey = CONFIG.OPENROUTER_API_KEY;
  if (!openRouterApiKey) {
    throw new Error(
      "❌ OpenRouter API key is required. Please set OPENROUTER_API_KEY in your environment variables.",
    );
  }

  return new OpenAI({
    apiKey: openRouterApiKey,
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": CONFIG.APP_URL || "https://meterz.yasserzaky.com",
      "X-Title": "Meterz",
    },
  });
};

export const normalizeModelName = (
  modelName: string,
  isDirectOpenAI: boolean,
): string => {
  if (!isDirectOpenAI) {
    // Using OpenRouter - return as-is (supports "openai/gpt-5-mini" format)
    return modelName;
  }

  // Using direct OpenAI - strip "openai/" prefix if present
  if (modelName.startsWith("openai/")) {
    return modelName.replace("openai/", "");
  }

  // Remove any suffixes like ":online" for direct OpenAI
  return modelName.split(":")[0];
};

// ---------------------------------------------------------------------------
// Multimodal message support (images + PDF files)
// ---------------------------------------------------------------------------

export interface TextContentPart {
  type: "text";
  text: string;
}

export interface ImageUrlContentPart {
  type: "image_url";
  /** Public URL or a base64 data URL (data:image/png;base64,...). */
  image_url: { url: string; detail?: "auto" | "low" | "high" };
}

export interface FileContentPart {
  type: "file";
  file: {
    filename: string;
    /** Base64 data URL (data:application/pdf;base64,...) or a public URL. */
    file_data: string;
  };
}

export type ContentPart =
  | TextContentPart
  | ImageUrlContentPart
  | FileContentPart;

/** Plain string (text-only, as before) or an array of content parts. */
export type MessageContent = string | ContentPart[];

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: MessageContent;
}

/** OpenRouter plugin config, e.g. the PDF file parser. */
export interface OpenRouterPlugin {
  id: string;
  pdf?: { engine?: "pdf-text" | "mistral-ocr" | "native" };
  [key: string]: unknown;
}

export type OpenRouterResponseFormat =
  | { type: "json_object" }
  | { type: "text" }
  | {
      type: "json_schema";
      json_schema: {
        name: string;
        strict?: boolean;
        schema: Record<string, unknown>;
      };
    }
  | { type: string };

export interface OpenRouterRequestOptions {
  max_tokens?: number;
  response_format?: OpenRouterResponseFormat;
  externalOpenAiApiKey?: string;
  /** OpenRouter plugins (e.g. file-parser for PDFs). OpenRouter only. */
  plugins?: OpenRouterPlugin[];
  /** OpenRouter provider routing preferences. OpenRouter only. */
  provider?: Record<string, unknown>;
}

/** Build a base64 data URL from a buffer. */
export const toDataUrl = (data: Buffer, mimeType: string): string =>
  `data:${mimeType};base64,${data.toString("base64")}`;

/** Convenience builders for multimodal content parts. */
export const textPart = (text: string): TextContentPart => ({
  type: "text",
  text,
});

export const imagePart = (
  data: Buffer,
  mimeType = "image/png",
  detail: "auto" | "low" | "high" = "high",
): ImageUrlContentPart => ({
  type: "image_url",
  image_url: { url: toDataUrl(data, mimeType), detail },
});

export const pdfFilePart = (data: Buffer, filename: string): FileContentPart => ({
  type: "file",
  file: { filename, file_data: toDataUrl(data, "application/pdf") },
});

export const handleOpenRouterAIRequest = async (
  modelName: string,
  messages: ChatMessage[],
  options: OpenRouterRequestOptions = {},
): Promise<any> => {
  // Use direct OpenAI if external key is provided
  if (options.externalOpenAiApiKey) {
    const openai = createOpenRouterClient(options.externalOpenAiApiKey);
    return await openai.chat.completions.create({
      model: normalizeModelName(modelName, true),
      messages: messages as any,
      ...(options.response_format && {
        response_format: options.response_format as any,
      }),
      max_tokens: options.max_tokens || CONFIG.AI_MAX_TOKENS.DEFAULT,
    });
  }

  // Use OpenRouter
  const isOpenAIModel = modelName.startsWith("openai/");
  if (isOpenAIModel) {
    // Use OpenRouter with provider.only for OpenAI models to prevent fallback
    const response = await handleOpenRouterHttpRequest(modelName, messages, {
      max_tokens: options.max_tokens || CONFIG.AI_MAX_TOKENS.DEFAULT,
      response_format: options.response_format,
      provider: options.provider ?? { only: ["openai"] },
      ...(options.plugins && { plugins: options.plugins }),
    });
    return { choices: response.choices || [] };
  }

  // Use OpenRouter SDK for non-OpenAI models
  const openai = createOpenRouterClient();
  return await openai.chat.completions.create({
    model: modelName,
    messages: messages as any,
    ...(options.response_format && {
      response_format: options.response_format as any,
    }),
    // OpenRouter-specific extras are passed through in the request body.
    ...(options.plugins && { plugins: options.plugins }),
    ...(options.provider && { provider: options.provider }),
    max_tokens: options.max_tokens || CONFIG.AI_MAX_TOKENS.DEFAULT,
  } as any);
};

export const handleOpenRouterHttpRequest = async (
  model: string,
  messages: ChatMessage[],
  options: {
    max_tokens?: number;
    response_format?: OpenRouterResponseFormat;
    provider?: Record<string, unknown>;
    plugins?: OpenRouterPlugin[];
  } = {},
): Promise<any> => {
  console.log("🔍 Making OpenRouter request to fetch URL data:", {
    model,
    hasProvider: !!options.provider,
  });

  const openRouterApiKey = CONFIG.OPENROUTER_API_KEY;

  if (!openRouterApiKey) {
    throw new Error(
      "OpenRouter API key is required. Please set OPENROUTER_API_KEY in your environment variables.",
    );
  }

  const requestBody: any = {
    model,
    messages,
    ...options,
  };

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openRouterApiKey}`,
        "HTTP-Referer": CONFIG.APP_URL || "https://meterz.yasserzaky.com",
        "X-Title": "Meterz",
      },
      body: JSON.stringify(requestBody),
    },
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMessage =
      errorData.error?.message ||
      `HTTP ${response.status}: ${response.statusText}`;
    throw new Error(errorMessage);
  }

  const responseData = await response.json();
  console.log("🔗 Fetched URL Data from OpenRouter:", {
    dataLength: responseData.choices[0].message.content,
  });
  console.log("--------------------------------");

  return responseData;
};
