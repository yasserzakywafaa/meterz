import { routes } from "src/application/routes";
import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { takeFiles } from "src/Pages/Dashboard/DashboardNewTakeoff/filesOnTheWay";
import i18n from "src/i18n/init";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Project } from "src/shared/types/project";
import { boqFromTakeoff } from "./boqFromTakeoff";
import { jobMemory, type TakeoffConnection, takeoffError } from "./features/BulkUpload";

/** As on the server (PDF_TAKEOFF_MAX_FILES, PDF_TAKEOFF_MAX_FILE_SIZE_MB). */
export const PROJECT_LIMITS: TakeoffConnection["limits"] = { maxFiles: 30, maxPdfs: 10, maxPdfMB: 50 };

/** The takeoff in a project: signed in, with the project's settings, saved to the project's BOQ. */
export const projectTakeoffConnection = (
  projectId: string,
  project: Pick<Project, "tenderInfo" | "settings">,
  onSaved: () => Promise<void>,
  isAdmin: boolean,
): TakeoffConnection => {
  const job = jobMemory(`meterz-takeoff-job-${projectId}`, END_POINTS.DASHBOARD.QTO.JOB);
  return {
    endpoints: END_POINTS.DASHBOARD.QTO,
    limits: PROJECT_LIMITS,
    project: { id: projectId, tenderInfo: project.tenderInfo, steelUpliftFactors: project.settings?.steelUpliftFactors },
    steelRulesPath: isAdmin ? routes.dashboard.steelRules : undefined,
    share: { rules: isAdmin },
    incoming: () => takeFiles(projectId),
    rememberJob: job.remember,
    // the server also knows a takeoff the account started in another tab or browser, while it runs
    findJob: async () => {
      const { data } = await axios.get<{ job: QtoJobView | null }>(END_POINTS.DASHBOARD.QTO.JOBS_ACTIVE, { params: { projectId } });
      return data.job ?? job.find();
    },
    save: async (result) => {
      try {
        await axios.put(END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(projectId), { boq: boqFromTakeoff(result) });
      } catch (error) {
        console.error("Save BOQ to project failed:", error);
        Notify({ content: takeoffError(error, "saveFailed"), type: ToastTypes.Error });
        return false;
      }
      Notify({ content: i18n.t("dashboard:toasts.boqSaved"), type: ToastTypes.Success });
      await onSaved();
      return true;
    },
  };
};
