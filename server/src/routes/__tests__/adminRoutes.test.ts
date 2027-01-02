import type { Server } from "http";
import type { AddressInfo } from "net";
import { gzipSync } from "zlib";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Signed in as the role in the x-role header; nobody without it.
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const role = req.get("x-role");
    if (!role) return res.status(401).json({ message: "Unauthorized" });
    req.user = { _id: `id-${role}`, role, workspaceId: "w1" };
    next();
  },
}));
const page = { results: [], paging: { pageNumber: 1, pageSize: 10, totalCount: 0, totalPagesCount: 0 } };
vi.mock("../../services/adminService", async (original) => ({
  ...(await original<object>()),
  listProjects: vi.fn(async () => page),
  listWorkspaces: vi.fn(async () => page),
  demoSummary: vi.fn(async () => ({ days: 30 })),
  listDemoRuns: vi.fn(async () => page),
  readDemoRun: vi.fn(async (id: string) => (id === "known" ? { id } : null)),
  listDemoLinks: vi.fn(async () => page),
}));

import { apiGuard } from "../../middleware/apiGuards";
import END_POINTS from "../../models/endpoints";
import { listProjects, readPage } from "../../services/adminService";
import { memoryMediaStore, setMediaStore } from "../../services/media";
import { jobStore } from "../../services/qtoJobs";
import { bringOver, deleteTakeoffs, demoTakeoffOf } from "../../services/takeoffs";
import dashboardRoutes from "../dashboardRoutes";

let server: Server;
let base = "";
const get = (path: string, role?: string) => fetch(base + path, { headers: role ? { "x-role": role } : {} });
const { PROJECTS, WORKSPACES, DEMOS } = END_POINTS.DASHBOARD.ADMIN;
const PATHS = [PROJECTS.GET_ALL_PROJECTS, WORKSPACES, DEMOS.SUMMARY, DEMOS.RUNS, DEMOS.RUN.replace(":runId", "known"), DEMOS.RESULT.replace(":runId", "known"), DEMOS.LINKS];

const keep = () => bringOver({ userId: "demo", runId: "known", kind: "cad-takeoff", fileNames: [], createdAt: new Date() }, gzipSync(JSON.stringify({ totalSteel: { weight_tonnes: 2 } })));

beforeAll(async () => {
  setMediaStore(memoryMediaStore());
  await keep();
  const app = express();
  app.use(apiGuard);
  app.use(dashboardRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

describe("the admin pages", () => {
  it.each(PATHS)("%s answers admins only", async (path) => {
    vi.mocked(listProjects).mockClear();
    expect((await get(path)).status).toBe(401);
    expect((await get(path, "user")).status).toBe(403);
    // however the address is written
    expect((await get(path.replace("/admin/", "/ADMIN/"), "user")).status).toBe(403);
    expect((await get(`${path}/`, "user")).status).toBe(403);
    expect(listProjects).not.toHaveBeenCalled();
    for (const role of ["admin", "super_admin"]) {
      const answer = await get(path, role);
      expect(answer.status).toBe(200);
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("says when a demo takeoff is not there", async () => {
    expect((await get(DEMOS.RUN.replace(":runId", "other"), "admin")).status).toBe(404);
  });

  it("gives the full result of a demo takeoff while it is kept", async () => {
    const read = (id: string) => get(DEMOS.RESULT.replace(":runId", id), "admin");
    expect(await (await read("known")).json()).toEqual({ totalSteel: { weight_tonnes: 2 } });
    expect((await read("other")).status).toBe(404);
    await deleteTakeoffs([(await demoTakeoffOf("known"))!]);
    expect(await jobStore().list({ userId: "demo" })).toEqual([]);
    expect((await read("known")).status).toBe(404);
    await keep();
  });
});

describe("a page of a list", () => {
  it("takes only what it knows from the address", () => {
    expect(readPage({}, ["createdAt", "name"])).toEqual({ pageNumber: 1, pageSize: 10, q: "", sort: "createdAt", ascending: false });
    expect(readPage({ pageNumber: "3", pageSize: "5000", q: "  villa ", sort: "name", order: "asc" }, ["createdAt", "name"])).toEqual({ pageNumber: 3, pageSize: 100, q: "villa", sort: "name", ascending: true });
    expect(readPage({ pageNumber: "-1", pageSize: "x", q: { $ne: "" }, sort: "$where" }, ["createdAt"])).toEqual({ pageNumber: 1, pageSize: 10, q: "", sort: "createdAt", ascending: false });
  });
});
