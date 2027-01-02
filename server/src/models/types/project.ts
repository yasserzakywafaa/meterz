import { BoqDocument, TenderInfoEmbedded } from "./boq";

import { Resource } from "./resource";

/** Per-element-type steel uplift factors for QTO accuracy calibration */
export interface SteelUpliftFactors {
  slab?: number;        // default 0.195 (19.5%)
  wall?: number;        // default 0.22
  beam?: number;        // default 0.27
  column?: number;      // default 0.30
  foundation?: number;  // default 0.22
  default?: number;     // default 0.25 for unmatched element types
}

/** Project context for AI and pricing (location, budget, risk, SMM). */
export interface ProjectSettingsEmbedded {
  location?: { country?: string; region?: string; currency?: string };
  projectType?: string;
  budget?: number;
  riskProfile?: "low" | "medium" | "high";
  contingencyPercent?: number;
  smm?: string;
  /** Per-element-type uplift factors for QTO steel weight calibration */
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
  /** the takeoff these quantities come from: it stays with the project */
  takeoffId?: string;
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
