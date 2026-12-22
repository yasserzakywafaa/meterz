import express from "express";
import { AddressInfo } from "net";
import { Server } from "http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoActionGuard, holdingDemoSlot } from "../../middleware/demoGuard";

let server: Server;
afterEach(() => new Promise((resolve) => server.close(resolve)));

const listen = async (app: express.Express) => {
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
};

describe("demo action guard", () => {
  it("keeps the place of a visitor who left until the work ends", async () => {
    let finish: () => void = () => undefined;
    const started = vi.fn();
    const closed = vi.fn();
    const app = express();
    app.get("/", createDemoActionGuard({ maxMb: 1, concurrent: 1 }), holdingDemoSlot(async (_request, response) => {
      response.once("close", closed);
      started();
      await new Promise<void>((resolve) => (finish = resolve));
      response.json({});
    }));
    const url = await listen(app);

    const visitor = new AbortController();
    const left = fetch(url, { signal: visitor.signal }).catch(() => "left");
    await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    visitor.abort();
    expect(await left).toBe("left");
    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
    expect((await fetch(url)).status).toBe(503);

    finish();
    await vi.waitFor(async () => {
      const next = fetch(url);
      await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(2), 200);
      finish();
      expect((await next).status).toBe(200);
    });
  });

  it("gives the place back when the request fails before the work", async () => {
    const app = express();
    app.get(
      "/",
      createDemoActionGuard({ maxMb: 1, concurrent: 1 }),
      (_request, response) => void response.status(400).json({}),
    );
    const url = await listen(app);
    for (let i = 0; i < 3; i++) {
      await vi.waitFor(async () => expect((await fetch(url)).status).toBe(400));
    }
  });
});
