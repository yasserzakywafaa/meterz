import { BoqDocument, TenderInfoEmbedded } from "./boq";

export interface Project {
  _id: string;
  name: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  documents?: string[];
  tenderInfo?: TenderInfoEmbedded;
  /** BOQ (includes items and nested QTO summary / processedAt / sourceFiles). */
  boq?: BoqDocument;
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
}
