import { pickAllowedUpdate } from "@yasserzakywafaa/server-core";
import { Collection, ObjectId } from "mongodb";
import {
  DBCollectionsEnum,
  createDocument,
  database,
  deleteDocument,
  getPaginatedDocuments,
  readDocument,
  updateDocument,
} from "../models/mongoDb";
import {
  Project,
  SaveProjectBoqBody,
  UpdateProjectBody,
} from "src/models/types/project";
import { removeSharesOf } from "./takeoffShares";

const getProjectsCount = async () => {
  const collection: Collection<Project> = database.collection<Project>(
    DBCollectionsEnum.projects,
  );
  const documentsCount = await collection.countDocuments();

  return documentsCount;
};

const createProject = async (data: any) => {
  return await createDocument(data, DBCollectionsEnum.projects);
};

const getWorkspaceProjectsCount = async (workspaceId: string) => {
  const collection: Collection<Project> = database.collection<Project>(
    DBCollectionsEnum.projects,
  );
  const documentsCount = await collection.countDocuments({ workspaceId });
  return documentsCount;
};

const getWorkspaceProjects = async (workspaceId: string, page: number, limit: number) => {
  return await getPaginatedDocuments(
    { workspaceId } as any,
    DBCollectionsEnum.projects,
    { pageNumber: page, pageSize: limit },
  );
};

const getProjectById = async (projectId: string) => {
  return await readDocument(
    new ObjectId(projectId),
    DBCollectionsEnum.projects,
  );
};

const deleteProject = async (projectId: string) => {
  await removeSharesOf({ projectId });
  return await deleteDocument(projectId, DBCollectionsEnum.projects);
};

const updateProjectBoq = async (
  projectId: string,
  body: SaveProjectBoqBody,
): Promise<Project | null> => {
  const boq = {
    ...body.boq,
    processedAt: body.boq.processedAt ?? new Date().toISOString(),
  };
  const fieldsToUpdate: Partial<Project> = {
    boq,
    updatedAt: new Date().toISOString(),
  };
  if (body.tenderInfo !== undefined) {
    fieldsToUpdate.tenderInfo = body.tenderInfo;
  }

  const result = await updateDocument<Project>(
    projectId,
    fieldsToUpdate,
    DBCollectionsEnum.projects,
  );
  return result as Project | null;
};

/**
 * What a project update may change. Ownership (userId, workspaceId), ids and
 * the BOQ (its own endpoint) are server-owned: a member must not move a shared
 * project to another workspace or take it over.
 */
export const PROJECT_UPDATE_FIELDS = [
  "name",
  "description",
  "startDate",
  "endDate",
  "status",
  "settings",
  "resources",
  "tenderInfo",
] as const satisfies readonly (keyof UpdateProjectBody)[];

/** The allowed subset of a project update; `undefined` when nothing allowed (or operator keys). */
export const pickProjectUpdate = (body: unknown): UpdateProjectBody | undefined =>
  pickAllowedUpdate(body, PROJECT_UPDATE_FIELDS) as UpdateProjectBody | undefined;

const updateProject = async (
  projectId: string,
  body: UpdateProjectBody,
): Promise<Project | null> => {
  const fieldsToUpdate: Partial<Project> = {
    ...(pickProjectUpdate(body) ?? {}),
    updatedAt: new Date().toISOString(),
  };
  const result = await updateDocument<Project>(
    projectId,
    fieldsToUpdate,
    DBCollectionsEnum.projects,
  );
  return result as Project | null;
};

const ProjectServices = {
  getProjectsCount,
  createProject,
  getWorkspaceProjectsCount,
  getWorkspaceProjects,
  getProjectById,
  deleteProject,
  updateProjectBoq,
  updateProject,
};

export default ProjectServices;
