export interface DashboardOverviewState {
  isFetching: boolean;
  usersCount: number | null;
  projectsCount: number | null;
}

export const getDashboardOverviewInitialState = (): DashboardOverviewState => {
  return {
    isFetching: false,
    usersCount: null,
    projectsCount: null,
  };
};
