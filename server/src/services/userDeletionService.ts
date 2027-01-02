import CONFIG from "../config";
import {
  DBCollectionsEnum,
  database,
  deleteDocumentByQuery,
  getDocumentFromDb,
  getDocumentsByQueryFromDb,
  updateUserInDb,
} from "../models/mongoDb";
import { KnowledgeDocument } from "../models/types/knowledgeBase";
import { User, UserRole } from "../models/types/user";
import { Workspace } from "../models/types/workspace";
import { ObjectId } from "mongodb";
import Stripe from "stripe";
import KnowledgeBaseService from "./KnowledgeBaseService";
import ProjectServices, { deleteWhatBelongsTo } from "./projectService";
import WorkspaceService from "./workspaceService";
import { removeSharesOf } from "./takeoffShares";
import { removeMedia } from "./media";
import { deleteTakeoffsOfUser } from "./takeoffs";
import { WORKSPACE_OWNER_DELETE_BLOCKED_MESSAGE } from "../constants/deleteAccount";

const secretKey = CONFIG.IS_DEV
  ? CONFIG.STRIPE_TEST_SECRET_KEY
  : CONFIG.STRIPE_LIVE_SECRET_KEY;

const stripe = new Stripe(secretKey ?? "", { typescript: true });

export interface DeleteUserAccountOptions {
  blockAdminSelfDelete?: boolean;
  isAdminDelete?: boolean;
}

export interface UserDeletionResult {
  deleted: {
    projects: number;
    knowledgeDocuments: number;
    workspaces: number;
  };
  warnings: string[];
}

const isAdminRole = (role: UserRole): boolean =>
  role === UserRole.admin || role === UserRole.super_admin;

const cleanupStripeForUser = async (user: User): Promise<string[]> => {
  const warnings: string[] = [];

  try {
    const subscriptionId = user.subscription?.id;
    if (subscriptionId) {
      await stripe.subscriptions.cancel(subscriptionId);
    }
  } catch (error) {
    console.error(
      "❌ Failed to cancel Stripe subscription during account deletion:",
      error,
    );
    warnings.push("stripe_subscription_cancel_failed");
  }

  try {
    if (user.stripeCustomerId) {
      await stripe.customers.del(user.stripeCustomerId);
    }
  } catch (error) {
    console.error(
      "❌ Failed to delete Stripe customer during account deletion:",
      error,
    );
    warnings.push("stripe_customer_delete_failed");
  }

  return warnings;
};

const deleteWorkspaceCascade = async (
  workspaceId: string,
): Promise<{ projects: number; knowledgeDocuments: number }> => {
  const projectsCollection = database.collection(DBCollectionsEnum.projects);
  // with their drawings, and links to their takeoffs, also those other members made
  for (const { _id } of await projectsCollection.find({ workspaceId }, { projection: { _id: 1 } }).toArray()) await deleteWhatBelongsTo(_id.toString());
  const projectsDeleteResult = await projectsCollection.deleteMany({
    workspaceId,
  });

  const knowledgeDocs = (await getDocumentsByQueryFromDb<KnowledgeDocument>(
    { workspaceId },
    DBCollectionsEnum.knowledgeDocuments,
  )) as KnowledgeDocument[];

  for (const doc of knowledgeDocs) {
    if (doc._id) {
      await KnowledgeBaseService.deleteDocumentAndEntries(doc._id.toString());
    }
  }

  await deleteDocumentByQuery(
    { workspaceId },
    DBCollectionsEnum.knowledgeEntries,
  );

  await removeMedia(`workspaces/${workspaceId}/`);

  await database.collection(DBCollectionsEnum.workspaces).deleteOne({
    _id: new ObjectId(workspaceId),
  });

  return {
    projects: projectsDeleteResult.deletedCount,
    knowledgeDocuments: knowledgeDocs.length,
  };
};

export const deleteUserAccount = async (
  userId: string,
  options: DeleteUserAccountOptions = {},
): Promise<UserDeletionResult> => {
  if (!ObjectId.isValid(userId)) {
    throw new Error("Invalid user ID");
  }

  const user = (await getDocumentFromDb(
    new ObjectId(userId),
    DBCollectionsEnum.users,
  )) as User | null;

  if (!user || !user._id) {
    throw new Error("User not found");
  }

  if (options.blockAdminSelfDelete && isAdminRole(user.role)) {
    throw new Error("Admin accounts cannot be deleted via self-service");
  }

  const userObjectId = user._id;
  const userIdString = userObjectId.toString();
  const warnings: string[] = [];
  let projectsDeleted = 0;
  let knowledgeDocumentsDeleted = 0;
  let workspacesDeleted = 0;

  if (user.workspaceId) {
    const workspace = (await WorkspaceService.getWorkspaceById(
      user.workspaceId,
    )) as Workspace | null;

    if (workspace?._id) {
      const workspaceId = workspace._id.toString();
      const isOwner = workspace.ownerId === userIdString;

      if (isOwner) {
        const memberCount =
          await WorkspaceService.getWorkspaceMembersCount(workspaceId);

        if (
          memberCount > 1 &&
          options.blockAdminSelfDelete &&
          !options.isAdminDelete
        ) {
          throw new Error(WORKSPACE_OWNER_DELETE_BLOCKED_MESSAGE);
        }

        if (memberCount > 1 && options.isAdminDelete) {
          const members = (await getDocumentsByQueryFromDb<User>(
            { workspaceId } as any,
            DBCollectionsEnum.users,
          )) as User[];

          for (const member of members) {
            const memberId = member._id?.toString();
            if (memberId && memberId !== userIdString) {
              await updateUserInDb(memberId, {
                workspaceId: undefined,
                workspaceJoinedAt: undefined,
              });
            }
          }
        }

        const cascade = await deleteWorkspaceCascade(workspaceId);
        projectsDeleted = cascade.projects;
        knowledgeDocumentsDeleted = cascade.knowledgeDocuments;
        workspacesDeleted = 1;
      }
    }
  }

  projectsDeleted += await ProjectServices.deletePersonalProjects(userIdString);

  warnings.push(...(await cleanupStripeForUser(user)));

  await removeSharesOf({ userId: userIdString });
  await deleteTakeoffsOfUser(userIdString);

  const usersCollection = database.collection(DBCollectionsEnum.users);
  const userDeleteResult = await usersCollection.deleteOne({
    _id: userObjectId,
  });

  if (userDeleteResult.deletedCount === 0) {
    throw new Error("Failed to delete user account");
  }

  console.log("✅ User account deleted successfully:", {
    userId: userIdString,
    projectsDeleted,
    knowledgeDocumentsDeleted,
    workspacesDeleted,
    warnings,
  });

  return {
    deleted: {
      projects: projectsDeleted,
      knowledgeDocuments: knowledgeDocumentsDeleted,
      workspaces: workspacesDeleted,
    },
    warnings,
  };
};
