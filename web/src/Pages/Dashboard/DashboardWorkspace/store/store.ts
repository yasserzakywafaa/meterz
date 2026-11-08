import {
  DashboardWorkspaceState,
  getDashboardWorkspaceInitialState,
} from "./state";

import { Workspace, WorkspaceMember } from "src/shared/types/workspace";
import { useState } from "react";

export interface DashboardWorkspaceStore {
  state: DashboardWorkspaceState;
  setIsFetching: (isFetching: boolean) => void;
  setWorkspace: (workspace: Workspace | null) => void;
  setMembers: (members: WorkspaceMember[]) => void;
}

const useDashboardWorkspaceStore = (): DashboardWorkspaceStore => {
  const initialState = getDashboardWorkspaceInitialState();
  const [state, setState] = useState<DashboardWorkspaceState>(initialState);

  const setIsFetching = (isFetching: boolean) => {
    setState((prev) => ({ ...prev, isFetching }));
  };

  const setWorkspace = (workspace: Workspace | null) => {
    setState((prev) => ({ ...prev, workspace }));
  };

  const setMembers = (members: WorkspaceMember[]) => {
    setState((prev) => ({ ...prev, members }));
  };

  return {
    state,
    setIsFetching,
    setWorkspace,
    setMembers,
  };
};

export default useDashboardWorkspaceStore;
