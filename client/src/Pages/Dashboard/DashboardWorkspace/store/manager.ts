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

export interface DashboardWorkspaceManager {
  setUp: () => Promise<void>;
  handleUpdateWorkspace: (body: { name?: string }) => Promise<void>;
  handleUpdateWorkspaceResources: (resources: Resource[]) => Promise<void>;
  handleRemoveMember: (memberId: string) => Promise<void>;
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

  const handleUpdateWorkspace = async (body: { name?: string }) => {
    try {
      const res = await axios.put(END_POINTS.WORKSPACE.UPDATE, body, {
        withCredentials: true,
      });
      store.setWorkspace(res.data.results as Workspace);
      Notify({ content: "Workspace updated", type: ToastTypes.Success });
    } catch (error) {
      console.error("Failed to update workspace:", error);
      Notify({ content: "Failed to update workspace", type: ToastTypes.Error });
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await axios.delete(END_POINTS.WORKSPACE.REMOVE_MEMBER(memberId), {
        withCredentials: true,
      });
      store.setMembers(
        store.state.members.filter((m) => m._id !== memberId),
      );
      Notify({ content: "Member removed", type: ToastTypes.Success });
    } catch (error: any) {
      const msg = error.response?.data?.message || "Failed to remove member";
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
      Notify({ content: "Join code regenerated", type: ToastTypes.Success });
    } catch (error: any) {
      const msg =
        error.response?.data?.message || "Failed to regenerate join code";
      Notify({ content: msg, type: ToastTypes.Error });
    }
  };

  const handleUpdateWorkspaceResources = async (resources: Resource[]) => {
    try {
      const res = await axios.put(
        END_POINTS.WORKSPACE.UPDATE,
        { resources },
        { withCredentials: true },
      );
      store.setWorkspace(res.data.results as Workspace);
      Notify({ content: "Resource library saved", type: ToastTypes.Success });
    } catch (error) {
      console.error("Failed to save resources:", error);
      Notify({ content: "Failed to save resources", type: ToastTypes.Error });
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
      Notify({ content: "Logo uploaded", type: ToastTypes.Success });
    } catch (error) {
      console.error("Failed to upload logo:", error);
      Notify({ content: "Failed to upload logo", type: ToastTypes.Error });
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
