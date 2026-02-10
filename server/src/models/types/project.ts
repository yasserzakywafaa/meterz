import { BoqDocument, TenderInfoEmbedded } from "./boq";

import { Resource } from "./resource";

/** Project context for AI and pricing (location, budget, risk, price URLs, SMM). */
export interface ProjectSettingsEmbedded {
  location?: { country?: string; region?: string; currency?: string };
  projectType?: string;
  budget?: number;
  riskProfile?: "low" | "medium" | "high";
  contingencyPercent?: number;
  priceSourceUrls?: string[];
  smm?: string;
}

export interface Project {
  _id: string;
  name: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  workspaceId?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  documents?: string[];
  tenderInfo?: TenderInfoEmbedded;
  /** BOQ (includes items and nested QTO summary / processedAt / sourceFiles). */
  boq?: BoqDocument;
  /** Project context for AI and pricing. */
  settings?: ProjectSettingsEmbedded;
  /** Project-scoped resources for rate buildup (material, labor, plant). */
  resources?: Resource[];
}

export enum ProjectStatus {
  active = "active",
  inactive = "inactive",
}

export interface SaveProjectBoqBody {
  boq: BoqDocument;
  tenderInfo?: TenderInfoEmbedded;
}

export interface UpdateProjectBody {
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  status?: ProjectStatus;
  settings?: ProjectSettingsEmbedded;
  resources?: Resource[];
  tenderInfo?: TenderInfoEmbedded;
}
