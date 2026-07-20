import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import axios, { AxiosResponse } from "axios";

import { ApiResponse } from "src/shared/types/types";
import { DashboardProjectStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { Project, UpdateProjectBody } from "src/shared/types/project";
import { SaveProjectBoqBody } from "src/shared/types/boq";
import i18n from "src/i18n/init";

export interface DashboardProjectManager {
  setUp: (projectId: string) => Promise<void>;
  handleGetProjectsById: (projectId: string) => Promise<void>;
  handleUpdateProject: (
    projectId: string,
    body: UpdateProjectBody,
  ) => Promise<void>;
  handleDeleteProject: (projectId: string) => Promise<void>;
  handleSaveProjectBoq: (
    projectId: string,
    body: SaveProjectBoqBody,
  ) => Promise<void>;
  handleRunBoqPricing: (projectId: string) => Promise<void>;
}

export const useDashboardProjectManager = (
  store: DashboardProjectStore,
): DashboardProjectManager => {
  const setUp = async (projectId: string): Promise<void> => {
    store.setIsFetching(false);

    try {
      await handleGetProjectsById(projectId);
    } catch (error) {
      console.error("❌ Failed to get project by id:", error);
    }
  };

  const handleGetProjectsById = async (projectId: string): Promise<void> => {
    store.setIsFetching(true);

    try {
      const response: AxiosResponse<ApiResponse<Project>> = await axios.get(
        END_POINTS.DASHBOARD.PROJECTS.GET_PROJECT_BY_ID,
        { params: { projectId } },
      );

      store.setProject(response.data.results);
    } catch (error) {
      console.error("❌ Failed to get project by id:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to fetch project",
          type: ToastTypes.Error,
        });
      }
    } finally {
      store.setIsFetching(false);
    }
  };

  const handleUpdateProject = async (
    projectId: string,
    body: UpdateProjectBody,
  ): Promise<void> => {
    try {
      const response = await axios.put<{ results: Project }>(
        END_POINTS.DASHBOARD.PROJECTS.UPDATE_PROJECT(projectId),
        body,
      );
      store.setProject(response.data.results);
      Notify({
        content: i18n.t("dashboard:toasts.projectUpdated"),
        type: ToastTypes.Success,
      });
    } catch (error) {
      console.error("❌ Failed to update project:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content:
            (error.response.data as { message?: string })?.message ||
            "Failed to update project",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleDeleteProject = async (projectId: string): Promise<void> => {
    try {
      await axios.delete(
        END_POINTS.DASHBOARD.PROJECTS.DELETE_PROJECT(projectId),
      );

      Notify({
        content: i18n.t("dashboard:toasts.projectDeleted"),
        type: ToastTypes.Success,
      });
    } catch (error) {
      console.error("❌ Failed to delete project:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to delete project",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleSaveProjectBoq = async (
    projectId: string,
    body: SaveProjectBoqBody,
  ): Promise<void> => {
    try {
      await axios.put(
        END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(projectId),
        body,
      );
      Notify({
        content: i18n.t("dashboard:toasts.boqSaved"),
        type: ToastTypes.Success,
      });
      await handleGetProjectsById(projectId);
    } catch (error) {
      console.error("❌ Failed to save BOQ:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content:
            (error.response.data as { message?: string })?.message ||
            "Failed to save BOQ",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleRunBoqPricing = async (projectId: string): Promise<void> => {
    try {
      const response = await axios.post<{ results: Project }>(
        END_POINTS.DASHBOARD.PROJECTS.RUN_BOQ_PRICING(projectId),
      );
      store.setProject(response.data.results);
      Notify({
        content: i18n.t("dashboard:toasts.ratesUpdated"),
        type: ToastTypes.Success,
      });
    } catch (error) {
      console.error("❌ Failed to run BOQ pricing:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content:
            (error.response.data as { message?: string })?.message ||
            "Failed to fill rates",
          type: ToastTypes.Error,
        });
      }
    }
  };

  return {
    setUp,
    handleGetProjectsById,
    handleUpdateProject,
    handleDeleteProject,
    handleSaveProjectBoq,
    handleRunBoqPricing,
  };
};
