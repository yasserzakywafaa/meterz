import axios from "src/application/shared/axiosConfig";
import { routes } from "src/application/routes";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { AggregatedBoqResult, MAX_FILES_COUNT } from "src/shared/types/bulkUpload";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Project } from "src/shared/types/project";
import { jobMemory, type TakeoffConnection } from "./features/BulkUpload";

const saveBoq = async (projectId: string, result: AggregatedBoqResult): Promise<boolean> => {
  if (!result.mergedBoq?.items?.length) {
    Notify({ content: "No BOQ data to save. Process files first.", type: ToastTypes.Error });
    return false;
  }
  try {
    await axios.put(END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(projectId), {
      boq: {
        items: result.mergedBoq.items,
        qtoSummary: {
          concrete: {
            volume_m3: result.totalConcrete.volume_m3,
            weight_tonnes: result.totalConcrete.weight_tonnes,
            area_m2: result.totalConcrete.area_m2,
          },
          steel: {
            length_m: result.totalSteel.length_m,
            weight_tonnes: result.totalSteel.weight_tonnes,
          },
        },
        processedAt: new Date().toISOString(),
        sourceFiles: result.fileResults.map((f) => f.fileName),
        ...(result.corrections?.length ? { corrections: result.corrections } : {}),
      },
    });
    Notify({ content: "BOQ saved to project successfully", type: ToastTypes.Success });
    return true;
  } catch (error) {
    console.error("Save BOQ to project failed:", error);
    Notify({
      content:
        axios.isAxiosError(error) && error.response?.data?.message
          ? error.response.data.message
          : "Failed to save BOQ to project",
      type: ToastTypes.Error,
    });
    return false;
  }
};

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
    limits: { maxFiles: MAX_FILES_COUNT },
    project: { id: projectId, tenderInfo: project.tenderInfo, steelUpliftFactors: project.settings?.steelUpliftFactors },
    steelRulesPath: isAdmin ? routes.dashboard.steelRules : undefined,
    rememberJob: job.remember,
    // the server also knows a takeoff the account started in another tab or browser, while it runs
    findJob: async () => {
      const { data } = await axios.get<{ job: QtoJobView | null }>(END_POINTS.DASHBOARD.QTO.JOBS_ACTIVE, { params: { projectId } });
      return data.job ?? job.find();
    },
    save: async (result) => {
      const saved = await saveBoq(projectId, result);
      if (saved) {
        job.remember(null);
        await onSaved();
      }
      return saved;
    },
  };
};
