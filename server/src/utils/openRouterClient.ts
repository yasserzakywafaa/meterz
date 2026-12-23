import CONFIG from "../config";
import {
  createOpenRouterClient as createCoreOpenRouterClient,
  OpenRouterHttpOptions,
  OpenRouterRequestOptions,
} from "@yasserzakywafaa/server-core";
import { ChatCompletionMessageParam } from "openai/resources/chat/completions";

const openRouter = createCoreOpenRouterClient({
  apiKey: CONFIG.OPENROUTER_API_KEY,
  appUrl: CONFIG.APP_URL || "https://meterz.swisslii.com",
  appTitle: "Meterz",
  defaultMaxTokens: CONFIG.AI_MAX_TOKENS.DEFAULT,
  logger: {
    debug: (message, details) => console.log(`🔍 ${message}:`, details),
    error: (message, details) => console.error(`❌ ${message}:`, details),
  },
});

export const createOpenRouterClient = (externalApiKey?: string) =>
  openRouter.createClient(externalApiKey);

export const normalizeModelName = (
  modelName: string,
  isDirectOpenAI: boolean,
): string => openRouter.normalizeModelName(modelName, isDirectOpenAI);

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

/** Options for multimodal (image / PDF) requests through OpenRouter. */
export interface OpenRouterVisionRequestOptions {
  max_tokens?: number;
  response_format?: OpenRouterResponseFormat;
  /** OpenRouter plugins (e.g. file-parser for PDFs). */
  plugins?: OpenRouterPlugin[];
  /** OpenRouter provider routing preferences. */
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

/**
 * Text chat completion. server-core allows only the `openai` provider for `openai/*` models; when
 * OpenRouter serves such a model through another provider (e.g. Azure), every call fails with 404.
 * Here OpenRouter picks among the providers it has for the model.
 */
export const handleOpenRouterAIRequest = async (
  modelName: string,
  messages: ChatCompletionMessageParam[],
  options: OpenRouterRequestOptions = {},
) =>
  modelName.startsWith("openai/") && !options.externalOpenAiApiKey
    ? openRouter.handleOpenRouterHttpRequest(modelName, messages, {
        max_tokens: options.max_tokens,
        response_format: options.response_format,
      })
    : openRouter.handleOpenRouterAIRequest(modelName, messages, options);

export const handleOpenRouterHttpRequest = async (
  modelName: string,
  messages: ChatCompletionMessageParam[],
  options: OpenRouterHttpOptions = {},
) => openRouter.handleOpenRouterHttpRequest(modelName, messages, options);

/**
 * Multimodal chat completion (text + images + PDF files) through OpenRouter,
 * using the OpenAI SDK client. Kept separate from handleOpenRouterAIRequest so
 * request-body extras (json_schema response_format, plugins, provider routing)
 * are passed through verbatim.
 */
export const handleOpenRouterVisionRequest = async (
  modelName: string,
  messages: ChatMessage[],
  options: OpenRouterVisionRequestOptions = {},
) => {
  const client = createOpenRouterClient();
  return client.chat.completions.create({
    model: modelName,
    messages: messages as unknown as ChatCompletionMessageParam[],
    max_tokens: options.max_tokens || CONFIG.AI_MAX_TOKENS.DEFAULT,
    ...(options.response_format && { response_format: options.response_format }),
    ...(options.plugins && { plugins: options.plugins }),
    ...(options.provider && { provider: options.provider }),
  } as any);
};
