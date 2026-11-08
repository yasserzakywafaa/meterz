export type KBDocumentType = "xlsx" | "pdf" | "csv" | "docx";
export type KBDocumentStatus = "uploaded" | "processing" | "processed" | "error";
export type KnowledgeEntryType = "resource_price" | "boq_pattern" | "project_config" | "general";

export interface KnowledgeDocument {
  _id: string;
  workspaceId: string;
  uploadedBy: string;
  fileName: string;
  fileType: KBDocumentType;
  fileSize: number;
  s3Key: string;
  s3Url: string;
  status: KBDocumentStatus;
  tags?: string[];
  projectName?: string;
  notes?: string;
  entriesCount?: number;
  processingError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeEntry {
  _id: string;
  workspaceId: string;
  sourceDocumentId: string;
  entryType: KnowledgeEntryType;
  data: Record<string, unknown>;
  confidence: number;
  createdAt: string;
}

export interface KBResourceSuggestion {
  resourceName: string;
  resourceType: "material" | "labor" | "plant";
  unit: string;
  suggestedRate: number;
  currency?: string;
  occurrences: number;
  confidence: number;
  sources: string[];
}

export interface KBRateSuggestion {
  item_no: string;
  description: string;
  suggestedRate: number;
  currency?: string;
  confidence: number;
  source: string;
}

export interface KBSettingsSuggestion {
  projectType?: string;
  location?: { country?: string; region?: string };
  smm?: string;
  riskProfile?: string;
  contingencyPercent?: number;
  currency?: string;
  confidence: number;
}
