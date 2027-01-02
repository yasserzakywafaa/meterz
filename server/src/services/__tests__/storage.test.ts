import { gunzipSync, gzipSync } from "zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ pdf: vi.fn(), cad: vi.fn(), zip: vi.fn() }));
vi.mock("../PdfTakeoffService", () => ({ default: { processPdfFiles: h.pdf } }));
vi.mock("../QtoService", () => ({ default: { processMultipleFiles: h.cad, processZipFile: h.zip } }));
vi.mock("../steelTakeoff/rulebookEdits", async (original) => ({ ...(await original<object>()), currentRulebook: async () => "rules in force" }));

import { contentTypeOf, finishDeletions, media, memoryDeletions, memoryMediaStore, removeMedia, s3MediaStore, safeName, setDeletionList, setMediaStore } from "../media";
import { moveOldResults, type OldResult } from "../oldMedia";
import { DAY_MS, jobStore, memoryJobStore, newJob, publicJob, type QtoJob, readResult, setJobStore, STALE_AFTER_MS } from "../qtoJobs";
import { cleanStorage } from "../storageCleanup";
import { deleteTakeoffsOfProject, deleteTakeoffsOfUser, demoTakeoffOf, keepWithProject, recoverTakeoffs, startTakeoff, takeoffsOf } from "../takeoffs";

const P = "project1";
const upload = (name: string, text = name) => ({ originalname: name, buffer: Buffer.from(text) });
const start = (more: Partial<Parameters<typeof startTakeoff>[0]> = {}) => startTakeoff({ userId: "u1", projectId: P, kind: "cad-takeoff", uploads: [upload("a.dwg")], input: { metadata: {} }, ...more });
const finished = async (more: Partial<Parameters<typeof startTakeoff>[0]> = {}) => {
  const { job, over } = await start(more);
  await over;
  return (await jobStore().get(job._id))!;
};
const open = async (job: QtoJob) => JSON.parse(gunzipSync((await readResult(job))!).toString());
let files: ReturnType<typeof memoryMediaStore>;
const keys = () => [...files.files.keys()];
/** Each takeoff starts a little later than the one before, so that "the last one" is never a matter of the same millisecond. */
const later = () => new Promise((r) => setTimeout(r, 2));

beforeEach(() => {
  setMediaStore((files = memoryMediaStore()));
  setDeletionList(memoryDeletions());
  setJobStore(memoryJobStore());
  for (const f of [h.pdf, h.cad, h.zip]) f.mockReset().mockImplementation(async (x: unknown) => ({ read: (Array.isArray(x) ? x : [x]).map((f: any) => f.buffer.toString()) }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("files in S3", () => {
  it("are private: nothing is asked for that would let anybody else read them", async () => {
    const upload = vi.fn(async (_: object) => ({ key: "", url: "" }));
    await s3MediaStore((() => ({ upload })) as never).put("a/b", Buffer.from("x"), "text/csv");
    expect(upload).toHaveBeenCalledWith({ key: "a/b", body: Buffer.from("x"), contentType: "text/csv", cacheControl: "private, no-store", contentDisposition: "attachment" });
  });
  it("read as missing when they are gone, and as an error when the storage is down", async () => {
    const store = (error: object) => s3MediaStore((() => ({ getObjectBuffer: async () => Promise.reject(error) })) as never);
    expect(await store({ name: "NoSuchKey" }).read("a/b")).toBeNull();
    await expect(store(new Error("network")).read("a/b")).rejects.toThrow("network");
  });
  it("have names that stay inside their folder and a type of their own", () => {
    expect([safeName("../../etc/passwd"), safeName("..\\x\\plan 1.pdf"), safeName(".."), safeName("/"), safeName("مخطط.dwg")]).toEqual(["passwd", "plan_1.pdf", "_", "file", "مخطط.dwg"]);
    expect([contentTypeOf("a.PDF"), contentTypeOf("a.html"), contentTypeOf("a.svg")]).toEqual(["application/pdf", "application/octet-stream", "application/octet-stream"]);
  });
  it("are never deleted by a target that reaches too wide", async () => {
    await files.put("projects/p/x", Buffer.from(""), "");
    for (const target of ["", "/", "projects/", "projects//", "projects/undefined/", "projects/null/", "projects/../", "projects"]) await expect(removeMedia(target), target).rejects.toThrow();
    expect(keys()).toHaveLength(1);
    // a neighbour whose name only begins the same stays
    await files.put("projects/p2/x", Buffer.from(""), "");
    await removeMedia("projects/p/");
    expect(keys()).toEqual(["projects/p2/x"]);
  });
  it("that could not be deleted are deleted by the daily round", async () => {
    await files.put("projects/p/x", Buffer.from(""), "");
    setMediaStore({ ...files, remove: async () => Promise.reject(new Error("S3 down")) });
    await removeMedia("projects/p/"); // what it belongs to can be deleted all the same
    expect(keys()).toHaveLength(1);
    setMediaStore(files);
    expect(await finishDeletions()).toBe(1);
    expect([keys(), await finishDeletions()]).toEqual([[], 0]);
  });
});

describe("a takeoff", () => {
  it("keeps its files and its result in S3, and only their keys in the record", async () => {
    const job = await finished({ kind: "pdf-takeoff", uploads: [upload("a.pdf", "drawing one"), upload("b.pdf", "drawing two")], input: { metadata: {}, options: { upliftMap: { beam: 0.1 } } } });
    const folder = `projects/${P}/takeoffs/${job._id}`;
    expect(keys().sort()).toEqual([`${folder}/files/1-a.pdf`, `${folder}/files/2-b.pdf`, `${folder}/result.json.gz`]);
    expect(job).toMatchObject({ status: "done", resultKey: `${folder}/result.json.gz`, files: [{ name: "a.pdf", size: 11, key: `${folder}/files/1-a.pdf` }, {}], expiresAt: null });
    expect(JSON.stringify(job)).not.toContain("drawing");
    expect(await open(job)).toEqual({ read: ["drawing one", "drawing two"] });
    expect(h.pdf.mock.calls[0][2]).toEqual({ upliftMap: { beam: 0.1 }, steelRulebook: "rules in force" });
    expect(JSON.stringify(publicJob(job))).not.toMatch(/projects\/|result\.json/);
  });
  it("runs again after a restart, from its files, and once only", async () => {
    let go: () => void = () => undefined;
    h.cad.mockImplementationOnce(() => new Promise(() => undefined)); // the server stops in the middle
    const { job } = await start({ uploads: [upload("a.dwg", "walls")], input: { metadata: { discipline: "x" }, overrides: { enableTextMining: true } } });
    await vi.waitFor(async () => expect((await jobStore().get(job._id))!.stored).toBe(true));
    expect(await recoverTakeoffs()).toEqual([]); // it still shows signs of life
    const silent = { updatedAt: new Date(Date.now() - STALE_AFTER_MS - 1) };
    await jobStore().update(job._id, silent);
    expect(publicJob((await jobStore().get(job._id))!).status).toBe("running"); // the page keeps waiting
    h.cad.mockImplementationOnce((f) => new Promise((r) => (go = () => r({ again: f[0].buffer.toString() }))));
    const again = await recoverTakeoffs();
    expect(again).toHaveLength(1);
    expect(await recoverTakeoffs()).toEqual([]);
    await vi.waitFor(() => expect(h.cad).toHaveBeenCalledTimes(2));
    expect(h.cad.mock.calls[1].slice(1)).toEqual([{ discipline: "x" }, { enableTextMining: true }]);
    go();
    await again[0];
    expect(await open((await jobStore().get(job._id))!)).toEqual({ again: "walls" });

    h.cad.mockImplementation(() => new Promise(() => undefined));
    const second = (await start()).job;
    await vi.waitFor(async () => expect((await jobStore().get(second._id))!.stored).toBe(true));
    await jobStore().update(second._id, silent);
    await recoverTakeoffs();
    await vi.waitFor(() => expect(h.cad).toHaveBeenCalledTimes(4));
    await jobStore().update(second._id, silent);
    expect(publicJob((await jobStore().get(second._id))!).status).toBe("failed");
    expect(await recoverTakeoffs()).toEqual([]);
    expect(await jobStore().get(second._id)).toMatchObject({ status: "failed", expiresAt: expect.any(Date) });
  });
  it("whose first server comes back late does not write over the second run", async () => {
    let late: (r: object) => void = () => undefined;
    h.cad.mockImplementationOnce(() => new Promise((r) => (late = r)));
    const { job, finished: first } = await start();
    await vi.waitFor(async () => expect((await jobStore().get(job._id))!.stored).toBe(true));
    await jobStore().update(job._id, { updatedAt: new Date(Date.now() - STALE_AFTER_MS - 1) });
    h.cad.mockRejectedValueOnce(new Error("second run failed"));
    await Promise.all(await recoverTakeoffs());
    late({});
    await first;
    expect((await jobStore().get(job._id))!.status).toBe("failed");
  });
  it("leaves nothing behind when its project is deleted while it runs", async () => {
    let end: (r: object) => void = () => undefined;
    h.cad.mockImplementationOnce(() => new Promise((r) => (end = r)));
    const { over } = await start();
    await vi.waitFor(() => expect(h.cad).toHaveBeenCalled());
    await deleteTakeoffsOfProject(P);
    end({});
    await over;
    expect([keys(), await jobStore().list({})]).toEqual([[], []]);
  });
  it("says nothing of the folders of the server when it fails, and goes after a day", async () => {
    h.cad.mockRejectedValueOnce(new Error("parser: /tmp/qto_ab/x.dwg not readable"));
    const job = await finished();
    expect([job.status, job.error, +job.expiresAt! > Date.now()]).toEqual(["failed", "parser: … not readable", true]);
  });
});

describe("a project", () => {
  it("keeps the last takeoff of each kind and the one in its bill of quantities, and no other", async () => {
    const pdf = await finished({ kind: "pdf-takeoff" });
    const a = await finished();
    await later();
    const b = await finished();
    expect(await jobStore().get(a._id)).toBeNull();
    await keepWithProject(P, "u1", b._id);
    await later();
    const c = await finished();
    const shown = await takeoffsOf(P);
    expect(shown.map((t) => [t.job._id, t.saved?._id])).toEqual([[pdf._id, undefined], [c._id, b._id]]);
    await keepWithProject(P, "u1", c._id);
    expect((await jobStore().list({ projectId: P })).map((j) => j._id).sort()).toEqual([pdf._id, c._id].sort());
    expect(new Set(keys().map((k) => k.split("/")[3]))).toEqual(new Set([pdf._id, c._id]));
    // one that failed replaces nothing
    h.cad.mockRejectedValueOnce(new Error("no"));
    await finished();
    expect((await takeoffsOf(P))[1].job._id).toBe(c._id);
  });
  it("takes its files with it, and leaves those of others", async () => {
    await finished();
    const other = await finished({ projectId: "project10" });
    await deleteTakeoffsOfProject(P);
    expect((await jobStore().list({})).map((j) => j._id)).toEqual([other._id]);
    expect(keys().every((k) => k.startsWith("projects/project10/"))).toBe(true);
  });
  it("made from a demo takeoff gets a copy of its drawings", async () => {
    const demo = await finished({ userId: "demo", projectId: undefined, uploads: [upload("a.dwg", "walls")] });
    await keepWithProject(P, "u1", demo._id);
    const [{ job }] = await takeoffsOf(P);
    expect(job).toMatchObject({ userId: "u1", projectId: P, expiresAt: null, savedAt: expect.any(Date) });
    expect((await media().read(job.files![0].key))!.toString()).toBe("walls");
    expect(await open(job)).toMatchObject({ read: ["walls"] });
    expect(await jobStore().get(demo._id)).toMatchObject({ userId: "demo", projectId: null });
    await deleteTakeoffsOfProject(P);
    expect(keys().every((k) => k.startsWith("demo/"))).toBe(true);
  });
  it("cannot take over a takeoff of somebody else", async () => {
    const other = await finished({ projectId: "project2", userId: "u2" });
    await keepWithProject(P, "u1", other._id);
    expect(await takeoffsOf(P)).toEqual([]);
    expect((await jobStore().get(other._id))!.savedAt).toBeNull();
  });
});

it("an account takes its takeoffs outside projects with it", async () => {
  const mine = await finished({ projectId: undefined });
  expect(mine.media).toBe(`users/u1/takeoffs/${mine._id}`);
  const inProject = await finished();
  await deleteTakeoffsOfUser("u1");
  expect((await jobStore().list({})).map((j) => j._id)).toEqual([inProject._id]);
  expect(keys().some((k) => k.startsWith("users/"))).toBe(false);
});

describe("the daily round", () => {
  const none = (async function* () {})() as AsyncIterable<OldResult>;
  it("deletes demo takeoffs after 30 days, also files without a record, and nothing of a project", async () => {
    const demo = await finished({ userId: "demo", projectId: undefined });
    const day = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10);
    for (const key of [`demo/${day(31)}/old/1-a.dwg`, `demo/${day(200)}/old/1-a.dwg`, `demo/${day(29)}/x/1-a.dwg`, "demo/readme/x"]) await files.put(key, Buffer.from(""), "");
    const own = await finished({ projectId: undefined });
    const kept = await finished();
    await cleanStorage();
    expect(keys().filter((k) => k.startsWith("demo/")).map((k) => k.split("/")[1]).sort()).toEqual([day(29), day(0), day(0), "readme"].sort());
    await cleanStorage(new Date(Date.now() + 2 * DAY_MS));
    expect(await jobStore().get(own._id)).toBeNull();
    expect(await jobStore().get(demo._id)).not.toBeNull();
    await cleanStorage(new Date(Date.now() + 30 * DAY_MS + 1000));
    expect((await jobStore().list({})).map((j) => j._id)).toEqual([kept._id]);
    expect(keys().filter((k) => !k.startsWith("demo/")).every((k) => k.startsWith(`projects/${P}/`))).toBe(true);
    await cleanStorage(new Date(Date.now() + 400 * DAY_MS));
    expect(await open(kept)).toBeTruthy();
  });
  it("goes on when one part of it fails", async () => {
    await finished({ projectId: undefined });
    setMediaStore({ ...files, list: async (p) => (p === "demo/" ? Promise.reject(new Error("S3 down")) : files.list(p)) });
    expect(await cleanStorage(new Date(Date.now() + 2 * DAY_MS))).toMatchObject({ demoDays: "failed", expiredTakeoffs: 1 });
  });

  it("moves results out of the database: S3 first, deleted only then", async () => {
    const now = new Date();
    const removed: string[] = [];
    const old = (name: string, takeoff: OldResult["takeoff"], until = new Date(+now + DAY_MS)): OldResult => ({ takeoff, until, read: async () => gzipSync(JSON.stringify({ name })), remove: async () => void removed.push(name) });
    const all = async function* () {
      yield old("in a project", { _id: "j1", userId: "u1", projectId: P, kind: "pdf-takeoff", fileNames: ["a.pdf"], createdAt: now });
      yield old("of a demo", { _id: "j2", userId: "demo", kind: "pdf-takeoff", fileNames: ["a.pdf"], createdAt: now });
      yield old("for the admin page", { _id: "j2", runId: "r2", userId: "demo", kind: "pdf-takeoff", fileNames: [], createdAt: now });
      yield old("admin only", { runId: "r3", userId: "demo", kind: "cad-takeoff", fileNames: [], createdAt: now });
      yield old("over", { _id: "j4", userId: "u1", kind: "pdf-takeoff", fileNames: [], createdAt: now }, new Date(+now - 1));
      yield old("unknown", null);
    };
    setMediaStore({ ...files, put: async () => Promise.reject(new Error("S3 down")) });
    expect(await moveOldResults(all())).toEqual({ moved: 0, over: 2, left: 4 });
    expect(removed.splice(0)).toEqual(["over", "unknown"]);
    setMediaStore(files);
    expect(await moveOldResults(all())).toEqual({ moved: 4, over: 2, left: 0 });
    expect(await open((await jobStore().get("j1"))!)).toEqual({ name: "in a project" });
    expect((await takeoffsOf(P))[0].job).toMatchObject({ _id: "j1", expiresAt: null });
    expect(await open((await demoTakeoffOf("r2"))!)).toEqual({ name: "of a demo" });
    expect(await open((await demoTakeoffOf("r3"))!)).toEqual({ name: "admin only" });
    expect(+(await demoTakeoffOf("r3"))!.expiresAt!).toBe(+now + 30 * DAY_MS);
    expect(await moveOldResults(none)).toEqual({ moved: 0, over: 0, left: 0 });
  });
});

it("a record made for a takeoff names its folder", () => {
  const job = newJob({ userId: "u", kind: "cad-takeoff", fileNames: ["a"], folder: (id) => `x/${id}` });
  expect(job.media).toBe(`x/${job._id}`);
  expect(+job.expiresAt!).toBeGreaterThan(Date.now());
});
