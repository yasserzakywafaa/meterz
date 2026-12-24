import { User } from "src/shared/types/user";

export interface DashboardOverviewState {
  isFetching: boolean;
  projectsCount: number | null;
  workspaceMembersCount: number | null;
  /** The faces next to the count. */
  members: User[];
}

export const getDashboardOverviewInitialState = (): DashboardOverviewState => {
  return {
    isFetching: false,
    projectsCount: null,
    workspaceMembersCount: null,
    members: [],
  };
};
