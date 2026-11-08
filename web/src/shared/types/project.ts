import { BoqDocument } from "./boq";
import { DisciplineTrade } from "./bulkUpload";
import { Resource } from "./resource";

export interface SteelUpliftFactors {
  slab?: number;
  wall?: number;
  beam?: number;
  column?: number;
  foundation?: number;
  default?: number;
}

export interface ProjectSettingsEmbedded {
  location?: { country?: string; region?: string; currency?: string };
  projectType?: string;
  budget?: number;
  riskProfile?: "low" | "medium" | "high";
  contingencyPercent?: number;
  smm?: string;
  steelUpliftFactors?: SteelUpliftFactors;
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
  tenderInfo?: {
    referenceId?: string;
    submissionDeadline?: string;
    discipline?: DisciplineTrade;
  };
  /** BOQ (includes items and nested QTO summary / processedAt / sourceFiles). */
  boq?: BoqDocument;
  /** Project context for AI and pricing. */
  settings?: ProjectSettingsEmbedded;
  /** Project-scoped resources for rate buildup. */
  resources?: Resource[];
}

export enum ProjectStatus {
  active = "active",
  inactive = "inactive",
}

export interface UpdateProjectBody {
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  status?: ProjectStatus;
  settings?: ProjectSettingsEmbedded;
  resources?: Resource[];
  tenderInfo?: {
    referenceId?: string;
    submissionDeadline?: string;
    discipline?: DisciplineTrade;
  };
}
