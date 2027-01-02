import type { Response } from "express";

/** Why files or a request are not taken. The web app has a sentence for each in every language (`bulkUpload.errors`). */
export type RefusalCode =
  | "demoOff"
  | "demoBusy"
  | "demoHour"
  | "demoDay"
  | "takeoffHour"
  | "takeoffDay"
  | "takeoffRunning"
  | "tooManyRequests"
  | "uploadTooLarge"
  | "fileTooLarge"
  | "tooManyFiles"
  | "fileType"
  | "noFiles"
  | "pdfOff"
  | "zipUnreadable"
  | "zipTooManyFiles"
  | "zipUnsafe"
  | "zipDamaged"
  | "zipTooLarge"
  | "zipNothing"
  | "failed"
  | "notStored"
  | "sampleGone";

/** `message` is English, for logs and other clients; the app uses `code` and `params`. */
export class Refusal extends Error {
  constructor(
    readonly code: RefusalCode,
    message: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(message);
  }
  get body() {
    return { message: this.message, code: this.code, params: this.params };
  }
}

export const refuse = (response: Response, status: number, refusal: Refusal, retryAfterSeconds?: number): void => {
  if (retryAfterSeconds) response.setHeader("Retry-After", String(retryAfterSeconds));
  response.status(status).json(refusal.body);
};
