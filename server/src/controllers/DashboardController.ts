import {
  DBCollectionsEnum,
  database,
  getPaginatedDocuments,
} from "../models/mongoDb";
import { NextFunction, Request, Response } from "express";
import {
  SubscriptionPlanEnum,
  User,
  UserRole,
  UserStatus,
} from "../models/types/user";
import {
  createDocument,
  deleteDocument,
} from "../models/mongoDb/crudOperations";

import { ObjectId } from "mongodb";
import { PageResponse } from "../models/types";
import { Project } from "../models/types/project";
import { getDocumentFromDb } from "../models/mongoDb";

export const getUsersCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ Getting Users Count...", {
    request: decodeURIComponent(request.path),
  });

  try {
    const collection = database.collection(DBCollectionsEnum.users);
    const count = await collection.countDocuments({
      status: UserStatus.active,
    });

    console.log("✅ Users count fetched:", { count });

    response.status(200).json({ count });
  } catch (error) {
    console.error("❌ Failed to get users count:", error);
    next(error);
  }
};

export const getAllUsers = async (
  request: Request,
  response: Response<PageResponse<User> | { message: string }>,
  next: NextFunction,
) => {
  console.log("⌛︎ Getting All Users...", {
    request: decodeURIComponent(request.path),
  });

  try {
    const pageNumber = parseInt(request.query.pageNumber as string) || 1;
    const pageSize = parseInt(request.query.pageSize as string) || 10;

    const { results, paging } = await getPaginatedDocuments<User>(
      {},
      DBCollectionsEnum.users,
      { pageNumber, pageSize },
      {
        sort: { createdAt: -1 },
      },
    );

    console.log("✅ Users fetched successfully:", {
      totalCount: paging?.totalCount,
      pageNumber,
      pageSize,
    });

    response.status(200).json({
      results,
      paging: paging || {
        pageNumber: 1,
        pageSize: 10,
        totalCount: 0,
        totalPagesCount: 0,
      },
    });
  } catch (error) {
    console.error("❌ Failed to get all users:", error);
    next(error);
  }
};

export const blockUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;

  console.log("⌛︎ Blocking User...", {
    userId,
    request: decodeURIComponent(request.path),
  });

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const collection = database.collection(DBCollectionsEnum.users);
    const result = await collection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { status: UserStatus.blocked } },
    );

    if (result.matchedCount === 0) {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    console.log("✅ User blocked successfully:", { userId });

    response.status(200).json({
      message: "✅ User blocked successfully",
    });
  } catch (error) {
    console.error("❌ Failed to block user:", error);
    next(error);
  }
};

export const unblockUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;

  console.log("⌛︎ Unblocking User...", {
    userId,
    request: decodeURIComponent(request.path),
  });

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const collection = database.collection(DBCollectionsEnum.users);
    const result = await collection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { status: UserStatus.active } },
    );

    if (result.matchedCount === 0) {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    console.log("✅ User unblocked successfully:", { userId });

    response.status(200).json({
      message: "✅ User unblocked successfully",
    });
  } catch (error) {
    console.error("❌ Failed to unblock user:", error);
    next(error);
  }
};

export const deleteUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;

  console.log("⌛︎ Deleting User...", {
    userId,
    request: decodeURIComponent(request.path),
  });

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const collection = database.collection(DBCollectionsEnum.users);
    const result = await collection.deleteOne({ _id: new ObjectId(userId) });

    if (result.deletedCount === 0) {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    console.log("✅ User deleted successfully:", { userId });

    response.status(200).json({
      message: "✅ User deleted successfully",
    });
  } catch (error) {
    console.error("❌ Failed to delete user:", error);
    next(error);
  }
};

export const getUserById = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;

  console.log("⌛︎ Getting User by ID...", {
    userId,
    request: decodeURIComponent(request.path),
  });

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const user = (await getDocumentFromDb(
      new ObjectId(userId),
      DBCollectionsEnum.users,
    )) as User | null;

    if (!user) {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    console.log("✅ User fetched successfully:", { userId });

    response.status(200).json(user);
  } catch (error) {
    console.error("❌ Failed to get user:", error);
    next(error);
  }
};

export const updateUserInfo = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;
  const { role, isPaidUser, projectCount, subscription } = request.body;

  console.log("⌛︎ Updating User Info...", {
    userId,
    role,
    isPaidUser,
    projectCount,
    subscription,
    request: decodeURIComponent(request.path),
  });

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const collection = database.collection(DBCollectionsEnum.users);
    const updateData: any = {};

    // Update role if provided
    if (role && Object.values(UserRole).includes(role)) {
      updateData.role = role;
    }

    // Update isPaidUser if provided
    if (typeof isPaidUser === "boolean") {
      updateData.isPaidUser = isPaidUser;
    }

    // Update projectCount if provided
    if (typeof projectCount === "number" && projectCount >= 0) {
      updateData.projectCount = projectCount;
    }

    // Update subscription fields if provided
    if (subscription) {
      if (
        subscription.type &&
        Object.values(SubscriptionPlanEnum).includes(subscription.type)
      ) {
        updateData["subscription.type"] = subscription.type;
      }

      if (
        typeof subscription.maxProjectsAllowed === "number" &&
        subscription.maxProjectsAllowed >= 0
      ) {
        updateData["subscription.maxProjectsAllowed"] =
          subscription.maxProjectsAllowed;
      }

      if (subscription.paymentStatus) {
        // Valid payment statuses from Stripe.Checkout.Session.PaymentStatus
        const validPaymentStatuses = ["paid", "unpaid", "no_payment_required"];
        if (validPaymentStatuses.includes(subscription.paymentStatus)) {
          updateData["subscription.paymentStatus"] = subscription.paymentStatus;
        }
      }

      if (subscription.api?.apiAccessAllowed !== undefined) {
        updateData["subscription.api.apiAccessAllowed"] =
          subscription.api.apiAccessAllowed;
      }
    }

    if (Object.keys(updateData).length === 0) {
      response.status(400).json({ message: "❌ No valid fields to update" });
      return;
    }

    const result = await collection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: updateData },
    );

    if (result.matchedCount === 0) {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    const updatedUser = (await getDocumentFromDb(
      new ObjectId(userId),
      DBCollectionsEnum.users,
    )) as User;

    console.log("✅ User info updated successfully:", { userId, updateData });

    response.status(200).json({
      message: "✅ User profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("❌ Failed to update user info:", error);
    next(error);
  }
};

// Project Controller
const createProject = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const { userId, name, description, startDate, endDate } = request.body;
  console.log("⌛︎ Creating Project...", { name });

  try {
    const project = await createDocument(
      {
        name,
        description,
        userId,
        startDate,
        endDate,
      },
      DBCollectionsEnum.projects,
    );

    console.log("✅ Project created successfully:", { project });

    response.status(201).json({
      message: "✅ Project created successfully",
      project,
    });
  } catch (error) {
    console.error("❌ Failed to create project:", error);
    next(error);
  }
};

const getUserProjects = async (
  request: Request,
  response: Response<PageResponse<Project> | { message: string }>,
  next: NextFunction,
) => {
  console.log("⌛︎ Getting User Projects...", {
    userId: new ObjectId(request.params.userId),
    request: decodeURIComponent(request.path),
  });

  try {
    const pageNumber = parseInt(request.query.pageNumber as string) || 1;
    const pageSize = parseInt(request.query.pageSize as string) || 10;

    const { results, paging } = await getPaginatedDocuments<Project>(
      { userId: request.params.userId },
      DBCollectionsEnum.projects,
      { pageNumber, pageSize },
      {
        sort: { createdAt: -1 },
      },
    );

    console.log("✅ Projects fetched successfully:", {
      totalCount: paging?.totalCount,
      pageNumber,
      pageSize,
    });

    response.status(200).json({
      results,
      paging: paging || {
        pageNumber: 1,
        pageSize: 10,
        totalCount: 0,
        totalPagesCount: 0,
      },
    });
  } catch (error) {
    console.error("❌ Failed to get all users:", error);
    next(error);
  }
};

const getProjectById = async (
  request: Request,
  response: Response<{ result: Project | null; message: string }>,
  next: NextFunction,
) => {
  console.log("⌛︎ Getting Project By ID...", {
    projectId: request.params.projectId,
  });

  try {
    const project = (await getDocumentFromDb(
      new ObjectId(request.params.projectId),
      DBCollectionsEnum.projects,
    )) as Project | null;

    if (!project) {
      response
        .status(404)
        .json({ result: null, message: "❌ Project not found" });
      return;
    }

    console.log("✅ Project fetched successfully:", { project });

    response.status(200).json({
      result: project,
      message: "✅ Project fetched successfully",
    });
  } catch (error) {
    console.error("❌ Failed to get project by ID:", error);
    next(error);
  }
};

const deleteProject = async (
  request: Request,
  response: Response<{ message: string }>,
  next: NextFunction,
) => {
  console.log("⌛︎ Deleting Project...", {
    projectId: request.params.projectId,
  });

  try {
    const result = await deleteDocument(
      request.params.projectId,
      DBCollectionsEnum.projects,
    );

    if (!result) {
      response.status(404).json({ message: "❌ Project not found" });
      return;
    }

    console.log("✅ Project deleted successfully:", {
      projectId: request.params.projectId,
    });

    response.status(200).json({
      message: "✅ Project deleted successfully",
    });
  } catch (error) {
    console.error("❌ Failed to delete project:", error);
    next(error);
  }
};

const DashboardController = {
  getUsersCount,
  getAllUsers,
  getUserById,
  updateUserInfo,
  blockUser,
  unblockUser,
  deleteUser,
  // Projects
  createProject,
  getUserProjects,
  getProjectById,
  deleteProject,
};

export default DashboardController;
