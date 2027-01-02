import axios from "src/application/shared/axiosConfig";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { FoundTakeoff, TakeoffConnection } from "./connection";
import type { TakeoffKind } from "./progress";
import { rememberJob, rememberedJobs } from "./rememberedJobs";

/** Finds the takeoffs started in this browser again when the page is opened again, also when they finished in the meantime. */
export const jobMemory = (key: string, jobUrl: (jobId: string) => string): Required<Pick<TakeoffConnection, "rememberJob" | "findJobs">> => ({
  rememberJob: (kind, jobId) => rememberJob(key, kind, jobId),
  /** Throws when the server cannot be asked; only a job that failed or is gone is forgotten. */
  findJobs: async () => {
    const jobs = Object.entries(rememberedJobs(key)) as Array<[TakeoffKind, string]>;
    const found = await Promise.all(
      jobs.map(async ([kind, jobId]): Promise<FoundTakeoff[]> => {
        try {
          const { data } = await axios.get<{ job: QtoJobView }>(jobUrl(jobId));
          if (data.job.status !== "failed") return [{ job: data.job }];
        } catch (error) {
          if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
        }
        rememberJob(key, kind, null);
        return [];
      }),
    );
    return found.flat();
  },
});
