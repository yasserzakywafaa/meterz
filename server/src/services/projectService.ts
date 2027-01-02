import { pickAllowedUpdate } from "@yasserzakywafaa/server-core";
import { Collection, ObjectId, type Filter } from "mongodb";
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
import { deleteTakeoffsOfProject } from "./takeoffs";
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

/** Whose projects: a person's own, and those of their workspace when they have one. */
export interface ProjectScope {
  userId?: string;
  workspaceId?: string;
}
type ProjectQuery = Filter<Project>;

/** A project without a workspace belongs to the person who made it. Older ones carry null instead of no field. */
const NO_WORKSPACE = { $in: [null, ""] };
const personalOf = (userId: string) =>
  ({ userId, workspaceId: NO_WORKSPACE }) as unknown as ProjectQuery;

/** The same rule as `canAccessProject` for members and individuals, as a query. */
export const visibleTo = ({ userId, workspaceId }: ProjectScope): ProjectQuery => {
  const any: ProjectQuery[] = [
    ...(workspaceId ? [{ workspaceId } as ProjectQuery] : []),
    ...(userId ? [personalOf(userId)] : []),
  ];
  // nobody signed in sees nothing, never the projects without an owner
  if (!any.length) return { _id: { $in: [] } } as ProjectQuery;
  return any.length === 1 ? any[0] : { $or: any };
};

const projectsCollection = () =>
  database.collection<Project>(DBCollectionsEnum.projects);

/** `personal`: those outside any workspace, which go with the account. */
const countProjects = async (scope: ProjectScope) => {
  const [count, personal] = await Promise.all([
    projectsCollection().countDocuments(visibleTo(scope)),
    projectsCollection().countDocuments(visibleTo({ userId: scope.userId })),
  ]);
  return { count, personal };
};

const listProjects = async (scope: ProjectScope, page: number, limit: number) =>
  getPaginatedDocuments(visibleTo(scope) as any, DBCollectionsEnum.projects, {
    pageNumber: page,
    pageSize: limit,
  });

/** Moves a person's own projects (or one of them) into a workspace. Gives how many moved. */
const moveToWorkspace = async (
  userId: string,
  workspaceId: string,
  projectId?: string,
): Promise<number> => {
  if (!userId || !workspaceId) return 0;
  const { modifiedCount } = await projectsCollection().updateMany(
    {
      ...personalOf(userId),
      ...(projectId ? { _id: new ObjectId(projectId) } : {}),
    } as ProjectQuery,
    { $set: { workspaceId, updatedAt: new Date().toISOString() } },
  );
  return modifiedCount;
};

/** Links to its takeoffs, its drawings and results: they go before the project, so that none is left without one. */
export const deleteWhatBelongsTo = async (projectId: string): Promise<void> => {
  await removeSharesOf({ projectId });
  await deleteTakeoffsOfProject(projectId);
};

/** With the account of a person: the projects that belong to nobody else. */
const deletePersonalProjects = async (userId: string): Promise<number> => {
  if (!userId) return 0;
  const mine = await projectsCollection()
    .find(personalOf(userId), { projection: { _id: 1 } })
    .toArray();
  for (const { _id } of mine) await deleteWhatBelongsTo(String(_id));
  return (await projectsCollection().deleteMany(personalOf(userId))).deletedCount;
};

const getWorkspaceProjectsCount = async (workspaceId: string) => {
  const collection: Collection<Project> = database.collection<Project>(
    DBCollectionsEnum.projects,
  );
  const documentsCount = await collection.countDocuments({ workspaceId });
  return documentsCount;
};

const getProjectById = async (projectId: string) => {
  return await readDocument(
    new ObjectId(projectId),
    DBCollectionsEnum.projects,
  );
};

const deleteProject = async (projectId: string) => {
  await deleteWhatBelongsTo(projectId);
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
  countProjects,
  listProjects,
  moveToWorkspace,
  deletePersonalProjects,
  getProjectById,
  deleteProject,
  updateProjectBoq,
  updateProject,
};

export default ProjectServices;
