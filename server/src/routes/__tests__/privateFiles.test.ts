import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Who may open which file, and what goes when something is deleted. */
type Doc = Record<string, any>;
const db = vi.hoisted(() => ({ data: {} as Record<string, any[]> }));
const matches = (doc: Doc, query: Doc): boolean =>
  Object.entries(query).every(([key, want]) => {
    const has = doc[key] ?? null;
    return want && typeof want === "object" && "$in" in want ? want.$in.some((x: unknown) => String(x) === String(has)) : String(has) === String(want);
  });
vi.mock("../../models/mongoDb", async (original) => {
  const { ObjectId } = await import("mongodb");
  const rows = (name: string) => (db.data[name] ??= []);
  const find = (name: string, query: Doc) => rows(name).filter((d) => matches(d, query));
  const remove = (name: string, query: Doc) => {
    const gone = find(name, query);
    db.data[name] = rows(name).filter((d) => !gone.includes(d));
    return { deletedCount: gone.length };
  };
  return {
    ...(await original<object>()),
    database: {
      collection: (name: string) => ({
        createIndex: async () => "",
        countDocuments: async (q: Doc) => find(name, q).length,
        find: (q: Doc) => ({ toArray: async () => find(name, q) }),
        deleteMany: async (q: Doc) => remove(name, q),
        deleteOne: async (q: Doc) => remove(name, q),
        insertOne: async () => undefined,
      }),
    },
    createDocument: async (doc: Doc, name: string) => (rows(name).push({ _id: new ObjectId(), ...doc }), rows(name).at(-1)._id),
    createBulkDocuments: async (docs: Doc[], name: string) => (rows(name).push(...docs), { insertedCount: docs.length }),
    readDocument: async (id: unknown, name: string) => find(name, { _id: id })[0] ?? null,
    getDocumentFromDb: async (id: unknown, name: string) => find(name, { _id: id })[0] ?? null,
    getDocumentsByQueryFromDb: async (q: Doc, name: string) => find(name, q),
    updateDocument: async (id: string, fields: Doc, name: string) => Object.assign(find(name, { _id: id })[0], fields),
    deleteDocument: async (id: string, name: string) => remove(name, { _id: id }).deletedCount === 1,
    deleteDocumentByQuery: async (q: Doc, name: string) => remove(name, q),
  };
});
vi.mock("../../services/takeoffShares", async (original) => ({ ...(await original<object>()), removeSharesOf: vi.fn() }));
vi.mock("../../utils/openRouterClient", () => ({ handleOpenRouterAIRequest: async () => ({ choices: [{ message: { content: "{}" } }] }) }));
const h = vi.hoisted(() => ({ cad: vi.fn() }));
vi.mock("../../services/QtoService", () => ({ default: { processMultipleFiles: h.cad, processZipFile: h.cad } }));
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    req.user = db.data.users.find((u) => u._id === req.get("x-user"));
    return req.user ? next() : res.status(401).json({});
  },
}));

import { apiGuard } from "../../middleware/apiGuards";
import END_POINTS from "../../models/endpoints";
import { memoryDeletions, memoryMediaStore, setDeletionList, setMediaStore } from "../../services/media";
import { jobStore, memoryJobStore, setJobStore } from "../../services/qtoJobs";
import { deleteUserAccount } from "../../services/userDeletionService";
import dashboardRoutes from "../dashboardRoutes";
import knowledgeBaseRoutes from "../knowledgeBaseRoutes";
import workspaceRoutes from "../workspaceRoutes";

const { PROJECTS, QTO } = END_POINTS.DASHBOARD;
const WS = END_POINTS.WORKSPACE;
const id = (n: number) => String(n).padStart(24, "0");
const [ALONE, OWNER, MEMBER, REMOVED, ADMIN, TEAM, TEAM_PROJECT, OWN_PROJECT] = [1, 2, 3, 4, 5, 90, 11, 13].map(id);
let server: Server;
let base = "";
let files: ReturnType<typeof memoryMediaStore>;
const keys = () => [...files.files.keys()].sort();
const call = (user: string, method: string, path: string, body?: FormData | object) =>
  fetch(base + path, { method, headers: { "x-user": user, ...(body && !(body instanceof FormData) ? { "content-type": "application/json" } : {}) }, body: body instanceof FormData ? body : body && JSON.stringify(body) });
const json = async (answer: Response | Promise<Response>) => (await (await answer).json()) as any;
const form = (fields: Record<string, string | [Buffer | string, string]>) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) typeof v === "string" ? body.append(k, v) : body.append(k, new Blob([v[0] as BlobPart]), v[1]);
  return body;
};
const takeoff = (user: string, projectId?: string) => call(user, "POST", QTO.BULK_UPLOAD, form({ dwgFiles: ["walls", "a.dwg"], background: "1", ...(projectId ? { projectId } : {}) }));
const done = async (user: string, projectId?: string): Promise<string> => {
  const { job } = await json(takeoff(user, projectId));
  await vi.waitFor(async () => expect((await jobStore().get(job.jobId))!).toMatchObject({ status: "done", stored: true }));
  return job.jobId;
};
const PNG = (n: number) => Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from([n])]);

beforeAll(async () => {
  const app = express();
  app.use(express.json(), apiGuard, dashboardRoutes, knowledgeBaseRoutes, workspaceRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  setMediaStore((files = memoryMediaStore()));
  setDeletionList(memoryDeletions());
  setJobStore(memoryJobStore());
  h.cad.mockReset().mockResolvedValue({ totalSteel: { weight_tonnes: 1 } });
  db.data = {
    users: [
      { _id: ALONE, role: "user" },
      { _id: OWNER, role: "user", workspaceId: TEAM },
      { _id: MEMBER, role: "user", workspaceId: TEAM },
      { _id: REMOVED, role: "user", workspaceId: null },
      { _id: ADMIN, role: "super_admin" },
    ],
    workspaces: [{ _id: TEAM, name: "Team", ownerId: OWNER, joinCode: "AB" }],
    projects: [
      { _id: TEAM_PROJECT, name: "team", userId: REMOVED, workspaceId: TEAM },
      { _id: OWN_PROJECT, name: "own", userId: ALONE, workspaceId: null },
    ],
    knowledgeDocuments: [],
    knowledgeEntries: [],
  };
});

describe("the takeoff of a project", () => {
  it("opens for whoever may open the project, and for nobody else", async () => {
    const jobId = await done(MEMBER, TEAM_PROJECT);
    const paths = [QTO.JOB, QTO.JOB_RESULT, QTO.JOB_FILE.replace(":file", "1")].map((p) => p.replace(":jobId", jobId));
    for (const path of [...paths, PROJECTS.TAKEOFFS(TEAM_PROJECT)]) {
      for (const [user, status] of [[OWNER, 200], [MEMBER, 200], [ADMIN, 200], [ALONE, 404], [REMOVED, 404], ["nobody", 401]] as const) expect([path, user, (await call(user, "GET", path)).status]).toEqual([path, user, status]);
    }
    expect(await (await call(OWNER, "GET", paths[2])).text()).toBe("walls");
    const listed = await json(call(OWNER, "GET", PROJECTS.TAKEOFFS(TEAM_PROJECT)));
    expect(listed.takeoffs).toMatchObject([{ job: { jobId, kind: "cad-takeoff", status: "done", files: [{ name: "a.dwg", size: 5 }] }, saved: null }]);
    expect(JSON.stringify(listed)).not.toMatch(/projects\/|amazonaws|"key"/);
  });
  it("outside a project is its maker's alone, for a day", async () => {
    const jobId = await done(MEMBER);
    const path = QTO.JOB.replace(":jobId", jobId);
    expect([(await call(MEMBER, "GET", path)).status, (await call(OWNER, "GET", path)).status, (await call(ADMIN, "GET", path)).status]).toEqual([200, 404, 404]);
    await jobStore().update(jobId, { expiresAt: new Date(Date.now() - 1) });
    expect((await call(MEMBER, "GET", path)).status).toBe(404);
  });
  it("cannot be started in a project of others", async () => {
    for (const project of [TEAM_PROJECT, id(77), "../x"]) expect((await takeoff(ALONE, project)).status).toBe(404);
    expect([keys(), h.cad.mock.calls]).toEqual([[], []]);
  });
  it("is one at a time for an account, and the page is told which", async () => {
    h.cad.mockReturnValue(new Promise(() => undefined));
    const first = await json(takeoff(ALONE, OWN_PROJECT));
    const second = await takeoff(ALONE, OWN_PROJECT);
    expect([second.status, await second.json()]).toMatchObject([409, { code: "takeoffRunning", job: { jobId: first.job.jobId } }]);
    expect((await takeoff(MEMBER, TEAM_PROJECT)).status).toBe(202);
  });
  it("stays when the quantities are saved from it, and goes with the project", async () => {
    const saved = await done(ALONE, OWN_PROJECT);
    const boq = { items: [] };
    expect((await call(ALONE, "PUT", PROJECTS.SAVE_PROJECT_BOQ(OWN_PROJECT), { boq, takeoffId: saved })).status).toBe(200);
    expect((await call(ALONE, "PUT", PROJECTS.SAVE_PROJECT_BOQ(OWN_PROJECT), { boq, takeoffId: { $ne: "" } })).status).toBe(200);
    expect((await jobStore().get(saved))!.savedAt).toBeTruthy();
    expect(keys()).toHaveLength(2);
    expect((await call(MEMBER, "DELETE", PROJECTS.DELETE_PROJECT(OWN_PROJECT))).status).toBe(404);
    expect(keys()).toHaveLength(2);
    expect((await call(ALONE, "DELETE", PROJECTS.DELETE_PROJECT(OWN_PROJECT))).status).toBe(200);
    expect([keys(), await jobStore().list({})]).toEqual([[], []]);
  });
  it("goes with the account, and with the workspace of its owner", async () => {
    await done(ALONE, OWN_PROJECT);
    await done(ALONE);
    await done(MEMBER, TEAM_PROJECT);
    await files.put(`workspaces/${TEAM}/logo-1.png`, PNG(1), "image/png");
    await deleteUserAccount(ALONE);
    expect(keys().every((k) => k.startsWith(`projects/${TEAM_PROJECT}/`) || k.startsWith("workspaces/"))).toBe(true);
    db.data.users = db.data.users.filter((u) => u._id !== MEMBER);
    await deleteUserAccount(OWNER);
    expect([keys(), await jobStore().list({}), db.data.projects]).toEqual([[], [], []]);
  });
});

describe("the logo of a workspace", () => {
  const send = (user: string, picture: Buffer | string, name = "logo.png") => call(user, "POST", WS.LOGO, form({ logo: [picture, name] }));
  const KB = `workspaces/${TEAM}/knowledgeBase/d1/prices.xlsx`;
  it("replaces the old logo and nothing else: the knowledge base stays", async () => {
    await files.put(KB, Buffer.from("prices"), "");
    await files.put(`workspaces/${id(91)}/logo-1.png`, PNG(9), "");
    // stored before January 2027: with its public address
    await files.put(`workspaces/${TEAM}/logo-1700000000000.png`, PNG(0), "");
    db.data.workspaces[0].logo = `https://bucket.s3.eu-central-1.amazonaws.com/meterz/meterz-prod/workspaces/${TEAM}/logo-1700000000000.png`;
    expect(Buffer.from(await (await call(MEMBER, "GET", WS.LOGO)).arrayBuffer())).toEqual(PNG(0));
    expect((await json(call(MEMBER, "GET", WS.GET))).results.logo).toBe(`${WS.LOGO}?v=1700000000000`);

    for (const n of [1, 2]) {
      const answer = await send(OWNER, PNG(n));
      expect([answer.status, (await json(answer)).results.logo]).toEqual([200, expect.stringMatching(/^\/api\/v1\/workspace\/logo\?v=\d+$/)]);
      expect(keys()).toEqual([KB, expect.stringMatching(new RegExp(`^workspaces/${TEAM}/logo-\\d+\\.png$`)), `workspaces/${id(91)}/logo-1.png`]);
      expect(Buffer.from(await (await call(MEMBER, "GET", WS.LOGO)).arrayBuffer())).toEqual(PNG(n));
      await new Promise((r) => setTimeout(r, 2));
    }
    expect(db.data.workspaces[0].logo).toMatch(/^workspaces\//);
  });
  it("stays as it was when the new one cannot be stored", async () => {
    await send(OWNER, PNG(1));
    const before = [keys(), db.data.workspaces[0].logo];
    setMediaStore({ ...files, put: async () => Promise.reject(new Error("S3 down")) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await send(OWNER, PNG(2))).status).toBe(500);
    expect([keys(), db.data.workspaces[0].logo]).toEqual(before);
  });
  it("is a picture, the owner's to change and the members' to see", async () => {
    expect((await send(MEMBER, PNG(1))).status).toBe(403);
    expect((await send(OWNER, "<svg onload='alert(1)'/>")).status).toBe(400);
    expect((await send(OWNER, Buffer.concat([PNG(1), Buffer.alloc(3 * 1024 * 1024)]))).status).toBe(400);
    expect(keys()).toEqual([]);
    await send(OWNER, PNG(1));
    expect([(await call(ALONE, "GET", WS.LOGO)).status, (await call("nobody", "GET", WS.LOGO)).status]).toEqual([404, 401]);
    const seen = await call(MEMBER, "GET", WS.LOGO);
    expect([seen.headers.get("content-type"), seen.headers.get("cache-control"), seen.headers.get("x-content-type-options")]).toEqual(["image/png", "private, max-age=3600", "nosniff"]);
    expect(JSON.stringify(await json(call(MEMBER, "GET", WS.GET)))).not.toMatch(/workspaces\/0|amazonaws/);
    // an address of something else in the record opens nothing
    db.data.workspaces[0].logo = `https://x.amazonaws.com/workspaces/${id(91)}/logo-1.png`;
    expect((await call(MEMBER, "GET", WS.LOGO)).status).toBe(404);
  });
});

describe("a knowledge base file", () => {
  it("is read with the server's own access, and no answer says where it is", async () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    const made = await json(call(MEMBER, "POST", WS.KNOWLEDGE_BASE.UPLOAD, form({ file: ["Item,Rate\nConcrete C30,120\nSteel B500,900", "أسعار prices.csv"] })));
    const docId = String(made.results._id);
    expect(made.results.fileName).toBe("أسعار prices.csv");
    expect(keys()).toEqual([`workspaces/${TEAM}/knowledgeBase/${docId}/أسعار_prices.csv`]);
    expect((await call(OWNER, "POST", WS.KNOWLEDGE_BASE.PROCESS_DOCUMENT(docId))).status).toBe(200);
    expect(db.data.knowledgeDocuments[0]).toMatchObject({ status: "processed", extractedText: expect.stringContaining("Concrete C30") });
    expect(db.data.knowledgeDocuments[0].s3Url).toBeUndefined();
    expect(fetched.mock.calls.every(([url]) => String(url).startsWith(base))).toBe(true);
    for (const answer of [made, await json(call(OWNER, "GET", WS.KNOWLEDGE_BASE.LIST_DOCUMENTS)), await json(call(OWNER, "GET", WS.KNOWLEDGE_BASE.GET_DOCUMENT(docId)))]) expect(JSON.stringify(answer)).not.toMatch(/s3Key|s3Url|knowledgeBase\//);

    expect((await call(ALONE, "GET", WS.KNOWLEDGE_BASE.GET_DOCUMENT(docId))).status).toBe(403);
    files.files.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await call(OWNER, "POST", WS.KNOWLEDGE_BASE.PROCESS_DOCUMENT(docId));
    expect(db.data.knowledgeDocuments[0]).toMatchObject({ status: "failed", processingError: expect.stringMatching(/not there any more/) });
  });
  it("goes with its document", async () => {
    const { results } = await json(call(MEMBER, "POST", WS.KNOWLEDGE_BASE.UPLOAD, form({ file: ["a,b", "a.csv"] })));
    expect((await call(MEMBER, "DELETE", WS.KNOWLEDGE_BASE.DELETE_DOCUMENT(String(results._id)))).status).toBe(200);
    expect(keys()).toEqual([]);
  });
});
