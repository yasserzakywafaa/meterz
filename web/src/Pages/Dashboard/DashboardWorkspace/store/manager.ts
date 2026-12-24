import { closeRowGap } from "@yasserzakywafaa/client-core/web/motion";
import {
  Notify,
  ToastTypes,
} from "src/components/shared/Notification/Notification";
import axios from "axios";

import { DashboardWorkspaceStore } from "./store";
import END_POINTS from "src/application/shared/endpoints";
import { Resource } from "src/shared/types/resource";
import { Workspace, WorkspaceMember } from "src/shared/types/workspace";
import { useApplicationContext } from "src/application/store/Provider";
import i18n from "src/i18n/init";

export interface DashboardWorkspaceManager {
  setUp: () => Promise<void>;
  /** Resolves with false when it failed (the toast says why). */
  handleUpdateWorkspace: (body: { name?: string }) => Promise<boolean>;
  /** Resolves with false when it failed (the toast says why). */
  handleUpdateWorkspaceResources: (resources: Resource[]) => Promise<boolean>;
  /** `inRow`: the button in the member's row, so the rows below can close the gap. */
  handleRemoveMember: (memberId: string, inRow: Element) => Promise<void>;
  handleRegenerateJoinCode: () => Promise<void>;
  handleUploadLogo: (file: File) => Promise<void>;
}

export const useDashboardWorkspaceManager = (
  store: DashboardWorkspaceStore,
): DashboardWorkspaceManager => {
  const {
    store: {
      state: { auth },
    },
  } = useApplicationContext();

  const setUp = async () => {
    if (!auth.user?.workspaceId) return;
    store.setIsFetching(true);

    try {
      const [wsRes, membersRes] = await Promise.all([
        axios.get(END_POINTS.WORKSPACE.GET, { withCredentials: true }),
        axios.get(END_POINTS.WORKSPACE.GET_MEMBERS, { withCredentials: true }),
      ]);

      store.setWorkspace(wsRes.data.results as Workspace);
      store.setMembers(membersRes.data.results as WorkspaceMember[]);
    } catch (error) {
      console.error("Failed to fetch workspace:", error);
    } finally {
      store.setIsFetching(false);
    }
  };

  const handleUpdateWorkspace = async (body: { name?: string }): Promise<boolean> => {
    try {
      const res = await axios.put(END_POINTS.WORKSPACE.UPDATE, body, {
        withCredentials: true,
      });
      store.setWorkspace(res.data.results as Workspace);
      Notify({ content: i18n.t("dashboard:toasts.workspaceUpdated"), type: ToastTypes.Success });
      return true;
    } catch (error) {
      console.error("Failed to update workspace:", error);
      Notify({ content: i18n.t("dashboard:toasts.workspaceUpdateFailed"), type: ToastTypes.Error });
      return false;
    }
  };

  const handleRemoveMember = async (memberId: string, inRow: Element) => {
    try {
      await axios.delete(END_POINTS.WORKSPACE.REMOVE_MEMBER(memberId), {
        withCredentials: true,
      });
      closeRowGap(
        inRow,
        () => store.setMembers(store.state.members.filter((m) => m._id !== memberId)),
        ".MuiGrid-root",
      );
      Notify({ content: i18n.t("dashboard:toasts.memberRemoved"), type: ToastTypes.Success });
    } catch (error: any) {
      const msg = error.response?.data?.message || i18n.t("dashboard:toasts.memberRemoveFailed");
      Notify({ content: msg, type: ToastTypes.Error });
    }
  };

  const handleRegenerateJoinCode = async () => {
    try {
      const res = await axios.post(
        END_POINTS.WORKSPACE.REGENERATE_JOIN_CODE,
        {},
        { withCredentials: true },
      );
      const newCode = res.data.results.joinCode;
      if (store.state.workspace) {
        store.setWorkspace({ ...store.state.workspace, joinCode: newCode });
      }
      Notify({ content: i18n.t("dashboard:toasts.joinCodeRegenerated"), type: ToastTypes.Success });
    } catch (error: any) {
      const msg =
        error.response?.data?.message || i18n.t("dashboard:toasts.joinCodeRegenerateFailed");
      Notify({ content: msg, type: ToastTypes.Error });
    }
  };

  const handleUpdateWorkspaceResources = async (resources: Resource[]): Promise<boolean> => {
    try {
      const res = await axios.put(
        END_POINTS.WORKSPACE.UPDATE,
        { resources },
        { withCredentials: true },
      );
      store.setWorkspace(res.data.results as Workspace);
      Notify({ content: i18n.t("dashboard:toasts.resourceLibrarySaved"), type: ToastTypes.Success });
      return true;
    } catch (error) {
      console.error("Failed to save resources:", error);
      Notify({ content: i18n.t("dashboard:toasts.resourceLibrarySaveFailed"), type: ToastTypes.Error });
      return false;
    }
  };

  const handleUploadLogo = async (file: File) => {
    try {
      const formData = new FormData();
      formData.append("logo", file);
      const res = await axios.post(END_POINTS.WORKSPACE.UPLOAD_LOGO, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });
      const logoUrl = res.data.results.logo;
      if (store.state.workspace) {
        store.setWorkspace({ ...store.state.workspace, logo: logoUrl });
      }
      Notify({ content: i18n.t("dashboard:toasts.logoUploaded"), type: ToastTypes.Success });
    } catch (error) {
      console.error("Failed to upload logo:", error);
      Notify({ content: i18n.t("dashboard:toasts.logoUploadFailed"), type: ToastTypes.Error });
    }
  };

  return {
    setUp,
    handleUpdateWorkspace,
    handleUpdateWorkspaceResources,
    handleRemoveMember,
    handleRegenerateJoinCode,
    handleUploadLogo,
  };
};
