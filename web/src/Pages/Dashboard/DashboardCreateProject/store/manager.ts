import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import axios, { AxiosResponse } from "axios";

import { ApiResponse } from "src/shared/types/types";
import { DashboardCreateProjectStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { Project } from "src/shared/types/project";
import { trackEvent } from "src/shared/utils/ga4";
import { useApplicationContext } from "src/application/store/Provider";
import i18n from "src/i18n/init";

export interface DashboardCreateProjectManager {
  handleCreateProject: (project: Project) => Promise<string>;
}

export const useDashboardCreateProjectManager = (
  store: DashboardCreateProjectStore,
): DashboardCreateProjectManager => {
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  const handleCreateProject = async (project: Project): Promise<string> => {
    const { _id, ...projectData } = project;
    if (!auth || !auth.user) {
      throw new Error("User ID is required");
    }

    store.setIsFetching(true);
    const payload = {
      ...projectData,
      userId: auth.user._id,
      workspaceId: auth.user.workspaceId,
    };

    try {
      const response: AxiosResponse<ApiResponse<{ projectId: string }>> =
        await axios.post(END_POINTS.DASHBOARD.PROJECTS.CREATE_PROJECT, payload);

      Notify({
        content: i18n.t("dashboard:toasts.projectCreated"),
        type: ToastTypes.Success,
      });
      trackEvent("create_project", {
        source: "dashboard_create_project",
      });

      return response.data.results.projectId;
    } catch (error) {
      console.error("❌ Failed to create project:", error);
      throw error;
    } finally {
      store.setIsFetching(false);
    }
  };

  return {
    handleCreateProject,
  };
};
