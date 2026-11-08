import { Resource } from "./resource";

export enum WorkspaceRole {
  owner = "owner",
  member = "member",
}

export interface Workspace {
  _id: string;
  name: string;
  slug: string;
  logo?: string;
  joinCode: string;
  ownerId: string;
  resources?: Resource[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  _id: string;
  name: { givenName: string; familyName: string };
  email: string;
  picture: string;
  workspaceJoinedAt?: string;
}
