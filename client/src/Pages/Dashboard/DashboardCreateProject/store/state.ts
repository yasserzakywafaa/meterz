import { Project } from "src/shared/types/project";

export interface DashboardCreateProjectState {
  isFetching: boolean;
  project: Project;
}

export const getDashboardCreateProjectInitialState =
  (): DashboardCreateProjectState => {
    return {
      isFetching: false,
      project: {
        _id: "",
        name: "",
        description: "",
        startDate: new Date().toISOString().substring(0, 10),
        endDate: new Date().toISOString().substring(0, 10),
        status: "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Project,
    };
  };
