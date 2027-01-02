import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import axios, { AxiosResponse } from "axios";

import { ApiResponseWithPaging } from "src/shared/types/types";
import { DashboardUsersStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { User } from "src/shared/types/user";
import { collapseGridRow } from "@yasserzakywafaa/client-core/web/motion";
import i18n from "src/i18n/init";
import { useRef } from "react";

/** Text looked for, and the workspace the list is narrowed to. */
export interface UsersFilter {
  q?: string;
  workspaceId?: string;
}

export interface DashboardUsersManager {
  handleGetUsersByPage: (
    pageNumber?: number,
    pageSize?: number,
    filter?: UsersFilter,
  ) => Promise<void>;
  handleBlockUser: (userId: string) => Promise<void>;
  handleUnblockUser: (userId: string) => Promise<void>;
  handleDeleteUser: (userId: string) => Promise<void>;
}

export const useDashboardUsersManager = (
  store: DashboardUsersStore,
): DashboardUsersManager => {
  /** after a change the list stays where it was */
  const shown = useRef<[number, number, UsersFilter]>([1, 10, {}]);
  const reload = () => handleGetUsersByPage(...shown.current);

  const handleGetUsersByPage = async (
    pageNumber: number = 1,
    pageSize: number = 10,
    filter: UsersFilter = {},
  ): Promise<void> => {
    const asked: [number, number, UsersFilter] = [pageNumber, pageSize, filter];
    shown.current = asked;
    store.setIsFetching(true);

    try {
      const response: AxiosResponse<ApiResponseWithPaging<User[]>> =
        await axios.get(END_POINTS.DASHBOARD.USERS.GET_ALL_USERS, {
          params: {
            pageNumber,
            pageSize,
            ...filter,
          },
        });
      if (shown.current !== asked) return;

      store.setUsers(response.data.results as User[]);
      store.setPaging({
        pageNumber: response.data.paging.pageNumber,
        pageSize,
        totalCount: response.data.paging.totalCount,
        totalPagesCount: response.data.paging.totalPagesCount,
      });
    } catch (error) {
      console.error("❌ Failed to get all users:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to fetch users",
          type: ToastTypes.Error,
        });
      }
    } finally {
      if (shown.current === asked) store.setIsFetching(false);
    }
  };

  const handleBlockUser = async (userId: string): Promise<void> => {
    try {
      await axios.post(END_POINTS.DASHBOARD.ADMIN.USERS.BLOCK_USER(userId));

      Notify({
        content: i18n.t("dashboard:toasts.userBlocked"),
        type: ToastTypes.Success,
      });

      // Refresh the users list
      await reload();
    } catch (error) {
      console.error("❌ Failed to block user:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to block user",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleUnblockUser = async (userId: string): Promise<void> => {
    try {
      await axios.post(END_POINTS.DASHBOARD.ADMIN.USERS.UNBLOCK_USER(userId));

      Notify({
        content: i18n.t("dashboard:toasts.userUnblocked"),
        type: ToastTypes.Success,
      });

      // Refresh the users list
      await reload();
    } catch (error) {
      console.error("❌ Failed to unblock user:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to unblock user",
          type: ToastTypes.Error,
        });
      }
    }
  };

  const handleDeleteUser = async (userId: string): Promise<void> => {
    try {
      await axios.delete(END_POINTS.DASHBOARD.USERS.DELETE_USER(userId));

      Notify({
        content: i18n.t("dashboard:toasts.userDeleted"),
        type: ToastTypes.Success,
      });

      // Refresh the users list
      await collapseGridRow(userId, reload);
    } catch (error) {
      console.error("❌ Failed to delete user:", error);
      if (axios.isAxiosError(error) && error.response) {
        Notify({
          content: error.response.data.message || "Failed to delete user",
          type: ToastTypes.Error,
        });
      }
    }
  };

  return {
    handleGetUsersByPage,
    handleBlockUser,
    handleUnblockUser,
    handleDeleteUser,
  };
};
