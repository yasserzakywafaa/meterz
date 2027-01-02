/**
 * What protects the public demo takeoff (no login, and every run costs AI calls):
 * an off switch, a cap on takeoffs per visitor and per day, a cap on how many run
 * at once, and a cap on the size of an upload.
 */
import { createRateLimiter, type RateLimitStore } from "@yasserzakywafaa/server-core";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";
import path from "path";

import CONFIG from "../config";
import { Refusal, refuse } from "../utils/refusal";

const HOUR = 60 * 60_000;
const MB = 1024 * 1024;

export const DEMO_OFF = new Refusal("demoOff", "The demo is switched off at the moment.");
const BUSY = new Refusal("demoBusy", "The demo is busy with other visitors. Please try again in a few minutes.");

export interface DemoLimits {
  perHour: number;
  perDay: number;
  concurrent: number;
}

/** Request with the demo slot it holds; the controller releases it when the takeoff ends. */
export type DemoRequest = Request & { releaseDemoSlot?: () => void; demoWorkStarted?: boolean };

export const createDemoGuard = (store: RateLimitStore, limits: DemoLimits): RequestHandler => {
  const perVisitor = createRateLimiter({ store, prefix: "demo:ip:", windowMs: HOUR, max: limits.perHour });
  const everyone = createRateLimiter({ store, prefix: "demo:all:", windowMs: 24 * HOUR, max: limits.perDay });
  let running = 0;

  return async (request: DemoRequest, response: Response, next: NextFunction) => {
    try {
      if (!CONFIG.DEMO.ENABLED) return refuse(response, 503, DEMO_OFF);
      if (Number(request.headers["content-length"]) > (CONFIG.DEMO.MAX_UPLOAD_MB + 1) * MB) {
        return refuse(response, 413, tooLarge());
      }
      if (running >= limits.concurrent) {
        return refuse(response, 503, BUSY, 120);
      }
      running++;
      let held = true;
      request.releaseDemoSlot = () => {
        if (held) running--;
        held = false;
      };
      // request.ip honours `trust proxy`; the visitor's own limit first, so a blocked one doesn't use up the day's.
      const mine = await perVisitor.hit(request.ip || request.socket?.remoteAddress || "unknown");
      const all = mine.allowed ? await everyone.hit("day") : null;
      if (mine.allowed && all?.allowed) return next();
      request.releaseDemoSlot();
      return refuse(
        response,
        429,
        mine.allowed
          ? new Refusal("demoDay", "The demo has reached its limit for today. Create a free account to keep going.")
          : new Refusal("demoHour", `You can run ${limits.perHour} demo takeoffs an hour. Create a free account to keep going.`, { n: limits.perHour }),
        (all ?? mine).retryAfterSeconds,
      );
    } catch (error) {
      request.releaseDemoSlot?.();
      next(error);
    }
  };
};

const tooLarge = (mb = CONFIG.DEMO.MAX_UPLOAD_MB) => new Refusal("uploadTooLarge", `The files are too large (max ${mb} MB in total).`, { mb });

/**
 * For the demo steps that run no AI but still take memory (recalculate, compare): the off switch, a
 * cap on the whole request, and how many run at once. Wrap the handler in `holdingDemoSlot`.
 */
export const createDemoActionGuard = ({ maxMb, concurrent }: { maxMb: number; concurrent: number }): RequestHandler => {
  let running = 0;
  return (request: DemoRequest, response, next) => {
    if (!CONFIG.DEMO.ENABLED) return refuse(response, 503, DEMO_OFF);
    if (Number(request.headers["content-length"]) > maxMb * MB) {
      return refuse(response, 413, tooLarge(maxMb));
    }
    if (running >= concurrent) return refuse(response, 503, BUSY, 30);
    running++;
    let held = true;
    request.releaseDemoSlot = () => {
      if (held) running--;
      held = false;
    };
    // The upload failed or the visitor left before the work began. Once it has begun it runs on
    // without them, so then only its end gives the place back.
    response.once("close", () => {
      if (!request.demoWorkStarted) request.releaseDemoSlot?.();
    });
    // A request that declares no size is cut off at the same cap.
    let received = 0;
    request.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received > maxMb * MB) request.destroy();
    });
    next();
  };
};

/** Run a handler behind `createDemoActionGuard`, giving the demo slot back when its work ends. */
export const holdingDemoSlot =
  (handler: (request: Request, response: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  async (request: DemoRequest, response, next) => {
    request.demoWorkStarted = true;
    try {
      await handler(request, response, next);
    } catch (error) {
      next(error);
    } finally {
      request.releaseDemoSlot?.();
    }
  };

/** Multer memory storage with one size budget for all files of the request. */
const budgetedMemoryStorage = (maxBytes: number): multer.StorageEngine => {
  const used = new WeakMap<Request, number>();
  return {
    _handleFile(request, file, callback) {
      const chunks: Buffer[] = [];
      let over = false;
      file.stream.on("data", (chunk: Buffer) => {
        if (over) return;
        const total = (used.get(request) ?? 0) + chunk.length;
        used.set(request, total);
        if (total > maxBytes) {
          over = true;
          chunks.length = 0;
          callback(tooLarge());
        } else {
          chunks.push(chunk);
        }
      });
      file.stream.on("error", (error: Error) => callback(error));
      file.stream.on("end", () => {
        if (over) return;
        const buffer = Buffer.concat(chunks);
        callback(null, { buffer, size: buffer.length });
      });
    },
    _removeFile(_request, _file, callback) {
      callback(null);
    },
  };
};

export interface DemoUploadOptions {
  field: string;
  extensions: string[];
  maxFiles?: number;
  /** bar schedules (spreadsheets) that may come on top of `maxFiles`: they are small and cost no AI */
  maxSchedules?: number;
}

const isSpreadsheet = (name: string) => /\.(xlsx|xlsm|csv)$/i.test(name);

/** Reads the visitor's files into request.files; a refused upload gives its demo slot back. */
export const demoUpload = ({ field, extensions, maxFiles = CONFIG.DEMO.MAX_FILES, maxSchedules = 0 }: DemoUploadOptions): RequestHandler => {
  const upload = multer({
    defParamCharset: "utf8",
    storage: budgetedMemoryStorage(CONFIG.DEMO.MAX_UPLOAD_MB * MB),
    limits: { files: maxFiles + maxSchedules, fields: 10, fieldSize: MB },
    fileFilter: (_request, file, callback) => {
      if (extensions.includes(path.extname(file.originalname).toLowerCase())) callback(null, true);
      else callback(new Refusal("fileType", `${file.originalname}: this file type is not accepted here (${extensions.join(", ")}).`, { file: file.originalname }));
    },
  }).array(field, maxFiles + maxSchedules);

  return (request: DemoRequest, response, next) =>
    upload(request, response, (error: unknown) => {
      const files = (request.files as Express.Multer.File[] | undefined) ?? [];
      const others = files.filter((f) => !isSpreadsheet(f.originalname)).length;
      const over = !!maxSchedules && (others > maxFiles || files.length - others > maxSchedules);
      if (!error && files.length && !over) return next();
      request.releaseDemoSlot?.();
      const tooMany = (!error && over) || (error instanceof multer.MulterError && /LIMIT_(FILE_COUNT|UNEXPECTED_FILE)/.test(error.code));
      refuse(
        response,
        400,
        tooMany
          ? new Refusal("tooManyFiles", `The demo takes up to ${maxFiles} files at a time.`, { n: maxFiles })
          : error instanceof Refusal
            ? error
            : error instanceof Error
              ? new Refusal("failed", error.message)
              : new Refusal("noFiles", "No files uploaded"),
      );
    });
};
