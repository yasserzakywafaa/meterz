import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { takeFiles } from "src/Pages/Dashboard/DashboardNewTakeoff/filesOnTheWay";
import i18n from "src/i18n/init";
import type { Project } from "src/shared/types/project";
import { boqFromTakeoff } from "./boqFromTakeoff";
import { type FoundTakeoff, type TakeoffConnection, takeoffError } from "./features/BulkUpload";

/** As on the server (PDF_TAKEOFF_MAX_FILES, PDF_TAKEOFF_MAX_FILE_SIZE_MB). */
export const PROJECT_LIMITS: TakeoffConnection["limits"] = { maxFiles: 30, maxPdfs: 10, maxPdfMB: 50 };

/** The takeoff in a project: signed in, with the project's settings, saved to the project's BOQ. */
export const projectTakeoffConnection = (
  projectId: string,
  project: Pick<Project, "name" | "tenderInfo" | "settings">,
  onSaved: () => Promise<void>,
  isAdmin: boolean,
): TakeoffConnection => {
  return {
    endpoints: END_POINTS.DASHBOARD.QTO,
    limits: PROJECT_LIMITS,
    project: { id: projectId, name: project.name, tenderInfo: project.tenderInfo, country: project.settings?.location?.country, steelUpliftFactors: project.settings?.steelUpliftFactors },
    share: { rules: isAdmin },
    incoming: () => takeFiles(projectId),
    // the project keeps its takeoffs with their drawings, for everybody who may open it
    findJobs: async () => (await axios.get<{ takeoffs: FoundTakeoff[] }>(END_POINTS.DASHBOARD.PROJECTS.TAKEOFFS(projectId))).data.takeoffs,
    save: async (result, takeoffId) => {
      try {
        await axios.put(END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(projectId), { boq: boqFromTakeoff(result), takeoffId });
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
