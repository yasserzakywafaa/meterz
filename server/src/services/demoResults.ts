/**
 * What a demo takeoff showed its visitor, kept for the admin page of that takeoff: the whole result with its
 * drawings, gzipped in GridFS and named after the run record (`aiRuns`), for DEMO_KEEP_RESULTS_DAYS. Older ones
 * are dropped whenever a new one comes. Records from before this was kept have none, and the page says so.
 */
import { promisify } from "util";
import zlib from "zlib";
import { GridFSBucket } from "mongodb";
import CONFIG from "../config";
import { database } from "../models/mongoDb";

const gzip = promisify(zlib.gzip);

export interface DemoResultStore {
  save: (runId: string, gz: Buffer) => Promise<void>;
  read: (runId: string) => Promise<Buffer | null>;
  has: (runId: string) => Promise<boolean>;
  removeBefore: (date: Date) => Promise<void>;
}

export const memoryDemoResults = (): DemoResultStore => {
  const kept = new Map<string, { gz: Buffer; at: Date }>();
  return {
    save: async (id, gz) => void kept.set(id, { gz, at: new Date() }),
    read: async (id) => kept.get(id)?.gz ?? null,
    has: async (id) => kept.has(id),
    removeBefore: async (date) => kept.forEach(({ at }, id) => at < date && kept.delete(id)),
  };
};

const mongoDemoResults = (): DemoResultStore => {
  const bucket = () => new GridFSBucket(database, { bucketName: "demoResults" });
  const find = async (filename: string) => (await bucket().find({ filename }).limit(1).toArray())[0];
  return {
    save: (runId, gz) => new Promise((done, failed) => void bucket().openUploadStream(runId).once("finish", () => done()).once("error", failed).end(gz)),
    read: async (runId) => {
      const file = await find(runId);
      if (!file) return null;
      const parts: Buffer[] = [];
      for await (const part of bucket().openDownloadStream(file._id)) parts.push(part as Buffer);
      return Buffer.concat(parts);
    },
    has: async (runId) => !!(await find(runId)),
    removeBefore: async (date) => {
      for (const f of await bucket().find({ uploadDate: { $lt: date } }).toArray()) await bucket().delete(f._id);
    },
  };
};

let store: DemoResultStore | undefined;
export const demoResults = () => (store ??= database ? mongoDemoResults() : memoryDemoResults());
/** Tests swap the store. */
export const setDemoResults = (s: DemoResultStore | undefined) => {
  store = s;
};

/** Never in the way of the takeoff it comes from. */
export const keepDemoResult = async (runId: string, result: object): Promise<void> => {
  try {
    await demoResults().save(runId, await gzip(JSON.stringify(result)));
    await demoResults().removeBefore(new Date(Date.now() - CONFIG.DEMO.KEEP_RESULTS_DAYS * 86_400_000));
  } catch (e) {
    console.warn("[Demo] the result was not kept for the admin page:", e instanceof Error ? e.message : e);
  }
};
