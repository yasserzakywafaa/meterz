/**
 * Every file Meterz keeps (uploaded drawings, results with their pictures, workspace logos, knowledge base
 * files) goes through here: one private S3 bucket, read only with the server's own access. The database holds
 * the keys, never the bytes, and no address of a file ever leaves the server.
 *
 * Keys, below the prefix of the environment:
 *   projects/<project>/takeoffs/<takeoff>/files/<n>-<name>, …/result.json.gz   as long as the project
 *   users/<user>/takeoffs/<takeoff>/…                                          takeoffs outside a project, 1 day
 *   demo/<date>/<takeoff>/…                                                    DEMO_KEEP_RESULTS_DAYS
 *   workspaces/<workspace>/logo-<time>.<type>                                  until replaced, or the workspace goes
 *   workspaces/<workspace>/knowledgeBase/<document>/<name>                     as long as the document
 */
import path from "path";
import { isS3Configured, readS3EnvConfig, retry, type S3Storage } from "@yasserzakywafaa/server-core";
import CONFIG from "../config";
import { database, DBCollectionsEnum } from "../models/mongoDb";
import { getS3 } from "./amazonS3";

export interface MediaStore {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** null: there is no such file. Throws when the storage cannot be asked. */
  read(key: string): Promise<Buffer | null>;
  list(prefix: string): Promise<string[]>;
  remove(key: string): Promise<void>;
}

const isMissing = (error: unknown) => {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === "NoSuchKey" || e?.name === "NotFound" || e?.$metadata?.httpStatusCode === 404;
};

/** No public rights are asked for: who may read is decided by this server alone. */
export const s3MediaStore = (s3: () => S3Storage = getS3): MediaStore => ({
  async put(key, body, contentType) {
    await s3().upload({ key, body, contentType, cacheControl: "private, no-store", contentDisposition: "attachment" });
  },
  async read(key) {
    try {
      return (await s3().getObjectBuffer(key)).body;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  },
  list: (prefix) => s3().listKeys(prefix),
  remove: (key) => s3().deleteObject(key),
});

/** For tests, and for development on a computer without S3. */
export const memoryMediaStore = (files = new Map<string, Buffer>()): MediaStore & { files: Map<string, Buffer> } => ({
  files,
  put: async (key, body) => void files.set(key, body),
  read: async (key) => files.get(key) ?? null,
  list: async (prefix) => [...files.keys()].filter((k) => k.startsWith(prefix)),
  remove: async (key) => void files.delete(key),
});

let store: MediaStore | undefined;
const chooseStore = (): MediaStore => {
  // in production there is no second choice: without S3 a file is refused, never kept somewhere else
  if (CONFIG.IS_PROD || isS3Configured(readS3EnvConfig(process.env, { stage: CONFIG.IS_DEV ? "dev" : "prod" }))) return s3MediaStore();
  console.warn("⚠ S3 is not configured: files are kept in memory until the server stops (development only)");
  return memoryMediaStore();
};
export const media = (): MediaStore => (store ??= chooseStore());
/** Tests swap the store. */
export const setMediaStore = (s: MediaStore | undefined) => {
  store = s;
};

/** Files are stored under the type of their name, never the one a browser claims. */
const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".dwg": "application/acad",
  ".dxf": "application/dxf",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".csv": "text/csv",
  ".zip": "application/zip",
};
export const contentTypeOf = (fileName: string) => CONTENT_TYPES[path.extname(fileName).toLowerCase()] || "application/octet-stream";

/** A file name as one part of a key: no slashes, no dot segments, letters of any language. */
export const safeName = (fileName: string): string =>
  path.basename(fileName.replace(/\\/g, "/")).replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^\.+/, "_").slice(-120) || "file";

const PUT_TIMEOUT_MS = 5 * 60_000;
const inTime = async (work: Promise<void>): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The storage did not answer in time")), PUT_TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

/** The network may fail for a moment; a file that was paid for with minutes of reading is tried again. */
export const putMedia = (key: string, body: Buffer, contentType: string, attempts = 3): Promise<void> =>
  retry(() => inTime(media().put(key, body, contentType)), { attempts, delayMs: process.env.NODE_ENV === "test" ? 1 : 2000 });

// ── Deleting ─────────────────────────────────────────────────────────────

/** What is to be deleted is written down first, so that an interrupted deletion is finished by the daily job. */
export interface DeletionList {
  add(target: string): Promise<void>;
  done(target: string): Promise<void>;
  open(): Promise<string[]>;
}
export const memoryDeletions = (): DeletionList => {
  const targets = new Set<string>();
  return { add: async (t) => void targets.add(t), done: async (t) => void targets.delete(t), open: async () => [...targets] };
};
const mongoDeletions = (): DeletionList => {
  const col = () => database.collection<{ _id: string; createdAt: Date }>(DBCollectionsEnum.mediaDeletions);
  return {
    add: async (_id) => void (await col().updateOne({ _id }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true })),
    done: async (_id) => void (await col().deleteOne({ _id })),
    open: async () => (await col().find({}).toArray()).map((d) => d._id),
  };
};
let deletions: DeletionList | undefined;
const deletionList = () => (deletions ??= database ? mongoDeletions() : memoryDeletions());
export const setDeletionList = (list: DeletionList | undefined) => {
  deletions = list;
};

/** One file, or a whole folder written with its last slash. Anything that could reach wider is refused. */
const isTarget = (target: string) => {
  const parts = target.split("/");
  const folder = target.endsWith("/");
  const named = folder ? parts.slice(0, -1) : parts;
  return named.length >= 2 && named.every((p) => p !== "" && p !== "." && p !== ".." && p !== "undefined" && p !== "null");
};

const removeNow = async (target: string): Promise<number> => {
  const keys = target.endsWith("/") ? await media().list(target) : [target];
  for (let i = 0; i < keys.length; i += 20) await Promise.all(keys.slice(i, i + 20).map((key) => media().remove(key)));
  return keys.length;
};

/**
 * Deletes a file or a folder ("projects/<id>/"). When the storage cannot be reached the deletion stays on the
 * list and is done by the daily job, so what it belonged to can be deleted all the same.
 */
export const removeMedia = async (target: string): Promise<void> => {
  if (!isTarget(target)) throw new Error(`Not a file or folder to delete: "${target}"`);
  await deletionList().add(target);
  try {
    await removeNow(target);
    await deletionList().done(target);
  } catch (error) {
    console.error("❌ Files not deleted yet, the daily job tries again:", error instanceof Error ? error.message : error);
  }
};

export const finishDeletions = async (): Promise<number> => {
  let files = 0;
  for (const target of await deletionList().open()) {
    try {
      files += await removeNow(target);
      await deletionList().done(target);
    } catch (error) {
      console.error("❌ Files still not deleted:", error instanceof Error ? error.message : error);
    }
  }
  return files;
};
