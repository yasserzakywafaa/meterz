/**
 * The daily round of everything that is kept in S3 for a limited time. It does not wait for somebody to use the
 * demo, and what could not be deleted today is tried again tomorrow.
 */
import CONFIG from "../config";
import { finishDeletions, media, removeMedia } from "./media";
import { dropPublicAddresses, moveOldResults } from "./oldMedia";
import { DAY_MS, jobStore } from "./qtoJobs";
import { DEMO_FOLDER, deleteTakeoffs } from "./takeoffs";

/** Days of the demo folder that are older than they may be, also files without a record of their takeoff. */
const deleteOldDemoDays = async (now: Date): Promise<number> => {
  const oldest = new Date(+now - CONFIG.DEMO.KEEP_RESULTS_DAYS * DAY_MS).toISOString().slice(0, 10);
  const days = new Set((await media().list(DEMO_FOLDER)).map((key) => key.split("/")[1]));
  const over = [...days].filter((day) => /^\d{4}-\d\d-\d\d$/.test(day) && day < oldest);
  for (const day of over) await removeMedia(`${DEMO_FOLDER}${day}/`);
  return over.length;
};

export const cleanStorage = async (now = new Date()): Promise<Record<string, unknown>> => {
  const done: Record<string, unknown> = {};
  const step = async (name: string, work: () => Promise<unknown>) => {
    try {
      done[name] = await work();
    } catch (error) {
      done[name] = "failed";
      console.error(`❌ Storage cleanup, ${name}:`, error instanceof Error ? error.message : error);
    }
  };
  // one that fails does not keep the others from running
  await step("unfinishedDeletions", finishDeletions);
  await step("expiredTakeoffs", async () => deleteTakeoffs(await jobStore().list({ expiredBy: now })));
  await step("demoDays", () => deleteOldDemoDays(now));
  await step("oldResults", () => moveOldResults());
  await step("publicAddresses", dropPublicAddresses);
  console.log("🧹 Storage cleanup:", JSON.stringify(done));
  return done;
};
