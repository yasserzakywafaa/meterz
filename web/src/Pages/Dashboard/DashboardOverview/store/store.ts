import {
  DashboardOverviewState,
  getDashboardOverviewInitialState,
} from "./state";

import { useState } from "react";

export interface DashboardOverviewStore {
  state: DashboardOverviewState;
  setIsFetching: (isFetching: boolean) => void;
  setProjectsCount: (projectsCount: number) => void;
  setWorkspaceMembersCount: (workspaceMembersCount: number) => void;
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

  return {
    state,
    setIsFetching,
    setProjectsCount,
    setWorkspaceMembersCount,
  };
};

export default useDashboardOverviewStore;
