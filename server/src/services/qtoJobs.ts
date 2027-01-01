/**
 * Background jobs for long QTO runs (PDF AI takeoff).
 *
 * A takeoff of a 12-sheet set makes 20+ vision calls and takes several
 * minutes, longer than the hosting proxy keeps an HTTP request open. So the
 * upload request only creates a job and returns its id; the work runs in this
 * process, writes its progress to the job, and the client polls the job every
 * few seconds and fetches the result when it is done.
 *
 * Job documents live in MongoDB (`qtoJobs`, expire after 24 h). Results can
 * be larger than a MongoDB document (sheet previews, drafts), so they are
 * stored gzipped in GridFS (`qtoJobResults`). Without a database (tests) an
 * in-memory store with the same interface is used.
 */

import crypto from "crypto";
import zlib from "zlib";
import { promisify } from "util";
import { GridFSBucket, ObjectId } from "mongodb";
import { database, DBCollectionsEnum } from "../models/mongoDb";
import type { Correction } from "./pdfTakeoff/corrections";

const gzip = promisify(zlib.gzip);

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

export interface QtoJob {
  _id: string;
  userId: string;
  /** Project the QTO runs for, so the tab of that project can resume it. */
  projectId?: string | null;
  kind: "pdf-takeoff";
  status: QtoJobStatus;
  fileNames: string[];
  progress: QtoJobProgress;
  error?: string | null;
  resultId?: string | null;
  /** What was corrected in the review since, so that opening the page again brings it back. */
  corrections?: Correction[];
  createdAt: Date;
  updatedAt: Date;
}

/** A running job not touched for this long is treated as lost (the heartbeat runs every 30 s). */
export const STALE_AFTER_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const PROGRESS_WRITE_MS = 1000;
const JOB_TTL_S = 24 * 60 * 60;

export interface QtoJobStore {
  create(job: QtoJob): Promise<void>;
  update(id: string, fields: Partial<QtoJob>): Promise<void>;
  get(id: string): Promise<QtoJob | null>;
  findActive(userId: string, kind: QtoJob["kind"], projectId?: string): Promise<QtoJob | null>;
  /** Stores the gzipped JSON result, returns its id. */
  saveResult(jobId: string, gz: Buffer): Promise<string>;
  readResult(resultId: string): Promise<Buffer | null>;
  /** Marks queued/running jobs as failed (called at startup: their process is gone). */
  failInterrupted(message: string): Promise<number>;
}

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------

export const memoryJobStore = (): QtoJobStore => {
  const jobs = new Map<string, QtoJob>();
  const results = new Map<string, Buffer>();
  return {
    async create(job) {
      jobs.set(job._id, { ...job });
    },
    async update(id, fields) {
      const j = jobs.get(id);
      if (j) jobs.set(id, { ...j, ...fields });
    },
    async get(id) {
      const j = jobs.get(id);
      return j ? { ...j } : null;
    },
    async findActive(userId, kind, projectId) {
      const active = [...jobs.values()]
        .filter((j) => j.userId === userId && j.kind === kind && (j.status === "queued" || j.status === "running"))
        .filter((j) => !projectId || j.projectId === projectId)
        .sort((a, b) => +b.createdAt - +a.createdAt);
      return active[0] ? { ...active[0] } : null;
    },
    async saveResult(jobId, gz) {
      const id = `${jobId}-result`;
      results.set(id, gz);
      return id;
    },
    async readResult(resultId) {
      return results.get(resultId) ?? null;
    },
    async failInterrupted(message) {
      let n = 0;
      for (const j of jobs.values()) {
        if (j.status === "queued" || j.status === "running") {
          Object.assign(j, { status: "failed", error: message, updatedAt: new Date() });
          n++;
        }
      }
      return n;
    },
  };
};

const RESULTS_BUCKET = "qtoJobResults";

export const mongoJobStore = (): QtoJobStore => {
  const col = () => database.collection<QtoJob>(DBCollectionsEnum.qtoJobs);
  const bucket = () => new GridFSBucket(database, { bucketName: RESULTS_BUCKET });
  return {
    async create(job) {
      await col().insertOne(job);
      // results outlive nothing: drop the ones whose job has expired
      sweepOldResults().catch(() => undefined);
    },
    async update(id, fields) {
      await col().updateOne({ _id: id }, { $set: fields });
    },
    async get(id) {
      return col().findOne({ _id: id });
    },
    async findActive(userId, kind, projectId) {
      return col().findOne(
        { userId, kind, status: { $in: ["queued", "running"] }, ...(projectId ? { projectId } : {}) },
        { sort: { createdAt: -1 } },
      );
    },
    async saveResult(jobId, gz) {
      return new Promise<string>((resolve, reject) => {
        const upload = bucket().openUploadStream(`${jobId}.json.gz`, { metadata: { jobId } });
        upload.once("finish", () => resolve(String(upload.id)));
        upload.once("error", reject);
        upload.end(gz);
      });
    },
    async readResult(resultId) {
      if (!ObjectId.isValid(resultId)) return null;
      const chunks: Buffer[] = [];
      try {
        await new Promise<void>((resolve, reject) => {
          bucket()
            .openDownloadStream(new ObjectId(resultId))
            .on("data", (c: Buffer) => chunks.push(c))
            .once("end", () => resolve())
            .once("error", reject);
        });
      } catch {
        return null;
      }
      return Buffer.concat(chunks);
    },
    async failInterrupted(message) {
      const r = await col().updateMany(
        { status: { $in: ["queued", "running"] } },
        { $set: { status: "failed", error: message, updatedAt: new Date() } },
      );
      return r.modifiedCount;
    },
  };

  async function sweepOldResults() {
    const cutoff = new Date(Date.now() - JOB_TTL_S * 1000);
    const old = await bucket().find({ uploadDate: { $lt: cutoff } }).toArray();
    for (const f of old) await bucket().delete(f._id).catch(() => undefined);
  }
};

/** Indexes for the jobs collection: owner lookup and 24 h expiry. */
export const createJobIndexes = async (): Promise<void> => {
  const col = database.collection(DBCollectionsEnum.qtoJobs);
  await col.createIndex({ userId: 1, kind: 1, status: 1, createdAt: -1 });
  await col.createIndex({ createdAt: 1 }, { expireAfterSeconds: JOB_TTL_S });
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

export const newJob = (userId: string, kind: QtoJob["kind"], fileNames: string[], projectId?: string): QtoJob => {
  const now = new Date();
  return {
    _id: crypto.randomUUID(),
    userId,
    projectId: projectId || null,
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
    resultId: null,
    createdAt: now,
    updatedAt: now,
  };
};

/** A job as the client sees it: lost jobs (no heartbeat) read as failed. */
export const publicJob = (job: QtoJob, now = Date.now()) => {
  const lost = (job.status === "running" || job.status === "queued") && now - +new Date(job.updatedAt) > STALE_AFTER_MS;
  return {
    jobId: job._id,
    kind: job.kind,
    projectId: job.projectId ?? null,
    status: lost ? ("failed" as const) : job.status,
    progress: job.progress,
    error: lost ? "The takeoff stopped responding (the server may have restarted). Please run it again." : job.error ?? null,
    fileNames: job.fileNames,
    ...(job.corrections?.length ? { corrections: job.corrections } : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
};

/**
 * Run `work` for a job: progress writes are throttled to one per second (plus
 * every stage change), a heartbeat keeps the job alive during long AI calls,
 * and the result is stored gzipped. Never throws.
 */
export const runJob = async <T>(
  jobId: string,
  work: (report: (p: QtoJobProgress) => void) => Promise<T>,
  s: QtoJobStore = jobStore(),
): Promise<void> => {
  let lastWrite = 0;
  let lastStage = "";
  let pending: QtoJobProgress | null = null;
  let writing: Promise<void> = Promise.resolve();
  const write = (fields: Partial<QtoJob>) => {
    writing = writing
      .then(() => s.update(jobId, { ...fields, updatedAt: new Date() }))
      .catch((err) => console.warn(`[QTO job ${jobId}] progress write failed:`, err?.message || err));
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
    clearInterval(heartbeat);
    await writing;
    const gz = await gzip(Buffer.from(JSON.stringify(result)));
    const resultId = await s.saveResult(jobId, gz);
    const job = await s.get(jobId);
    await write({
      status: "done",
      resultId,
      progress: {
        stage: "done",
        percent: 100,
        message: "Done",
        files: (job?.fileNames || []).map((fileName) => ({ fileName, percent: 100 })),
      },
    });
  } catch (err) {
    clearInterval(heartbeat);
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[QTO job ${jobId}] failed:`, message);
    await write({ status: "failed", error: message.slice(0, 500) });
  }
};
