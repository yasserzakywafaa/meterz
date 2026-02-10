import { ObjectId } from "mongodb";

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
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateWorkspaceBody {
  name: string;
}

export interface UpdateWorkspaceBody {
  name?: string;
}

export interface JoinWorkspaceBody {
  joinCode: string;
}
