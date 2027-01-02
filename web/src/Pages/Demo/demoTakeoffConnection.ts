import END_POINTS from "src/application/shared/endpoints";
import { jobMemory, type TakeoffConnection } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";

/** The takeoff for visitors: no login, no project, nothing saved. `share` only for those who are signed in: a link has an owner. */
export const demoTakeoffConnection = (limitsHint: string, keep: NonNullable<TakeoffConnection["keep"]>, share?: TakeoffConnection["share"]): TakeoffConnection => {
  const job = jobMemory("meterz-demo-job", END_POINTS.DEMO.QTO.JOB);
  return {
    endpoints: END_POINTS.DEMO.QTO,
    // as on the server (DEMO_MAX_FILES, DEMO_MAX_SCHEDULES, DEMO_MAX_UPLOAD_MB)
    limits: { maxFiles: 10, maxSchedules: 20, maxPdfs: 10, maxTotalMB: 200, hint: limitsHint },
    rememberJob: job.remember,
    findJob: job.find,
    keep,
    share,
  };
};
