import END_POINTS from "src/application/shared/endpoints";
import { demoLinks } from "./demoLinks";
import { demoSamples } from "./demoSamples";
import { jobMemory, type TakeoffConnection } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";

/** The takeoff for visitors: no login, no project. What they want to keep becomes a link or, with an account, a project. */
export const demoTakeoffConnection = (limitsHint: string, keep: NonNullable<TakeoffConnection["keep"]>): TakeoffConnection => {
  const job = jobMemory("meterz-demo-job", END_POINTS.DEMO.QTO.JOB);
  return {
    endpoints: END_POINTS.DEMO.QTO,
    // as on the server (DEMO_MAX_FILES, DEMO_MAX_SCHEDULES, DEMO_MAX_UPLOAD_MB)
    limits: { maxFiles: 10, maxSchedules: 20, maxPdfs: 10, maxTotalMB: 200, hint: limitsHint },
    rememberJob: job.remember,
    findJob: job.find,
    keep,
    links: demoLinks,
    samples: demoSamples,
  };
};
