import { Project } from "src/shared/types/project";

export interface DashboardCreateProjectState {
  isFetching: boolean;
  project: Project;
}

const getDefaultEndDate = (): string => {
  const d = new Date();
  d.setMonth(d.getMonth() + 6);
  return d.toISOString().substring(0, 10);
};

export const getDashboardCreateProjectInitialState =
  (): DashboardCreateProjectState => {
    return {
      isFetching: false,
      project: {
        _id: "",
        name: "",
        description: "",
        startDate: new Date().toISOString().substring(0, 10),
        endDate: getDefaultEndDate(),
        status: "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        settings: {
          location: {},
        },
      } as Project,
    };
  };
