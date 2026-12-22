/**
 * Strict limits on the phone OTP endpoints (SMS cost, brute force).
 *
 * Two layers:
 * 1. MongoDB counters per phone number and per IP, shared by every instance
 *    (send: 5 per phone / 15 min, verify: 10 per phone / 15 min — the
 *    server-core `otpSend` / `otpVerify` presets; IP limits are 3x that).
 * 2. An in-memory per-IP cap that still holds when the database is down.
 */
import {
  createMongoRateLimitStore,
  createRateLimiter,
  type RateLimitStore,
} from "@yasserzakywafaa/server-core";
import { PhoneOtpService } from "../services/PhoneOtpService";
import type { Db } from "mongodb";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";

const MINUTE = 60_000;
const DB_TIMEOUT_MS = 3000;

export const OTP_LIMITS = {
  send: { windowMs: 15 * MINUTE, perPhone: 5, perIp: 15 },
  verify: { windowMs: 15 * MINUTE, perPhone: 10, perIp: 30 },
} as const;

/**
 * The number as the OTP service will use it (spaces, dashes, "00" → "+"), so
 * "+41 79…", "0041 79…" and "+4179…" share one counter. Numbers the service
 * would refuse get no per-phone key (the per-IP limit still applies).
 */
export const phoneKey = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const normalized = PhoneOtpService.normalizePhoneNumber(value);
  return PhoneOtpService.isValidPhoneNumber(normalized) ? normalized : undefined;
};

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => (clearTimeout(timer), resolve(value)),
      (error) => (clearTimeout(timer), reject(error)),
    );
  });

const tooMany = (response: Response, retryAfterSeconds: number) => {
  response.setHeader("Retry-After", String(Math.max(1, retryAfterSeconds)));
  response.status(429).json({ message: "Too many attempts. Please try again later." });
};

export interface OtpRateLimitOptions {
  kind: "send" | "verify";
  /** Scope label so login and register keep separate counters. */
  scope: string;
  getDb?: () => Db | Promise<Db>;
  /** Override the store (tests). */
  store?: RateLimitStore;
}

export const createOtpRateLimit = ({ kind, scope, getDb, store }: OtpRateLimitOptions): RequestHandler[] => {
  const limits = OTP_LIMITS[kind];
  let shared: RateLimitStore | undefined = store;
  const getStore = (): RateLimitStore => {
    if (!shared) {
      const mongo = createMongoRateLimitStore({ getDb: getDb!, collectionName: "otpRateLimits" });
      shared = { hit: (key, ms, now) => withTimeout(mongo.hit(key, ms, now), DB_TIMEOUT_MS) };
    }
    return shared;
  };

  const sharedLimit: RequestHandler = async (request: Request, response: Response, next: NextFunction) => {
    const s = getStore();
    // request.ip honours `trust proxy` (server.ts); raw forwarding headers
    // are not trusted (a client could send a new one per request).
    const ip = request.ip || request.socket?.remoteAddress || "unknown";
    const phone = phoneKey(request.body?.phoneNumber);
    const checks = [
      createRateLimiter({ store: s, prefix: `otp:${kind}:ip:`, windowMs: limits.windowMs, max: limits.perIp }).hit(ip),
      ...(phone
        ? [
            createRateLimiter({
              store: s,
              prefix: `otp:${kind}:${scope}:phone:`,
              windowMs: limits.windowMs,
              max: limits.perPhone,
            }).hit(phone),
          ]
        : []),
    ];
    try {
      const results = await Promise.all(checks);
      const blocked = results.find((result) => !result.allowed);
      if (blocked) return tooMany(response, blocked.retryAfterSeconds);
    } catch (error) {
      // Database trouble: the in-memory layer below still caps each IP.
      console.warn("[otp-rate-limit] store unavailable, using in-memory limit only", error);
    }
    next();
  };

  const localIpLimit = rateLimit({
    windowMs: limits.windowMs,
    limit: limits.perIp,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_request: Request, response: Response) => tooMany(response, Math.ceil(limits.windowMs / 1000)),
  });

  return [localIpLimit, sharedLimit];
};
