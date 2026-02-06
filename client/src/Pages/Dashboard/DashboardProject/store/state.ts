import { Project } from "src/shared/types/project";

export interface DashboardProjectState {
  isFetching: boolean;
  project: Project;
}

export const getDashboardProjectInitialState = (): DashboardProjectState => {
  return {
    isFetching: false,
    project: {
      // _id: "",
      name: "",
      description: "",
      status: "active",
      createdAt: new Date().toLocaleDateString(),
      updatedAt: new Date().toLocaleDateString(),
    } as Project,
  };
};
