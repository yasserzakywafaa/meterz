import { ObjectId } from "mongodb";

import { Resource } from "./resource";

export enum WorkspaceRole {
  owner = "owner",
  member = "member",
}

export interface Workspace {
  _id?: ObjectId;
  name: string;
  slug: string;
  /** key of the picture in S3 (services/media.ts); older ones: its former address */
  logo?: string;
  joinCode: string;
  ownerId: string;
  resources?: Resource[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateWorkspaceBody {
  name: string;
  /** also move the projects the person already has into the workspace */
  moveProjects?: boolean;
}

export interface UpdateWorkspaceBody {
  name?: string;
  resources?: Resource[];
}

export interface JoinWorkspaceBody {
  joinCode: string;
}
