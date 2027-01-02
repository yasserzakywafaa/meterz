import { createMemoryRateLimitStore } from "@yasserzakywafaa/server-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("../authMiddleware", () => ({
  // Signed in when the test sets `req.testUser`.
  authMiddleware: (req: any, res: any, next: any) => {
    if (!req.testUser) return res.status(401).json({ message: "Unauthorized" });
    req.user = req.testUser;
    next();
  },
}));

const projects: Record<string, { userId?: string; workspaceId?: string }> = {
  "64b000000000000000000001": { userId: "u1", workspaceId: "w1" },
  "64b000000000000000000002": { userId: "u2", workspaceId: "w2" },
  "64b000000000000000000003": { userId: "u1" },
};
vi.mock("../../services/projectService", () => ({
  default: { getProjectById: async (id: string) => projects[id] ?? null },
}));

import { apiGuard } from "../apiGuards";
import { bindProjectOwner, requireProjectAccess } from "../ownership";
import { createOtpRateLimit } from "../otpRateLimit";

const user = { _id: "u1", role: "user", workspaceId: "w1" };
const admin = { _id: "a1", role: "admin", workspaceId: "w9" };

const run = async (
  handler: (req: any, res: any, next: any) => unknown,
  req: Record<string, unknown>,
) => {
  let status: number | undefined;
  const next = vi.fn();
  const res: any = { setHeader: vi.fn() };
  const fullReq: any = { headers: {}, socket: {}, query: {}, params: {}, body: {}, ...req };
  await new Promise<void>((resolve) => {
    res.status = (code: number) => ((status = code), res);
    res.json = () => (resolve(), res);
    next.mockImplementation(() => resolve());
    handler(fullReq, res, next);
  });
  return { status, next, req: fullReq };
};

describe("apiGuard", () => {
  const call = (method: string, path: string, testUser?: object) =>
    run(apiGuard, { method, path, originalUrl: path, url: path, testUser });

  it("rejects anonymous dashboard, qto, schedule and payment calls", async () => {
    for (const [m, p] of [
      ["GET", "/api/v1/dashboard/projects/get-user-projects"],
      ["DELETE", "/api/v1/dashboard/users/delete/1"],
      ["POST", "/api/v1/qto/bulk-upload"],
      ["POST", "/api/v1/scheduled-projects"],
      ["POST", "/api/v1/payments/create-checkout-session"],
      ["GET", "/API/V1/DASHBOARD/admin/users"],
    ]) {
      expect((await call(m, p)).status, p).toBe(401);
    }
  });

  it("keeps user management admin-only", async () => {
    expect((await call("GET", "/api/v1/dashboard/admin/users", user)).status).toBe(403);
    expect((await call("PUT", "/api/v1/dashboard/users/block/1", user)).status).toBe(403);
    expect((await call("GET", "/api/v1/dashboard/admin/users", admin)).next).toHaveBeenCalled();
    expect((await call("POST", "/api/v1/scheduled-projects", user)).status).toBe(403);
  });

  it("lets signed-in users reach their own dashboard routes", async () => {
    expect((await call("GET", "/api/v1/dashboard/projects/get-user-projects", user)).next).toHaveBeenCalled();
  });

  it("leaves unrelated public routes alone", async () => {
    expect((await call("GET", "/api/v1/dashboardx", undefined)).next).toHaveBeenCalled();
    expect((await call("GET", "/api/v1/hello", undefined)).next).toHaveBeenCalled();
  });
});

describe("project ownership", () => {
  it("allows the project's workspace, hides others (404), admins pass", async () => {
    const own = await run(requireProjectAccess("params"), { params: { projectId: "64b000000000000000000001" }, user });
    expect(own.next).toHaveBeenCalled();
    const other = await run(requireProjectAccess("params"), { params: { projectId: "64b000000000000000000002" }, user });
    expect(other.status).toBe(404);
    const asAdmin = await run(requireProjectAccess("query"), { query: { projectId: "64b000000000000000000002" }, user: admin });
    expect(asAdmin.next).toHaveBeenCalled();
    const bad = await run(requireProjectAccess("params"), { params: { projectId: "nope" }, user });
    expect(bad.status).toBe(400);
  });

  it("a removed member loses access to workspace projects they created", async () => {
    const removed = { _id: "u1", role: "user" };
    const r = await run(requireProjectAccess("params"), { params: { projectId: "64b000000000000000000001" }, user: removed });
    expect(r.status).toBe(404);
    const personal = await run(requireProjectAccess("params"), { params: { projectId: "64b000000000000000000003" }, user: removed });
    expect(personal.next).toHaveBeenCalled();
  });

  it("binds creation to the caller and their workspace, with or without one", async () => {
    const created = await run(bindProjectOwner, { body: { name: "P", userId: "u2", workspaceId: "w2" }, user });
    expect(created.req.body).toMatchObject({ name: "P", userId: "u1", workspaceId: "w1" });
    const alone = await run(bindProjectOwner, { body: { name: "P", workspaceId: "w2" }, user: { _id: "u3", role: "user" } });
    expect(alone.req.body).toEqual({ name: "P", userId: "u3", workspaceId: undefined });
    expect((await run(bindProjectOwner, { body: { name: "P" } })).status).toBe(401);
  });

  it("gives an admin's project an owner", async () => {
    expect((await run(bindProjectOwner, { body: { name: "P" }, user: admin })).req.body).toMatchObject({ userId: "a1", workspaceId: "w9" });
    expect((await run(bindProjectOwner, { body: { name: "P", userId: "u1" }, user: admin })).req.body).toEqual({ name: "P", userId: "u1" });
  });
});

describe("OTP rate limits", () => {
  it("blocks the 6th send for one phone number, whatever the formatting", async () => {
    const [, shared] = createOtpRateLimit({ kind: "send", scope: "login", store: createMemoryRateLimitStore() });
    for (let i = 0; i < 5; i++) {
      const r = await run(shared, { ip: `10.1.0.${i}`, body: { phoneNumber: "+41 79 123 45 67" } });
      expect(r.next).toHaveBeenCalled();
    }
    const blocked = await run(shared, { ip: "10.1.0.99", body: { phoneNumber: "+41791234567" } });
    expect(blocked.status).toBe(429);
  });

  it("counts 00- and +-prefixed forms of a number together", async () => {
    const [, shared] = createOtpRateLimit({ kind: "send", scope: "login", store: createMemoryRateLimitStore() });
    for (let i = 0; i < 5; i++) {
      const phoneNumber = i % 2 ? "0041 79 123 45 67" : "+41791234567";
      expect((await run(shared, { ip: `10.2.0.${i}`, body: { phoneNumber } })).next).toHaveBeenCalled();
    }
    expect((await run(shared, { ip: "10.2.0.9", body: { phoneNumber: "004915112345678" } })).next).toHaveBeenCalled();
    expect((await run(shared, { ip: "10.2.0.10", body: { phoneNumber: "0041791234567" } })).status).toBe(429);
  });

  it("allows 10 verify attempts per phone, then 429", async () => {
    const [, shared] = createOtpRateLimit({ kind: "verify", scope: "login", store: createMemoryRateLimitStore() });
    for (let i = 0; i < 10; i++) {
      expect((await run(shared, { ip: `10.3.0.${i}`, body: { phoneNumber: "+351912345678" } })).next).toHaveBeenCalled();
    }
    expect((await run(shared, { ip: "10.3.1.1", body: { phoneNumber: "+351 912 345 678" } })).status).toBe(429);
  });

  it("fails open when the store is down", async () => {
    const [, shared] = createOtpRateLimit({
      kind: "send",
      scope: "login",
      store: { hit: async () => { throw new Error("db down"); } },
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await run(shared, { body: { phoneNumber: "351912345678" } })).next).toHaveBeenCalled();
  });
});
