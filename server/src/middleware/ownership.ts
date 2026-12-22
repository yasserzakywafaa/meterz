/**
 * Project access for regular users: a project is reachable by members of its
 * workspace (or its creator when it has none). Admins reach every project.
 */
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ObjectId } from "mongodb";

import { UserRole } from "../models/types/user";
import ProjectServices from "../services/projectService";

type AuthedUser = { _id?: unknown; role?: string; workspaceId?: unknown };

const userOf = (request: Request): AuthedUser | undefined =>
  (request as Request & { user?: AuthedUser }).user;

const str = (value: unknown): string | undefined =>
  value === undefined || value === null || value === "" ? undefined : String(value);

export const userIdOf = (request: Request) => str(userOf(request)?._id);
export const workspaceIdOf = (request: Request) => str(userOf(request)?.workspaceId);

export const isAdminUser = (request: Request): boolean => {
  const role = userOf(request)?.role;
  return role === UserRole.admin || role === UserRole.super_admin;
};

export const canAccessProject = (
  request: Request,
  project: { userId?: unknown; workspaceId?: unknown } | null | undefined,
): boolean => {
  if (!project) return false;
  if (isAdminUser(request)) return true;
  // A workspace project belongs to the workspace: only current members reach
  // it (a removed member who created it no longer does). A project without a
  // workspace belongs to its creator.
  const projectWorkspaceId = str(project.workspaceId);
  if (projectWorkspaceId) {
    const workspaceId = workspaceIdOf(request);
    return !!workspaceId && projectWorkspaceId === workspaceId;
  }
  const userId = userIdOf(request);
  return !!userId && str(project.userId) === userId;
};

/**
 * The project named by `params[key]` or `query[key]` must be reachable by the
 * caller. 400 on a malformed id, 404 when missing or not theirs (no probing).
 */
export const requireProjectAccess =
  (source: "params" | "query", key = "projectId"): RequestHandler =>
  async (request: Request, response: Response, next: NextFunction) => {
    const id = (request[source] as Record<string, unknown>)[key];
    if (typeof id !== "string" || !ObjectId.isValid(id)) {
      response.status(400).json({ message: `'${key}' is invalid` });
      return;
    }
    try {
      const project = (await ProjectServices.getProjectById(id)) as
        | { userId?: unknown; workspaceId?: unknown }
        | null;
      if (!canAccessProject(request, project)) {
        response.status(404).json({ message: "Project not found" });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };

/** Non-admins only list their own workspace's projects. */
export const bindOwnWorkspaceQuery: RequestHandler = (request, response, next) => {
  if (isAdminUser(request)) return next();
  const own = workspaceIdOf(request);
  const query = request.query as Record<string, unknown>;
  const requested = str(query.workspaceId);
  if (!own) {
    response.status(403).json({ message: "No workspace" });
    return;
  }
  if (requested && requested !== own) {
    response.status(403).json({ message: "Forbidden" });
    return;
  }
  query.workspaceId = own;
  next();
};

/** New projects belong to the caller and their workspace (admins may set both). */
export const bindProjectOwner: RequestHandler = (request, response, next) => {
  if (isAdminUser(request)) return next();
  const userId = userIdOf(request);
  if (!userId) {
    response.status(401).json({ message: "Not signed in" });
    return;
  }
  request.body = { ...(request.body ?? {}), userId, workspaceId: workspaceIdOf(request) };
  next();
};
