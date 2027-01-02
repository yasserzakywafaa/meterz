import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import axios, { AxiosResponse } from "axios";

import { DashboardOverviewStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { User } from "src/shared/types/user";

export interface DashboardOverviewManager {
  /** A person without a workspace has no members to count. */
  setUp: (inWorkspace: boolean) => Promise<void>;
  handleFetchProjectsCount: () => Promise<void>;
  handleFetchWorkspaceMembersCount: () => Promise<void>;
}

export const useDashboardOverviewManager = (
  store: DashboardOverviewStore,
): DashboardOverviewManager => {
  const setUp = async (inWorkspace: boolean) => {
    store.setIsFetching(true);

    try {
      await Promise.all([
        handleFetchProjectsCount(),
        ...(inWorkspace ? [handleFetchWorkspaceMembersCount(), handleFetchMembers()] : []),
      ]);
    } catch (error) {
      console.error("Failed to fetch dashboard overview data:", error);
    } finally {
      store.setIsFetching(false);
    }
  };

  const handleFetchProjectsCount = async (): Promise<void> => {
    try {
      const response: AxiosResponse<{ count: number }> = await axios.get(
        END_POINTS.DASHBOARD.OVERVIEW.GET_PROJECTS_COUNT,
        { withCredentials: true },
      );
      store.setProjectsCount(response.data.count);
    } catch (error) {
      console.error("❌ Failed to fetch projects count:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content:
            error.response.data.message || "Failed to fetch projects count",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleFetchWorkspaceMembersCount = async (): Promise<void> => {
    try {
      const response: AxiosResponse<{ count: number }> = await axios.get(
        END_POINTS.DASHBOARD.OVERVIEW.GET_WORKSPACE_MEMBERS_COUNT,
        { withCredentials: true },
      );
      store.setWorkspaceMembersCount(response.data.count);
    } catch (error) {
      console.error("❌ Failed to fetch workspace members count:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content:
            error.response.data.message ||
            "Failed to fetch workspace members count",
          type: ToastTypes.Error,
        });
      }
    }
  };

  /** Only for the faces next to the count: without a workspace, or if it fails, there are none. */
  const handleFetchMembers = async (): Promise<void> => {
    try {
      const response: AxiosResponse<{ results: User[] }> = await axios.get(
        END_POINTS.WORKSPACE.GET_MEMBERS,
        { withCredentials: true },
      );
      store.setMembers(response.data.results ?? []);
    } catch (error) {
      console.error("❌ Failed to fetch workspace members:", error);
    }
  };

  return {
    setUp,
    handleFetchProjectsCount,
    handleFetchWorkspaceMembersCount,
  };
};
