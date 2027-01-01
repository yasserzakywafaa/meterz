/** How many takeoffs someone can start: the counters, and the limit for a signed-in user. Each run costs AI calls. */
import {
  createMemoryRateLimitStore,
  createMongoRateLimitStore,
  createRateLimiter,
  type RateLimitStore,
} from "@yasserzakywafaa/server-core";
import type { RequestHandler } from "express";
import type { Db } from "mongodb";

import { Refusal, refuse } from "../utils/refusal";
import type { AuthenticatedRequest } from "./authMiddleware";

const HOUR = 60 * 60_000;
const DB_TIMEOUT_MS = 3000;

/** Counters in MongoDB (shared by every instance, kept over restarts); in memory while it is down. */
export const createCountStore = (getDb: () => Db | Promise<Db>, collectionName: string): RateLimitStore => {
  const mongo = createMongoRateLimitStore({ getDb, collectionName });
  const memory = createMemoryRateLimitStore();
  return {
    hit: async (key, ms, now) => {
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          mongo.hit(key, ms, now),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("timed out")), DB_TIMEOUT_MS);
          }),
        ]);
      } catch (error) {
        console.warn(`[${collectionName}] rate limit database unavailable, counting in memory`, error);
        return memory.hit(key, ms, now);
      } finally {
        clearTimeout(timer);
      }
    },
  };
};

/** Put before the upload is read, behind the sign-in. */
export const createTakeoffLimit = (store: RateLimitStore, limits: { perHour: number; perDay: number }): RequestHandler => {
  const hour = createRateLimiter({ store, prefix: "takeoff:hour:", windowMs: HOUR, max: limits.perHour });
  const day = createRateLimiter({ store, prefix: "takeoff:day:", windowMs: 24 * HOUR, max: limits.perDay });
  return async (request, response, next) => {
    try {
      const user = (request as AuthenticatedRequest).user as { _id?: { toString(): string } } | undefined;
      const who = user?._id?.toString() || "anonymous";
      const inHour = await hour.hit(who);
      const inDay = inHour.allowed ? await day.hit(who) : null;
      if (inHour.allowed && inDay?.allowed) return next();
      refuse(
        response,
        429,
        inHour.allowed
          ? new Refusal("takeoffDay", `You can run ${limits.perDay} takeoffs a day. Please try again tomorrow.`, { n: limits.perDay })
          : new Refusal("takeoffHour", `You can run ${limits.perHour} takeoffs an hour. Please try again a little later.`, { n: limits.perHour }),
        (inDay ?? inHour).retryAfterSeconds,
      );
    } catch (error) {
      next(error);
    }
  };
};
