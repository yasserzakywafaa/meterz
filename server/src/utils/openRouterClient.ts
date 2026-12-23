import { createOpenRouterClient, OpenRouterRequestOptions as CoreRequestOptions } from "@yasserzakywafaa/server-core";
import { ChatCompletion, ChatCompletionMessageParam } from "openai/resources/chat/completions";

import CONFIG from "../config";

/** server-core's OpenRouter service. The `openai` package is only the SDK that talks to OpenRouter. */
const openRouter = createOpenRouterClient({
  apiKey: CONFIG.OPENROUTER_API_KEY,
  appUrl: CONFIG.APP_URL || "https://meterz.swisslii.com",
  appTitle: "Meterz",
  defaultMaxTokens: CONFIG.AI_MAX_TOKENS.DEFAULT,
});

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

/** Options of a request to OpenRouter. */
export interface OpenRouterRequestOptions {
  max_tokens?: number;
  response_format?: OpenRouterResponseFormat;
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
 * Every AI call goes through here: text, images and PDF files. We only choose the model; OpenRouter
 * chooses the provider.
 */
export const handleOpenRouterAIRequest = async (
  modelName: string,
  messages: ChatMessage[],
  options: OpenRouterRequestOptions = {},
): Promise<ChatCompletion> =>
  openRouter.handleOpenRouterAIRequest(
    modelName,
    messages as unknown as ChatCompletionMessageParam[],
    options as CoreRequestOptions,
  );
