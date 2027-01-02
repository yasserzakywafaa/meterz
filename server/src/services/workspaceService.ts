import {
  DBCollectionsEnum,
  createDocument,
  database,
  getDocumentByQueryFromDb,
  getDocumentsByQueryFromDb,
  readDocument,
  updateDocument,
  updateUserInDb,
} from "../models/mongoDb";
import { UpdateWorkspaceBody, Workspace } from "../models/types/workspace";
import END_POINTS from "../models/endpoints";
import { media, putMedia, removeMedia } from "./media";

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

// ── Logo: a private file, which members see through the server ───────────

/** What a picture really is, whatever the browser calls it. Nothing that can carry a script (SVG). */
const pictureType = (b: Buffer): "png" | "jpeg" | "webp" | null => {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? "webp" : null;
};

/** `logo` of a workspace is a key. Before January 2027 it was the public address of the same file. */
const logoKeyOf = (workspaceId: string, logo?: string): string | null => {
  const key = logo && /(workspaces\/[^/?#]+\/logo-[^/?#]+)$/.exec(logo)?.[1];
  return key?.startsWith(`workspaces/${workspaceId}/`) ? key : null;
};

/** A workspace as its members get it: the address of the logo on this server, never where the file is. */
export const shownWorkspace = <T extends Workspace | null>(workspace: T): T => {
  if (!workspace) return workspace;
  const key = logoKeyOf(String(workspace._id), workspace.logo);
  const version = key?.replace(/^.*logo-|\.\w+$/g, "");
  return { ...workspace, logo: key ? `${END_POINTS.WORKSPACE.LOGO}?v=${version}` : undefined };
};

const readLogo = async (workspaceId: string): Promise<{ picture: Buffer; type: string } | null> => {
  const key = logoKeyOf(workspaceId, (await getWorkspaceById(workspaceId))?.logo);
  const picture = key && (await media().read(key));
  const type = picture && pictureType(picture);
  return picture && type ? { picture, type: `image/${type}` } : null;
};

/** The new one is stored and written down before the old one goes, and nothing but the old one goes. Null: not a picture we take. */
const uploadLogo = async (workspaceId: string, picture: Buffer): Promise<string | null> => {
  const type = pictureType(picture);
  if (!type) return null;
  const before = logoKeyOf(workspaceId, (await getWorkspaceById(workspaceId))?.logo);
  const key = `workspaces/${workspaceId}/logo-${Date.now()}.${type}`;
  await putMedia(key, picture, `image/${type}`);
  try {
    await updateDocument<Workspace>(workspaceId, { logo: key, updatedAt: new Date() }, DBCollectionsEnum.workspaces);
  } catch (error) {
    await removeMedia(key);
    throw error;
  }
  if (before && before !== key) await removeMedia(before);
  return shownWorkspace({ _id: workspaceId, logo: key } as unknown as Workspace).logo!;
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
  readLogo,
};

export default WorkspaceService;
