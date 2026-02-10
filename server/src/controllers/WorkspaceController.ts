import { NextFunction, Response } from "express";
import { CreateWorkspaceBody, JoinWorkspaceBody, UpdateWorkspaceBody } from "../models/types/workspace";
import { User } from "../models/types/user";
import { AuthenticatedRequest } from "../middleware/authMiddleware";
import WorkspaceService from "../services/workspaceService";

interface MulterRequest extends AuthenticatedRequest {
  file?: Express.Multer.File;
}

const createWorkspace = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { name } = req.body as CreateWorkspaceBody;
    const user = req.user as User;

    if (!name) {
      res.status(400).json({ message: "Workspace name is required" });
      return;
    }

    if (user.workspaceId) {
      res.status(400).json({ message: "User already belongs to a workspace" });
      return;
    }

    const workspace = await WorkspaceService.createWorkspace(
      name,
      user._id?.toString() || "",
    );

    res.status(201).json({ results: workspace });
  } catch (error) {
    next(error);
  }
};

const getWorkspace = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    if (!user.workspaceId) {
      res.status(404).json({ message: "User does not belong to a workspace" });
      return;
    }

    const workspace = await WorkspaceService.getWorkspaceById(user.workspaceId);
    if (!workspace) {
      res.status(404).json({ message: "Workspace not found" });
      return;
    }

    res.status(200).json({ results: workspace });
  } catch (error) {
    next(error);
  }
};

const getMembers = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    if (!user.workspaceId) {
      res.status(404).json({ message: "User does not belong to a workspace" });
      return;
    }

    const members = await WorkspaceService.getWorkspaceMembers(
      user.workspaceId,
    );
    res.status(200).json({ results: members });
  } catch (error) {
    next(error);
  }
};

const updateWorkspace = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    if (!user.workspaceId) {
      res.status(400).json({ message: "User does not belong to a workspace" });
      return;
    }

    const body = req.body as UpdateWorkspaceBody;
    const workspace = await WorkspaceService.updateWorkspace(
      user.workspaceId,
      body,
    );

    res.status(200).json({ results: workspace });
  } catch (error) {
    next(error);
  }
};

const joinWorkspace = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { joinCode } = req.body as JoinWorkspaceBody;
    const user = req.user as User;

    if (!joinCode) {
      res.status(400).json({ message: "Join code is required" });
      return;
    }

    if (user.workspaceId) {
      res.status(400).json({ message: "User already belongs to a workspace" });
      return;
    }

    const workspace = await WorkspaceService.joinWorkspace(
      joinCode,
      user._id?.toString() || "",
    );

    if (!workspace) {
      res.status(404).json({ message: "Invalid join code" });
      return;
    }

    res.status(200).json({ results: workspace });
  } catch (error) {
    next(error);
  }
};

const removeMember = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    const memberId = req.params.memberId;

    if (!user.workspaceId) {
      res.status(400).json({ message: "User does not belong to a workspace" });
      return;
    }

    await WorkspaceService.removeMember(
      user.workspaceId,
      memberId,
      user._id?.toString() || "",
    );

    res.status(200).json({ message: "Member removed successfully" });
  } catch (error: any) {
    if (error.message?.includes("Only the workspace owner")) {
      res.status(403).json({ message: error.message });
      return;
    }
    next(error);
  }
};

const regenerateJoinCode = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    if (!user.workspaceId) {
      res.status(400).json({ message: "User does not belong to a workspace" });
      return;
    }

    const newCode = await WorkspaceService.regenerateJoinCode(
      user.workspaceId,
      user._id?.toString() || "",
    );

    res.status(200).json({ results: { joinCode: newCode } });
  } catch (error: any) {
    if (error.message?.includes("Only the workspace owner")) {
      res.status(403).json({ message: error.message });
      return;
    }
    next(error);
  }
};

const uploadLogo = async (
  req: MulterRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = req.user as User;
    if (!user.workspaceId) {
      res.status(400).json({ message: "User does not belong to a workspace" });
      return;
    }

    if (!req.file) {
      res.status(400).json({ message: "No file uploaded" });
      return;
    }

    const url = await WorkspaceService.uploadLogo(
      user.workspaceId,
      req.file.buffer,
      req.file.mimetype,
    );

    res.status(200).json({ results: { logo: url } });
  } catch (error) {
    next(error);
  }
};

const WorkspaceController = {
  createWorkspace,
  getWorkspace,
  getMembers,
  updateWorkspace,
  joinWorkspace,
  removeMember,
  regenerateJoinCode,
  uploadLogo,
};

export default WorkspaceController;
