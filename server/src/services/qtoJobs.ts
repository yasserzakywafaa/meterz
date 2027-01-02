/**
 * The record of a takeoff, and running it in the background.
 *
 * A takeoff takes minutes, longer than the hosting proxy keeps an HTTP request open. So the upload only creates
 * the record and returns its id; the work runs in this process and writes its progress to the record, the client
 * polls it every few seconds and fetches the result when it is done.
 *
 * Records live in MongoDB (`takeoffs`). They hold the keys of the files and of the result in S3 (services/media.ts),
 * never the bytes. A record in a project stays as long as the project (`expiresAt: null`); any other one has a day
 * it ends on, and is deleted with its files by the daily job: never by a database index, which would leave the
 * files behind. What starts, keeps and deletes takeoffs is in services/takeoffs.ts.
 */

import crypto from "crypto";
import zlib from "zlib";
import { promisify } from "util";
import { type Filter } from "mongodb";
import { database, DBCollectionsEnum } from "../models/mongoDb";
import { Refusal } from "../utils/refusal";
import { media, putMedia } from "./media";
import type { Correction } from "./pdfTakeoff/corrections";

const gzip = promisify(zlib.gzip);

export type QtoJobKind = "pdf-takeoff" | "cad-takeoff";
export type QtoJobStatus = "queued" | "running" | "done" | "failed";

export interface QtoJobProgress {
  stage: string;
  percent: number;
  message: string;
  /** of this stage: done and total (sheets or files) */
  step?: { done: number; total: number };
  files: Array<{ fileName: string; percent: number }>;
  /** the steel counted so far without AI (PDF takeoffs), shown while the rest is read */
  steel?: { kg: number; partial: boolean; allowanceKg: number | null };
}

/** An uploaded file, as it is kept in S3. */
export interface StoredFile {
  name: string;
  size: number;
  key: string;
}

export interface QtoJob {
  _id: string;
  userId: string;
  /** The project it belongs to: whoever may open the project may open the takeoff. */
  projectId?: string | null;
  kind: QtoJobKind;
  status: QtoJobStatus;
  fileNames: string[];
  progress: QtoJobProgress;
  error?: string | null;
  /** Why it failed, when it is something the reader can change. */
  refusal?: { code: string; params: Record<string, string | number> };
  /** Its folder in S3, without the last slash. */
  media: string;
  files?: StoredFile[];
  /** All uploaded files are in S3, so the takeoff can be run again after a restart of the server. */
  stored?: boolean;
  /** What it was started with, as JSON: to run it again after a restart. */
  input?: string;
  /** How often it was taken over from a server that stopped. */
  attempts: number;
  resultKey?: string | null;
  /** What was corrected in the review since, so that opening the page again brings it back. */
  corrections?: Correction[];
  /** The bill of quantities of the project comes from this takeoff. */
  savedAt?: Date | null;
  /** Demo: the record of what its AI calls cost. */
  runId?: string;
  createdAt: Date;
  updatedAt: Date;
  /** null: stays as long as its project. */
  expiresAt: Date | null;
}

/** A running job not touched for this long is treated as lost (the heartbeat runs every 30 s). */
export const STALE_AFTER_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const PROGRESS_WRITE_MS = 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
/** A takeoff cut off by a restart is run again once. */
const MAX_ATTEMPTS = 1;

export interface JobQuery {
  userId?: string;
  /** null: outside any project */
  projectId?: string | null;
  kind?: QtoJobKind;
  runId?: string;
  /** queued or running */
  active?: boolean;
  /** not heard of since */
  silentSince?: Date;
  /** ended by then */
  expiredBy?: Date;
}

export interface QtoJobStore {
  create(job: QtoJob): Promise<void>;
  /** `attempt`: only while this is still the run that counts (another server may have taken it over). */
  update(id: string, fields: Partial<QtoJob>, attempt?: number): Promise<void>;
  get(id: string): Promise<QtoJob | null>;
  /** Newest first. */
  list(query: JobQuery): Promise<QtoJob[]>;
  /** Takes over a job whose process is gone. False when somebody else was faster. */
  claim(job: QtoJob): Promise<boolean>;
  remove(ids: string[]): Promise<void>;
}

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------

const ACTIVE: QtoJobStatus[] = ["queued", "running"];

export const memoryJobStore = (): QtoJobStore => {
  const jobs = new Map<string, QtoJob>();
  return {
    async create(job) {
      jobs.set(job._id, { ...job });
    },
    async update(id, fields, attempt) {
      const j = jobs.get(id);
      if (j && (attempt === undefined || j.attempts === attempt)) jobs.set(id, { ...j, ...fields });
    },
    async get(id) {
      const j = jobs.get(id);
      return j ? { ...j } : null;
    },
    async list({ active, silentSince, expiredBy, ...same }) {
      return [...jobs.values()]
        .filter((j) => Object.entries(same).every(([k, v]) => v === undefined || (j[k as keyof QtoJob] ?? null) === v))
        .filter((j) => !active || ACTIVE.includes(j.status))
        .filter((j) => !silentSince || j.updatedAt < silentSince)
        .filter((j) => !expiredBy || (!!j.expiresAt && j.expiresAt <= expiredBy))
        .sort((a, b) => +b.createdAt - +a.createdAt)
        .map((j) => ({ ...j }));
    },
    async claim({ _id, updatedAt }) {
      const j = jobs.get(_id);
      if (!j || !ACTIVE.includes(j.status) || +j.updatedAt !== +updatedAt) return false;
      jobs.set(_id, { ...j, attempts: j.attempts + 1, updatedAt: new Date() });
      return true;
    },
    async remove(ids) {
      ids.forEach((id) => jobs.delete(id));
    },
  };
};

export const mongoJobStore = (): QtoJobStore => {
  const col = () => database.collection<QtoJob>(DBCollectionsEnum.takeoffs);
  return {
    async create(job) {
      await col().insertOne(job);
    },
    async update(id, fields, attempt) {
      await col().updateOne({ _id: id, ...(attempt === undefined ? {} : { attempts: attempt }) }, { $set: fields });
    },
    async get(id) {
      return col().findOne({ _id: id });
    },
    async list({ active, silentSince, expiredBy, ...same }) {
      const query: Filter<QtoJob> = {
        ...Object.fromEntries(Object.entries(same).filter(([, v]) => v !== undefined)),
        ...(active ? { status: { $in: ACTIVE } } : {}),
        ...(silentSince ? { updatedAt: { $lt: silentSince } } : {}),
        // null is no date, so a takeoff of a project never matches
        ...(expiredBy ? { expiresAt: { $lte: expiredBy } } : {}),
      };
      return col().find(query).sort({ createdAt: -1 }).toArray();
    },
    async claim({ _id, updatedAt }) {
      const { matchedCount } = await col().updateOne({ _id, updatedAt, status: { $in: ACTIVE } }, { $inc: { attempts: 1 }, $set: { updatedAt: new Date() } });
      return matchedCount === 1;
    },
    async remove(ids) {
      if (ids.length) await col().deleteMany({ _id: { $in: ids } });
    },
  };
};

export const createJobIndexes = async (): Promise<void> => {
  const col = database.collection(DBCollectionsEnum.takeoffs);
  await Promise.all([
    col.createIndex({ projectId: 1, createdAt: -1 }),
    col.createIndex({ userId: 1, kind: 1, status: 1, createdAt: -1 }),
    col.createIndex({ status: 1, updatedAt: 1 }),
    col.createIndex({ expiresAt: 1 }),
    col.createIndex({ runId: 1 }, { sparse: true }),
  ]);
};

let store: QtoJobStore | undefined;

/** The store in use: MongoDB when connected, otherwise in memory. */
export const jobStore = (): QtoJobStore => {
  if (!store) store = database ? mongoJobStore() : memoryJobStore();
  return store;
};

/** Tests swap the store. */
export const setJobStore = (s: QtoJobStore | undefined) => {
  store = s;
};

// ---------------------------------------------------------------------------
// Running jobs
// ---------------------------------------------------------------------------

export interface NewJob {
  userId: string;
  kind: QtoJobKind;
  fileNames: string[];
  /** its folder in S3, given the id */
  folder: (id: string) => string;
  projectId?: string | null;
  input?: object;
  expiresAt?: Date | null;
}

export const newJob = ({ userId, kind, fileNames, folder, projectId = null, input, expiresAt = new Date(Date.now() + DAY_MS) }: NewJob): QtoJob => {
  const now = new Date();
  const _id = crypto.randomUUID();
  return {
    _id,
    userId,
    projectId,
    kind,
    status: "queued",
    fileNames,
    progress: {
      stage: "queued",
      percent: 0,
      message: "Waiting to start",
      files: fileNames.map((fileName) => ({ fileName, percent: 0 })),
    },
    error: null,
    media: folder(_id),
    files: [],
    stored: false,
    ...(input ? { input: JSON.stringify(input) } : {}),
    attempts: 0,
    resultKey: null,
    savedAt: null,
    createdAt: now,
    updatedAt: now,
    expiresAt,
  };
};

const isLost = (job: QtoJob, now: number) => ACTIVE.includes(job.status) && now - +new Date(job.updatedAt) > STALE_AFTER_MS;

/** Its process is gone, but everything it needs is in S3: another one goes on with it. */
export const canRunAgain = (job: QtoJob) => !!job.stored && !!job.input && job.attempts < MAX_ATTEMPTS;

/** A job as the client sees it: no keys, and a lost one (no heartbeat) that nobody can go on with reads as failed. */
export const publicJob = (job: QtoJob, now = Date.now()) => {
  const lost = isLost(job, now) && !canRunAgain(job);
  return {
    jobId: job._id,
    kind: job.kind,
    projectId: job.projectId ?? null,
    status: lost ? ("failed" as const) : job.status,
    progress: job.progress,
    error: lost ? "The takeoff stopped responding (the server may have restarted). Please run it again." : job.error ?? null,
    ...(job.refusal && !lost ? job.refusal : {}),
    fileNames: job.fileNames,
    /** the uploaded files that can be downloaded, by their place in this list */
    files: (job.files ?? []).map(({ name, size }) => ({ name, size })),
    saved: !!job.savedAt,
    ...(job.corrections?.length ? { corrections: job.corrections } : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
};

/** The gzipped result of a finished job; null when it is not there. */
export const readResult = async (job: QtoJob): Promise<Buffer | null> => (job.resultKey ? media().read(job.resultKey) : null);

/** The reader sees a sentence of the app; folders of this server are nobody's business. */
const withoutPaths = (message: string) => message.replace(/(?:\/[^\s/:'"]+){2,}/g, "…").slice(0, 500);

/**
 * Run `work` for a job: progress writes are throttled to one per second (plus
 * every stage change), a heartbeat keeps the job alive during long AI calls,
 * and the result is stored gzipped in S3. Never throws.
 */
export const runJob = async <T>(
  job: Pick<QtoJob, "_id" | "attempts" | "media" | "fileNames">,
  work: (report: (p: QtoJobProgress) => void) => Promise<T>,
  s: QtoJobStore = jobStore(),
): Promise<void> => {
  let lastWrite = 0;
  let lastStage = "";
  let pending: QtoJobProgress | null = null;
  let writing: Promise<void> = Promise.resolve();
  const write = (fields: Partial<QtoJob>) => {
    writing = writing
      .then(() => s.update(job._id, { ...fields, updatedAt: new Date() }, job.attempts))
      .catch((err) => console.warn(`[QTO job ${job._id}] progress write failed:`, err?.message || err));
    return writing;
  };
  const report = (p: QtoJobProgress) => {
    const now = Date.now();
    if (p.stage !== lastStage || now - lastWrite >= PROGRESS_WRITE_MS) {
      lastStage = p.stage;
      lastWrite = now;
      pending = null;
      write({ progress: p });
    } else {
      pending = p;
    }
  };
  const heartbeat = setInterval(() => {
    const p = pending;
    pending = null;
    write(p ? { progress: p } : {});
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  try {
    await write({ status: "running" });
    const result = await work(report);
    const resultKey = `${job.media}/result.json.gz`;
    try {
      await putMedia(resultKey, await gzip(Buffer.from(JSON.stringify(result))), "application/gzip", 6);
    } catch (error) {
      console.error(`❌ [takeoff ${job._id}] the result was not stored in S3:`, error instanceof Error ? error.message : error);
      throw new Refusal("notStored", "The takeoff is finished, but its result could not be stored. Please run it again in a few minutes.");
    }
    clearInterval(heartbeat);
    await write({
      status: "done",
      resultKey,
      progress: {
        stage: "done",
        percent: 100,
        message: "Done",
        files: job.fileNames.map((fileName) => ({ fileName, percent: 100 })),
      },
    });
  } catch (err) {
    clearInterval(heartbeat);
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[QTO job ${job._id}] failed:`, message);
    await write({ status: "failed", error: withoutPaths(message), ...(err instanceof Refusal ? { refusal: { code: err.code, params: err.params } } : {}) });
  }
};
