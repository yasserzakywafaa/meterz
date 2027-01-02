/**
 * Takeoffs from the upload to their deletion, for the dashboard and the demo alike, whatever the kind of file:
 * the uploaded files and the result go to S3, the record (qtoJobs.ts) keeps their keys, the work runs in the
 * background and is taken up again when the server stopped in the middle of it.
 *
 * What a project keeps: of PDF drawings and of DWG files / models the last takeoff each, and the one its bill of
 * quantities was saved from. One that is neither any more goes, with its files, when a newer one is finished.
 */

import path from "path";
import { gunzipSync } from "zlib";
import CONFIG from "../config";
import type { PdfTakeoffOptions } from "../models/types/pdfTakeoff";
import type { QtoOverrides } from "../models/types/qto";
import { type AiRunOptions, currentAiRun, demoMoneyLeft, type RunFound, withAiRun } from "./ai/run";
import { contentTypeOf, media, putMedia, removeMedia, safeName } from "./media";
import PdfTakeoffService from "./PdfTakeoffService";
import QtoService from "./QtoService";
import { canRunAgain, DAY_MS, jobStore, newJob, publicJob, type QtoJob, type QtoJobKind, type QtoJobProgress, runJob, STALE_AFTER_MS, type StoredFile } from "./qtoJobs";
import { currentRulebook } from "./steelTakeoff/rulebookEdits";
import { DEMO_OWNER } from "./takeoffShares";

/** What a takeoff is started with, besides its files. */
export interface TakeoffInput {
  zip?: boolean;
  metadata: Parameters<typeof QtoService.processMultipleFiles>[1];
  overrides?: QtoOverrides;
  /** PDF drawings; the steel rules are those in force when it runs */
  options?: PdfTakeoffOptions;
}

export type Upload = Pick<Express.Multer.File, "buffer" | "originalname">;

// ── Where things are ─────────────────────────────────────────────────────

const projectFolder = (projectId: string) => `projects/${projectId}/`;
const userFolder = (userId: string) => `users/${userId}/`;
export const DEMO_FOLDER = "demo/";

const folderFor = (userId: string, projectId?: string | null, now = new Date()) => (id: string) =>
  userId === DEMO_OWNER
    ? `${DEMO_FOLDER}${now.toISOString().slice(0, 10)}/${id}`
    : projectId
      ? `${projectFolder(projectId)}takeoffs/${id}`
      : `${userFolder(userId)}takeoffs/${id}`;

/** Of a takeoff in a project: none. */
const endOf = (userId: string, projectId?: string | null, now = Date.now()): Date | null =>
  userId === DEMO_OWNER ? new Date(now + CONFIG.DEMO.KEEP_RESULTS_DAYS * DAY_MS) : projectId ? null : new Date(now + DAY_MS);

// ── Running ──────────────────────────────────────────────────────────────

const typesOf = (names: string[]) => [...new Set(names.map((n) => path.extname(n).slice(1, 6).toLowerCase()))].filter((t) => /^[a-z]+$/.test(t)).sort();

/** What the AI may cost in this takeoff. A demo has its own limit, or what is left of the day. */
const aiRunOf = async ({ _id, userId, kind, fileNames }: QtoJob): Promise<AiRunOptions> => {
  const pdf = kind === "pdf-takeoff";
  const about = { kind: pdf ? "pdf" : "cad", files: fileNames.length, jobId: _id } as const;
  if (userId !== DEMO_OWNER)
    return { ...about, surface: "app", userId, limitUsd: CONFIG.AI.LIMIT_USD, limitUsdPerSheet: CONFIG.AI.LIMIT_USD_PER_SHEET, lastPlanMayGoOver: true, maxSheets: CONFIG.PDF_TAKEOFF.MAX_SHEETS };
  return {
    ...about,
    surface: "demo",
    types: typesOf(fileNames),
    always: true,
    limitUsd: await demoMoneyLeft(pdf ? CONFIG.AI.DEMO_LIMIT_USD : CONFIG.AI.DEMO_LIMIT_USD_CAD, CONFIG.AI.DEMO_LIMIT_USD_PER_DAY),
    ...(pdf ? { limitUsdPerSheet: CONFIG.AI.DEMO_LIMIT_USD_PER_SHEET } : {}),
    maxSheets: CONFIG.DEMO.MAX_SHEETS,
  };
};

interface Measured {
  totalSteel?: { weight_tonnes: number };
  totalConcrete?: { volume_m3: number };
  steel?: { partial?: boolean } | null;
  steelGaps?: unknown[];
}
const foundIn = (r: Measured): RunFound => ({
  steelT: r.totalSteel?.weight_tonnes ?? 0,
  partial: !!r.steel?.partial || !!r.steelGaps?.length,
  concreteM3: r.totalConcrete?.volume_m3 ?? 0,
});

/** Demo: notes in the run what was measured, and in the result which run it is, so that a link to these numbers belongs to it. */
const noted = async <T extends object>(job: QtoJob, result: T): Promise<T & { runId?: string }> => {
  const run = currentAiRun();
  if (job.userId !== DEMO_OWNER || !run) return result;
  run.found = foundIn(result as Measured);
  await jobStore().update(job._id, { runId: run.id });
  return { ...result, runId: run.id };
};

const measure = async (job: QtoJob, uploads: Upload[], report: (p: QtoJobProgress) => void): Promise<object> => {
  const files = uploads as Express.Multer.File[];
  const { zip, metadata, overrides, options } = JSON.parse(job.input!) as TakeoffInput;
  if (job.kind === "pdf-takeoff")
    return PdfTakeoffService.processPdfFiles(files, metadata, { ...options, steelRulebook: await currentRulebook() }, undefined, report);
  report({ stage: "measure", percent: 1, message: "Measuring", files: job.fileNames.map((fileName) => ({ fileName, percent: 0 })) });
  return zip ? QtoService.processZipFile(files[0], metadata, overrides) : QtoService.processMultipleFiles(files, metadata, overrides);
};

/** The uploaded files, as they came. The takeoff works from memory, so a file that could not be stored does not stop it. */
const storeUploads = async (job: QtoJob, uploads: Upload[]): Promise<void> => {
  const stored = await Promise.all(
    uploads.map(async ({ originalname: name, buffer }, i): Promise<StoredFile | null> => {
      const key = `${job.media}/files/${i + 1}-${safeName(name)}`;
      try {
        await putMedia(key, buffer, contentTypeOf(name));
        return { name, size: buffer.length, key };
      } catch (error) {
        console.error(`❌ [takeoff ${job._id}] file ${i + 1} of ${uploads.length} was not stored in S3:`, error instanceof Error ? error.message : error);
        return null;
      }
    }),
  );
  const files = stored.filter((f) => f !== null);
  await jobStore().update(job._id, { files, stored: files.length === uploads.length });
};

/** Deleted while it was still running (with its project or account): what was written after that goes too. */
const dropIfDeleted = async (job: QtoJob): Promise<QtoJob | null> => {
  const now = await jobStore().get(job._id);
  if (!now) await removeMedia(`${job.media}/`);
  return now;
};

const run = async (job: QtoJob, uploads: Upload[]): Promise<void> => {
  await runJob(job, async (report) => withAiRun(await aiRunOf(job), async () => noted(job, await measure(job, uploads, report))));
  const ended = await dropIfDeleted(job);
  if (!ended?.projectId) return;
  // one that failed is of no use to the project: its files stay for a day, in case somebody asks why
  if (ended.status === "failed") await jobStore().update(job._id, { expiresAt: new Date(Date.now() + DAY_MS) });
  if (ended.status === "done") await dropReplaced(ended.projectId);
};

const calmly = (what: string, job: QtoJob, work: Promise<void>): Promise<void> =>
  work.catch((error) => console.error(`❌ [takeoff ${job._id}] ${what}:`, error instanceof Error ? error.message : error));

export interface StartTakeoff {
  userId: string;
  projectId?: string | null;
  kind: QtoJobKind;
  uploads: Upload[];
  input: TakeoffInput;
}
/** Starts it and returns at once. `finished`: the result is there (or it failed). `over`: its files are stored too. Neither ever rejects. */
export const startTakeoff = async ({ userId, projectId, kind, uploads, input }: StartTakeoff): Promise<{ job: QtoJob; finished: Promise<void>; over: Promise<void> }> => {
  const job = newJob({ userId, kind, projectId, input, fileNames: uploads.map((f) => f.originalname), folder: folderFor(userId, projectId), expiresAt: endOf(userId, projectId) });
  await jobStore().create(job);
  const storing = calmly("files", job, storeUploads(job, uploads).then(async () => void (await dropIfDeleted(job))));
  const finished = calmly("run", job, run(job, uploads));
  return { job, finished, over: Promise.all([storing, finished]).then(() => undefined) };
};

const RECOVER_AT_ONCE = 2;
/**
 * Takeoffs whose server stopped in the middle (a restart, a new version): run again from the files in S3, once.
 * The AI answers of the first run are stored, so they are not paid for twice.
 */
export const recoverTakeoffs = async (): Promise<Promise<void>[]> => {
  const lost = await jobStore().list({ active: true, silentSince: new Date(Date.now() - STALE_AFTER_MS) });
  const again: Promise<void>[] = [];
  for (const job of lost) {
    const possible = canRunAgain(job);
    if (possible && again.length >= RECOVER_AT_ONCE) continue;
    if (!(await jobStore().claim(job))) continue;
    const mine = { ...job, attempts: job.attempts + 1 };
    console.warn(`⚠ [takeoff ${job._id}] was interrupted by a restart: ${possible ? "running it again" : "it cannot go on"}`);
    if (!possible) {
      await jobStore().update(job._id, { status: "failed", error: "The server restarted during the takeoff. Please run it again.", updatedAt: new Date(), ...(job.projectId ? { expiresAt: new Date(Date.now() + DAY_MS) } : {}) });
      continue;
    }
    again.push(calmly("run again", mine, runAgain(mine)));
  }
  return again;
};
const runAgain = async (job: QtoJob): Promise<void> => {
  const uploads = await Promise.all((job.files ?? []).map(async ({ name, key }) => ({ originalname: name, buffer: await media().read(key) })));
  const all = uploads.filter((u): u is Upload => !!u.buffer);
  if (all.length < uploads.length) await jobStore().update(job._id, { status: "failed", error: "The files are not there any more.", updatedAt: new Date() });
  else await run(job, all);
};

// ── What a project keeps ─────────────────────────────────────────────────

const KINDS: QtoJobKind[] = ["pdf-takeoff", "cad-takeoff"];

/** Of the takeoffs of a project (newest first): the finished ones that are neither the last of their kind nor saved. */
export const replacedOf = (jobs: QtoJob[]): QtoJob[] => {
  const done = jobs.filter((j) => j.status === "done");
  const last = KINDS.map((kind) => done.find((j) => j.kind === kind));
  return done.filter((j) => !j.savedAt && !last.includes(j));
};

/** Takeoffs with their files. The record goes last: a file that cannot be deleted now is on the list of the daily job. */
export const deleteTakeoffs = async (jobs: QtoJob[]): Promise<number> => {
  for (const job of jobs) {
    await removeMedia(`${job.media}/`);
    await jobStore().remove([job._id]);
  }
  return jobs.length;
};

const dropReplaced = async (projectId: string) => deleteTakeoffs(replacedOf(await jobStore().list({ projectId })));

/** What the project page opens: of each kind the takeoff that runs, else the last one. `saved`: the one in the bill of quantities, when that is an older one. */
export const takeoffsOf = async (projectId: string): Promise<Array<{ job: QtoJob; saved: QtoJob | null }>> => {
  const jobs = await jobStore().list({ projectId });
  return KINDS.flatMap((kind) => {
    const ofKind = jobs.filter((j) => j.kind === kind);
    const job = ofKind.find((j) => ["queued", "running"].includes(publicJob(j).status)) ?? ofKind.find((j) => j.status === "done");
    return job ? [{ job, saved: ofKind.find((j) => j !== job && !!j.savedAt) ?? null }] : [];
  });
};

/** A demo takeoff its visitor keeps as a project: a copy of its files and result, which then belongs to the project. */
const adopt = async (demo: QtoJob, projectId: string, userId: string): Promise<QtoJob | null> => {
  const copy: QtoJob = {
    ...newJob({ userId, projectId, kind: demo.kind, fileNames: demo.fileNames, folder: folderFor(userId, projectId), expiresAt: null }),
    status: "done",
    progress: demo.progress,
    corrections: demo.corrections,
  };
  const move = async (key: string) => {
    const body = await media().read(key);
    if (!body) return null;
    const to = copy.media + key.slice(demo.media.length);
    await putMedia(to, body, contentTypeOf(key));
    return to;
  };
  copy.resultKey = demo.resultKey ? await move(demo.resultKey) : null;
  if (!copy.resultKey) return null;
  for (const file of demo.files ?? []) {
    const key = await move(file.key);
    if (key) copy.files!.push({ ...file, key });
  }
  await jobStore().create(copy);
  return copy;
};

/** The bill of quantities of a project was saved from this takeoff: it stays as long as the project does. */
export const keepWithProject = async (projectId: string, userId: string, takeoffId: string): Promise<void> => {
  const found = await jobStore().get(takeoffId);
  if (!found || found.status !== "done") return;
  const job = found.projectId === projectId ? found : found.userId === DEMO_OWNER ? await adopt(found, projectId, userId) : null;
  if (!job) return;
  for (const other of await jobStore().list({ projectId })) if (other.savedAt && other._id !== job._id) await jobStore().update(other._id, { savedAt: null });
  await jobStore().update(job._id, { savedAt: new Date(), expiresAt: null });
  await dropReplaced(projectId);
};

// ── Deleting with what they belong to ────────────────────────────────────

const deleteFolder = async (jobs: QtoJob[], folder: string) => {
  // the records first: a takeoff that still runs then sees that it is not wanted any more
  await jobStore().remove(jobs.map((j) => j._id));
  await removeMedia(folder);
};
export const deleteTakeoffsOfProject = async (projectId: string) => deleteFolder(await jobStore().list({ projectId }), projectFolder(projectId));
/** Those outside any project; the ones in a project go with it. */
export const deleteTakeoffsOfUser = async (userId: string) => deleteFolder(await jobStore().list({ userId, projectId: null }), userFolder(userId));

/** For the admin page of a demo takeoff. */
export const demoTakeoffOf = async (runId: string): Promise<QtoJob | null> => (await jobStore().list({ userId: DEMO_OWNER, runId }))[0] ?? null;

/** Puts a result made before January 2027, kept in the database, where results are now (services/oldMedia.ts). */
export const bringOver = async (old: Pick<QtoJob, "userId" | "kind" | "fileNames" | "createdAt"> & Partial<QtoJob>, gz: Buffer): Promise<void> => {
  const { userId, kind, fileNames, projectId = null, createdAt } = old;
  const job: QtoJob = { ...newJob({ userId, kind, fileNames, projectId, folder: folderFor(userId, projectId, createdAt), expiresAt: endOf(userId, projectId, +createdAt) }), ...old, status: "done" };
  job.media = folderFor(userId, projectId, createdAt)(job._id);
  job.resultKey = `${job.media}/result.json.gz`;
  gunzipSync(gz);
  await putMedia(job.resultKey, gz, "application/gzip");
  await jobStore().create(job);
};
