import {
  DashboardOverviewState,
  getDashboardOverviewInitialState,
} from "./state";

import { User } from "src/shared/types/user";
import { useState } from "react";

export interface DashboardOverviewStore {
  state: DashboardOverviewState;
  setIsFetching: (isFetching: boolean) => void;
  setProjectsCount: (projectsCount: number) => void;
  setWorkspaceMembersCount: (workspaceMembersCount: number) => void;
  setMembers: (members: User[]) => void;
}

const useDashboardOverviewStore = (): DashboardOverviewStore => {
  const initialState = getDashboardOverviewInitialState();
  const [state, setState] = useState<DashboardOverviewState>(initialState);

  const setIsFetching = (isFetching: boolean) => {
    setState((prev) => ({
      ...prev,
      isFetching,
    }));
  };

  const setProjectsCount = (projectsCount: number) => {
    setState((prev) => ({
      ...prev,
      projectsCount,
    }));
  };

  const setWorkspaceMembersCount = (workspaceMembersCount: number) => {
    setState((prev) => ({
      ...prev,
      workspaceMembersCount,
    }));
  };

  const setMembers = (members: User[]) => {
    setState((prev) => ({
      ...prev,
      members,
    }));
  };

  return {
    state,
    setIsFetching,
    setProjectsCount,
    setWorkspaceMembersCount,
    setMembers,
  };
};

export default useDashboardOverviewStore;
