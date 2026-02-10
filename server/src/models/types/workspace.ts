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
  logo?: string;
  joinCode: string;
  ownerId: string;
  resources?: Resource[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateWorkspaceBody {
  name: string;
}

export interface UpdateWorkspaceBody {
  name?: string;
  resources?: Resource[];
}

export interface JoinWorkspaceBody {
  joinCode: string;
}
