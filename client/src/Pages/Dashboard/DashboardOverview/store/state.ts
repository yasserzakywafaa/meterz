export interface DashboardOverviewState {
  isFetching: boolean;
  projectsCount: number | null;
  workspaceMembersCount: number | null;
}

export const getDashboardOverviewInitialState = (): DashboardOverviewState => {
  return {
    isFetching: false,
    projectsCount: null,
    workspaceMembersCount: null,
  };
};
