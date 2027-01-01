import { createMemoryRateLimitStore } from "@yasserzakywafaa/server-core";
import { describe, expect, it } from "vitest";
import { createTakeoffLimit } from "../takeoffLimit";

const ask = (limit: ReturnType<typeof createTakeoffLimit>, _id: string) =>
  new Promise<number>((resolve, reject) => {
    const response = { setHeader: () => undefined, status: (code: number) => ({ json: () => resolve(code) }) };
    void limit({ user: { _id } } as never, response as never, (e?: unknown) => (e ? reject(e) : resolve(200)));
  });

describe("takeoffs a signed-in user can start", () => {
  it("are limited per user, by the hour and by the day", async () => {
    const hourly = createTakeoffLimit(createMemoryRateLimitStore(), { perHour: 2, perDay: 10 });
    expect([await ask(hourly, "a"), await ask(hourly, "a"), await ask(hourly, "a"), await ask(hourly, "b")]).toEqual([200, 200, 429, 200]);
    const daily = createTakeoffLimit(createMemoryRateLimitStore(), { perHour: 10, perDay: 1 });
    expect([await ask(daily, "a"), await ask(daily, "a")]).toEqual([200, 429]);
  });
});
