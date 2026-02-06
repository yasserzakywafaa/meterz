import { Collection, ObjectId } from "mongodb";
import {
  DBCollectionsEnum,
  database,
  getPaginatedDocuments,
} from "../models/mongoDb";
import {
  Project,
  SaveProjectBoqBody,
  UpdateProjectBody,
} from "src/models/types/project";
import {
  createDocument,
  deleteDocument,
  readDocument,
  updateDocument,
} from "../models/mongoDb/crudOperations";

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

const getUserProjectsCount = async (userId: string) => {
  const collection: Collection<Project> = database.collection<Project>(
    DBCollectionsEnum.projects,
  );
  const documentsCount = await collection.countDocuments({ userId: userId });
  return documentsCount;
};

const getUserProjects = async (userId: string, page: number, limit: number) => {
  return await getPaginatedDocuments(
    { userId: userId } as any, // Assuming project has userId field to link to user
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

const updateProject = async (
  projectId: string,
  body: UpdateProjectBody,
): Promise<Project | null> => {
  const fieldsToUpdate: Partial<Project> = {
    ...body,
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
  getUserProjectsCount,
  getUserProjects,
  getProjectById,
  deleteProject,
  updateProjectBoq,
  updateProject,
};

export default ProjectServices;
