import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Enough of a collection for the queries of projects, users and workspaces. */
type Doc = Record<string, any>;
const db = vi.hoisted(() => ({ data: {} as Record<string, any[]> }));
const matches = (doc: Doc, query: Doc): boolean =>
  Object.entries(query).every(([key, want]) => {
    if (key === "$or") return (want as Doc[]).some((q) => matches(doc, q));
    const has = doc[key] ?? null;
    return want && typeof want === "object" && "$in" in want ? want.$in.some((x: unknown) => String(x) === String(has)) : String(has) === String(want);
  });
vi.mock("../../models/mongoDb", async (original) => {
  const { ObjectId } = await import("mongodb");
  const rows = (name: string) => (db.data[name] ??= []);
  const find = (name: string, query: Doc) => rows(name).filter((d) => matches(d, query));
  const set = (name: string, id: unknown, fields: Doc) => Object.assign(find(name, { _id: id })[0], fields);
  return {
    ...(await original<object>()),
    database: {
      collection: (name: string) => ({
        countDocuments: async (q: Doc) => find(name, q).length,
        find: (q: Doc) => ({ toArray: async () => find(name, q) }),
        updateMany: async (q: Doc, { $set }: Doc) => ({ modifiedCount: find(name, q).map((d) => Object.assign(d, $set)).length }),
        deleteMany: async (q: Doc) => {
          const gone = find(name, q);
          db.data[name] = rows(name).filter((d) => !gone.includes(d));
          return { deletedCount: gone.length };
        },
      }),
    },
    createDocument: async (doc: Doc, name: string) => (rows(name).push({ ...doc, _id: new ObjectId() }), rows(name).at(-1)._id),
    readDocument: async (id: unknown, name: string) => find(name, { _id: id })[0] ?? null,
    updateDocument: async (id: string, fields: Doc, name: string) => set(name, id, fields),
    updateUserInDb: async (id: string, fields: Doc) => set("users", id, fields),
    getPaginatedDocuments: async (q: Doc, name: string) => ({ results: find(name, q), paging: { totalCount: find(name, q).length } }),
    getDocumentByQueryFromDb: async (q: Doc, name: string) => find(name, q)[0] ?? null,
  };
});
vi.mock("../../services/takeoffs", () => ({ deleteTakeoffsOfProject: vi.fn() }));
vi.mock("../../services/takeoffShares", async (original) => ({ ...(await original<object>()), removeSharesOf: vi.fn() }));
// Signed in as the user in the x-user header, read fresh from the database as in the real one.
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    req.user = db.data.users.find((u) => u._id === req.get("x-user"));
    return req.user ? next() : res.status(401).json({});
  },
}));

import { apiGuard } from "../../middleware/apiGuards";
import { canAccessProject } from "../../middleware/ownership";
import END_POINTS from "../../models/endpoints";
import ProjectServices, { visibleTo } from "../../services/projectService";
import { deleteTakeoffsOfProject } from "../../services/takeoffs";
import dashboardRoutes from "../dashboardRoutes";
import knowledgeBaseRoutes from "../knowledgeBaseRoutes";
import workspaceRoutes from "../workspaceRoutes";

const { PROJECTS, OVERVIEW } = END_POINTS.DASHBOARD;
const WS = END_POINTS.WORKSPACE;
const id = (n: number) => String(n).padStart(24, "0");
let server: Server;
let base = "";
const call = async (user: string, method: string, path: string, body?: object) => {
  const answer = await fetch(base + path, { method, headers: { "x-user": user, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return { status: answer.status, json: (await answer.json()) as any };
};
const names = async (user: string, query = "") => (await call(user, "GET", PROJECTS.GET_USER_PROJECTS + query)).json.results.map((p: Doc) => p.name).sort();

beforeAll(async () => {
  const app = express();
  app.use(express.json(), apiGuard, dashboardRoutes, knowledgeBaseRoutes, workspaceRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  db.data = {
    users: [
      { _id: id(1), role: "user" }, // alone
      { _id: id(2), role: "user", workspaceId: id(90) }, // owns a workspace
      { _id: id(3), role: "user", workspaceId: id(90) }, // member
      { _id: id(4), role: "user", workspaceId: null }, // was removed from it
      { _id: id(5), role: "super_admin" },
    ],
    workspaces: [{ _id: id(90), name: "Team", ownerId: id(2), joinCode: "AB" }],
    // as they are in the database today: with a workspace, with null, without the field, without an owner
    projects: [
      { _id: id(11), name: "team", userId: id(2), workspaceId: id(90) },
      { _id: id(12), name: "by the one removed", userId: id(4), workspaceId: id(90) },
      { _id: id(13), name: "old personal", userId: id(1), workspaceId: null },
      { _id: id(14), name: "member's own", userId: id(3) },
      { _id: id(15), name: "nobody's" },
    ],
  };
});

describe("without a workspace", () => {
  it("a person signs up, makes a project and finds it", async () => {
    const made = await call(id(1), "POST", PROJECTS.CREATE_PROJECT, { name: "first" });
    expect(made.status).toBe(201);
    expect(await names(id(1))).toEqual(["first", "old personal"]);
    expect((await call(id(1), "GET", OVERVIEW.GET_PROJECTS_COUNT)).json).toEqual({ count: 2, personal: 2 });
    const one = `${PROJECTS.GET_PROJECT_BY_ID}?projectId=${made.json.results.projectId}`;
    expect((await call(id(1), "GET", one)).status).toBe(200);
    expect((await call(id(3), "GET", one)).status).toBe(404);
  });
  it("is told that the knowledge base needs a workspace", async () => {
    expect((await call(id(1), "GET", WS.KNOWLEDGE_BASE.LIST_DOCUMENTS)).status).toBe(403);
  });
  it("has nothing to share with", async () => {
    expect((await call(id(1), "POST", PROJECTS.SHARE_WITH_WORKSPACE(id(13)))).status).toBe(400);
  });
});

describe("with a workspace", () => {
  it("members see its projects and their own, whatever they ask for", async () => {
    expect(await names(id(2))).toEqual(["by the one removed", "team"]);
    expect(await names(id(3), `?workspaceId=${id(91)}`)).toEqual(["by the one removed", "member's own", "team"]);
    expect(await names(id(4))).toEqual([]);
    expect(await names(id(5))).toEqual([]);
  });
  it("lists exactly what a person may open", () => {
    for (const user of db.data.users.slice(0, 4)) {
      const listed = db.data.projects.filter((p) => matches(p, visibleTo({ userId: user._id, workspaceId: user.workspaceId ?? undefined }) as Doc));
      expect(listed).toEqual(db.data.projects.filter((p) => canAccessProject({ user } as never, p)));
    }
    expect(db.data.projects.filter((p) => matches(p, visibleTo({}) as Doc))).toEqual([]);
  });
  it("a member shares a project of their own, and only that", async () => {
    expect((await call(id(2), "POST", PROJECTS.SHARE_WITH_WORKSPACE(id(14)))).status).toBe(404);
    expect((await call(id(3), "POST", PROJECTS.SHARE_WITH_WORKSPACE(id(14)))).status).toBe(200);
    expect(await names(id(2))).toContain("member's own");
  });
  it("is made later: the projects come along only when asked", async () => {
    const made = await call(id(1), "POST", WS.CREATE, { name: " Mine " });
    expect(made.json.results).toMatchObject({ name: "Mine", ownerId: id(1) });
    expect(db.data.projects[2].workspaceId).toBeNull();
    expect(await names(id(1))).toEqual(["old personal"]);
    db.data.users[0].workspaceId = undefined;
    const other = await call(id(1), "POST", WS.CREATE, { name: "Other", moveProjects: true });
    expect(db.data.projects[2].workspaceId).toBe(String(other.json.results._id));
    expect(db.data.projects[4].workspaceId).toBeUndefined();
    expect(await names(id(1))).toEqual(["old personal"]);
  });
  it("only the owner renames it; its members keep the shared resources", async () => {
    expect((await call(id(3), "PUT", WS.UPDATE, { name: "Taken over" })).status).toBe(403);
    expect((await call(id(3), "PUT", WS.UPDATE, { resources: [] })).status).toBe(200);
    expect((await call(id(2), "PUT", WS.UPDATE, { name: "New name" })).status).toBe(200);
  });
  it("joining keeps a person's own projects private", async () => {
    expect((await call(id(1), "POST", WS.JOIN, { joinCode: "AB" })).status).toBe(200);
    expect(await names(id(1))).toEqual(["by the one removed", "old personal", "team"]);
    expect(await names(id(2))).not.toContain("old personal");
  });
});

it("an account takes only its own projects with it", async () => {
  expect(await ProjectServices.deletePersonalProjects(id(3))).toBe(1);
  expect(vi.mocked(deleteTakeoffsOfProject).mock.calls).toEqual([[id(14)]]);
  expect(await ProjectServices.deletePersonalProjects("")).toBe(0);
  expect(db.data.projects.map((p) => p.name)).toEqual(["team", "by the one removed", "old personal", "nobody's"]);
});
