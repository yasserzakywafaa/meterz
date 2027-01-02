import {
  DBCollectionsEnum,
  database,
  deleteDocument,
  getDocumentsByQueryFromDb,
  getPaginatedDocuments,
  readDocument,
  updateUserInDb,
} from "../models/mongoDb";
import { User, UserStatus } from "../models/types";

import { ObjectId, type Filter } from "mongodb";

const getUsersCount = async () => {
  const collection = database.collection(DBCollectionsEnum.users);
  const total = await collection.countDocuments();
  const active = await collection.countDocuments({ status: UserStatus.active });
  const blocked = await collection.countDocuments({
    status: UserStatus.blocked,
  });

  return { total, active, blocked };
};

const getAllUsers = async (pageNumber: number, pageSize: number, { workspaceId, q }: { workspaceId?: string; q?: string } = {}) => {
  const part = q && { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const { results, paging } = await getPaginatedDocuments<User>(
    {
      ...(workspaceId ? { workspaceId } : {}),
      ...(part ? { $or: [{ "name.givenName": part }, { "name.familyName": part }, { email: part }] } : {}),
    } as Filter<User>,
    DBCollectionsEnum.users,
    { pageNumber, pageSize },
    {
      sort: { createdAt: -1 },
    },
  );
  return {
    results,
    paging,
  };
};

const getUserById = async (userId: string) => {
  try {
    if (ObjectId.isValid(userId)) {
      return await readDocument(new ObjectId(userId), DBCollectionsEnum.users);
    } else {
      // Fallback to searching by userId field
      const users = await getDocumentsByQueryFromDb(
        { userId: userId } as any,
        DBCollectionsEnum.users,
      );
      return users[0];
    }
  } catch (e) {
    throw new Error("User not found");
  }
};

const updateUserInfo = async (userId: string, data: any) => {
  return await updateUserInDb(userId, data);
};

const blockUser = async (userId: string) => {
  return await updateUserInDb(userId, { status: UserStatus.blocked });
};

const unblockUser = async (userId: string) => {
  return await updateUserInDb(userId, { status: UserStatus.active });
};

const deleteUser = async (userId: string) => {
  return await deleteDocument(userId, DBCollectionsEnum.users);
};

const DashboardServices = {
  getUsersCount,
  getAllUsers,
  getUserById,
  updateUserInfo,
  blockUser,
  unblockUser,
  deleteUser,
};

export default DashboardServices;
