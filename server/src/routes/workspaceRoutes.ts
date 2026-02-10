import { Router } from "express";
import multer from "multer";
import END_POINTS from "../models/endpoints";
import { authMiddleware } from "../middleware/authMiddleware";
import WorkspaceController from "../controllers/WorkspaceController";

const workspaceRoutes = Router();

workspaceRoutes.post(
  END_POINTS.WORKSPACE.CREATE,
  authMiddleware,
  WorkspaceController.createWorkspace,
);

workspaceRoutes.get(
  END_POINTS.WORKSPACE.GET,
  authMiddleware,
  WorkspaceController.getWorkspace,
);

workspaceRoutes.put(
  END_POINTS.WORKSPACE.UPDATE,
  authMiddleware,
  WorkspaceController.updateWorkspace,
);

workspaceRoutes.post(
  END_POINTS.WORKSPACE.JOIN,
  authMiddleware,
  WorkspaceController.joinWorkspace,
);

workspaceRoutes.get(
  END_POINTS.WORKSPACE.GET_MEMBERS,
  authMiddleware,
  WorkspaceController.getMembers,
);

workspaceRoutes.delete(
  END_POINTS.WORKSPACE.REMOVE_MEMBER(":memberId"),
  authMiddleware,
  WorkspaceController.removeMember,
);

workspaceRoutes.post(
  END_POINTS.WORKSPACE.REGENERATE_JOIN_CODE,
  authMiddleware,
  WorkspaceController.regenerateJoinCode,
);

workspaceRoutes.post(
  END_POINTS.WORKSPACE.UPLOAD_LOGO,
  authMiddleware,
  multer({ storage: multer.memoryStorage() }).single("logo"),
  WorkspaceController.uploadLogo,
);

export default workspaceRoutes;
