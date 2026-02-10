import { Workspace, WorkspaceMember } from "src/shared/types/workspace";

export interface DashboardWorkspaceState {
  isFetching: boolean;
  workspace: Workspace | null;
  members: WorkspaceMember[];
}

export const getDashboardWorkspaceInitialState =
  (): DashboardWorkspaceState => {
    return {
      isFetching: false,
      workspace: null,
      members: [],
    };
  };
