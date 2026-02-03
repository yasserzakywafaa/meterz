import { AggregatedBoqResult, DisciplineTrade } from "./bulkUpload";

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
  // Tender/QTO specific fields
  tenderInfo?: {
    referenceId?: string;
    submissionDeadline?: string;
    discipline?: DisciplineTrade;
  };
  // QTO Results storage
  qtoResults?: {
    aggregatedResult?: AggregatedBoqResult;
    processedAt?: string;
    fileCount?: number;
  };
}

export enum ProjectStatus {
  active = "active",
  inactive = "inactive",
}
