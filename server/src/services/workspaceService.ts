import {
  DBCollectionsEnum,
  database,
  getDocumentByQueryFromDb,
  getDocumentsByQueryFromDb,
  updateUserInDb,
} from "../models/mongoDb";
import { UpdateWorkspaceBody, Workspace } from "../models/types/workspace";
import {
  createDocument,
  readDocument,
  updateDocument,
} from "../models/mongoDb/crudOperations";
import {
  deleteObject,
  getBucket,
  listObjectKeys,
  uploadFileToS3,
} from "./amazonS3";

import { ObjectId } from "mongodb";
import { User } from "../models/types/user";
import crypto from "crypto";

const generateJoinCode = (): string => {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
};

const generateSlug = (name: string): string => {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
  const suffix = crypto.randomBytes(2).toString("hex");
  return `${base}-${suffix}`;
};

const createWorkspace = async (
  name: string,
  ownerId: string,
): Promise<Workspace> => {
  const now = new Date();
  const workspace: Omit<Workspace, "_id"> = {
    name,
    slug: generateSlug(name),
    joinCode: generateJoinCode(),
    ownerId,
    createdAt: now,
    updatedAt: now,
  };

  const insertedId = await createDocument(
    workspace,
    DBCollectionsEnum.workspaces,
  );

  // Set the user's workspaceId
  await updateUserInDb(ownerId, {
    workspaceId: insertedId.toString(),
    workspaceJoinedAt: now,
  });

  return { ...workspace, _id: insertedId } as Workspace;
};

const getWorkspaceById = async (
  workspaceId: string,
): Promise<Workspace | null> => {
  const doc = await readDocument(
    new ObjectId(workspaceId),
    DBCollectionsEnum.workspaces,
  );
  return doc as Workspace | null;
};

const getWorkspaceMembers = async (workspaceId: string) => {
  const users = await getDocumentsByQueryFromDb<User>(
    { workspaceId } as any,
    DBCollectionsEnum.users,
  );

  return users.map((u) => ({
    _id: u._id.toString(),
    name: u.name,
    email: u.email,
    picture: u.picture,
    workspaceJoinedAt: u.workspaceJoinedAt,
  }));
};

const getWorkspaceMembersCount = async (
  workspaceId: string,
): Promise<number> => {
  const collection = database.collection(DBCollectionsEnum.users);
  return collection.countDocuments({ workspaceId } as any);
};

const joinWorkspace = async (
  joinCode: string,
  userId: string,
): Promise<Workspace | null> => {
  const workspace = (await getDocumentByQueryFromDb(
    { joinCode },
    DBCollectionsEnum.workspaces,
  )) as Workspace | null;

  if (!workspace) return null;

  const workspaceId = workspace._id?.toString();
  if (!workspaceId) return null;

  // Set the user's workspaceId
  await updateUserInDb(userId, {
    workspaceId,
    workspaceJoinedAt: new Date(),
  });

  return workspace;
};

const updateWorkspace = async (
  workspaceId: string,
  body: UpdateWorkspaceBody,
): Promise<Workspace | null> => {
  const fieldsToUpdate: Record<string, any> = {
    updatedAt: new Date(),
  };

  if (body.name) {
    fieldsToUpdate.name = body.name;
    fieldsToUpdate.slug = generateSlug(body.name);
  }

  if (body.resources !== undefined) {
    fieldsToUpdate.resources = body.resources;
  }

  const result = await updateDocument<Workspace>(
    workspaceId,
    fieldsToUpdate,
    DBCollectionsEnum.workspaces,
  );
  return result as Workspace | null;
};

const removeMember = async (
  workspaceId: string,
  memberUserId: string,
  requestingUserId: string,
): Promise<boolean> => {
  const workspace = await getWorkspaceById(workspaceId);
  if (!workspace) throw new Error("Workspace not found");
  if (workspace.ownerId !== requestingUserId) {
    throw new Error("Only the workspace owner can remove members");
  }
  if (memberUserId === requestingUserId) {
    throw new Error("Owner cannot remove themselves");
  }

  // Clear the member's workspaceId
  await updateUserInDb(memberUserId, {
    workspaceId: undefined,
    workspaceJoinedAt: undefined,
  });

  return true;
};

const regenerateJoinCode = async (
  workspaceId: string,
  requestingUserId: string,
): Promise<string> => {
  const workspace = await getWorkspaceById(workspaceId);
  if (!workspace) throw new Error("Workspace not found");
  if (workspace.ownerId !== requestingUserId) {
    throw new Error("Only the workspace owner can regenerate the join code");
  }

  const newCode = generateJoinCode();
  await updateDocument<Workspace>(
    workspaceId,
    { joinCode: newCode, updatedAt: new Date() },
    DBCollectionsEnum.workspaces,
  );

  return newCode;
};

const uploadLogo = async (
  workspaceId: string,
  buffer: Buffer,
  mimeType: string,
): Promise<string> => {
  const bucket = getBucket();
  const logoPrefix = `workspaces/${workspaceId}/`;

  const existingKeys = await listObjectKeys(bucket, logoPrefix);
  for (const key of existingKeys) {
    await deleteObject(bucket, key);
  }

  const ext = mimeType.split("/")[1] || "png";
  const fileName = `logo-${Date.now()}.${ext}`;
  const key = `${logoPrefix}${fileName}`;
  const url = await uploadFileToS3(key, buffer, mimeType);

  await updateDocument<Workspace>(
    workspaceId,
    { logo: url, updatedAt: new Date() },
    DBCollectionsEnum.workspaces,
  );

  return url;
};

const WorkspaceService = {
  createWorkspace,
  getWorkspaceById,
  getWorkspaceMembers,
  getWorkspaceMembersCount,
  joinWorkspace,
  updateWorkspace,
  removeMember,
  regenerateJoinCode,
  uploadLogo,
};

export default WorkspaceService;
