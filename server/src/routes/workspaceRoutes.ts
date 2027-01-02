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

const LOGO_MAX_MB = 2;
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LOGO_MAX_MB * 1024 * 1024, files: 1 } }).single("logo");
workspaceRoutes.post(
  END_POINTS.WORKSPACE.LOGO,
  authMiddleware,
  (req, res, next) =>
    logoUpload(req, res, (error: unknown) => {
      if (error) res.status(400).json({ message: `The logo must be one picture of up to ${LOGO_MAX_MB} MB` });
      else next();
    }),
  WorkspaceController.uploadLogo,
);
workspaceRoutes.get(END_POINTS.WORKSPACE.LOGO, authMiddleware, WorkspaceController.getLogo);

export default workspaceRoutes;
