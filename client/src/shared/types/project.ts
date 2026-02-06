import { BoqDocument } from "./boq";
import { DisciplineTrade } from "./bulkUpload";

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
  tenderInfo?: {
    referenceId?: string;
    submissionDeadline?: string;
    discipline?: DisciplineTrade;
  };
  /** BOQ (includes items and nested QTO summary / processedAt / sourceFiles). */
  boq?: BoqDocument;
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
}
