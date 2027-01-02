/**
 * Files that were kept in the database until January 2027: results of takeoffs (GridFS `qtoJobResults`, a day)
 * and what demo takeoffs showed (GridFS `demoResults`, 30 days). Each is moved once to where results are now:
 * written to S3 first, then recorded, and only then deleted here, so an interrupted move is simply done again.
 * Runs when the server starts and every night. Can be removed once both stores are empty.
 */
import { type Document, GridFSBucket, type ObjectId } from "mongodb";
import CONFIG from "../config";
import { database, DBCollectionsEnum } from "../models/mongoDb";
import { DAY_MS, jobStore, type QtoJob } from "./qtoJobs";
import { bringOver } from "./takeoffs";
import { DEMO_OWNER } from "./takeoffShares";

export interface OldResult {
  /** what is known of its takeoff; null: nothing, so nobody can open it any more */
  takeoff: (Pick<QtoJob, "userId" | "kind" | "fileNames" | "createdAt"> & Partial<QtoJob>) | null;
  /** it was kept until then */
  until: Date;
  read: () => Promise<Buffer>;
  remove: () => Promise<void>;
}

const readAll = async (bucket: GridFSBucket, id: ObjectId): Promise<Buffer> => {
  const parts: Buffer[] = [];
  for await (const part of bucket.openDownloadStream(id)) parts.push(part as Buffer);
  return Buffer.concat(parts);
};

async function* resultsInDatabase(): AsyncGenerator<OldResult> {
  const jobs = new GridFSBucket(database, { bucketName: "qtoJobResults" });
  const jobRecords = database.collection<Document & { _id: string }>(DBCollectionsEnum.qtoJobs);
  for (const file of await jobs.find({}).toArray()) {
    const job = await jobRecords.findOne({ resultId: file._id });
    yield {
      takeoff: job && { _id: job._id, userId: job.userId, projectId: job.projectId ?? null, kind: "pdf-takeoff", fileNames: job.fileNames, corrections: job.corrections, progress: job.progress, createdAt: job.createdAt, updatedAt: job.updatedAt },
      until: new Date(+file.uploadDate + DAY_MS),
      read: () => readAll(jobs, file._id),
      remove: async () => {
        await jobs.delete(file._id);
        if (job) await jobRecords.deleteOne({ _id: job._id });
      },
    };
  }
  const demos = new GridFSBucket(database, { bucketName: "demoResults" });
  const runs = database.collection<Document & { _id: string }>(DBCollectionsEnum.aiRuns);
  for (const file of await demos.find({}).toArray()) {
    const run = await runs.findOne({ _id: file.filename }, { projection: { calls: 0 } });
    yield {
      takeoff: run && { ...(run.jobId ? { _id: run.jobId } : {}), runId: run._id, userId: DEMO_OWNER, kind: run.kind === "pdf" ? "pdf-takeoff" : "cad-takeoff", fileNames: [], createdAt: run.createdAt },
      until: new Date(+file.uploadDate + CONFIG.DEMO.KEEP_RESULTS_DAYS * DAY_MS),
      read: () => readAll(demos, file._id),
      remove: () => demos.delete(file._id),
    };
  }
}

/** How many were moved, dropped because their time was over, and left for the next time. */
export const moveOldResults = async (results: AsyncIterable<OldResult> = resultsInDatabase()): Promise<{ moved: number; over: number; left: number }> => {
  const count = { moved: 0, over: 0, left: 0 };
  for await (const { takeoff, until, read, remove } of results) {
    try {
      if (!takeoff || until <= new Date()) {
        await remove();
        count.over++;
        continue;
      }
      const there = takeoff._id ? await jobStore().get(takeoff._id) : null;
      // the result of a demo was kept twice, for its visitor and for its admin page: now it is one
      if (there) await jobStore().update(there._id, { ...(takeoff.runId ? { runId: takeoff.runId } : {}) });
      else await bringOver(takeoff, await read());
      await remove();
      count.moved++;
    } catch (error) {
      console.error("❌ An old result was not moved to S3 yet:", error instanceof Error ? error.message : error);
      count.left++;
    }
  }
  return count;
};

/** Knowledge base files were read through a public address that stood in the record. The key is enough. */
export const dropPublicAddresses = async (): Promise<number> =>
  (await database.collection(DBCollectionsEnum.knowledgeDocuments).updateMany({ s3Url: { $exists: true } }, { $unset: { s3Url: "" } })).modifiedCount;
