import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import { type Project, ProjectStatus } from "src/shared/types/project";
import { trackEvent } from "src/shared/utils/ga4";

/** Creates a project and gives its id. The server sets the owner and the workspace. */
export const createProject = async (project: Pick<Project, "name" | "boq">, source: string): Promise<string> => {
  const now = new Date().toISOString();
  const { data } = await axios.post<{ results: { projectId: string } }>(END_POINTS.DASHBOARD.PROJECTS.CREATE_PROJECT, {
    status: ProjectStatus.active,
    createdAt: now,
    updatedAt: now,
    ...project,
  });
  trackEvent("create_project", { source });
  return data.results.projectId;
};
