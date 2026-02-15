import { ObjectId } from "mongodb";

// ── Document statuses ──────────────────────────────────────────────
export type KBDocumentStatus =
  | "uploaded"
  | "processing"
  | "processed"
  | "failed";

export type KBDocumentType =
  | "pdf"
  | "xlsx"
  | "csv"
  | "docx"
  | "image"
  | "other";

// ── Knowledge Document (raw file metadata stored in MongoDB) ───────
export interface KnowledgeDocument {
  _id?: ObjectId;
  workspaceId: string;
  uploadedBy: string; // userId
  fileName: string; // original file name
  fileType: KBDocumentType;
  fileSize: number; // bytes
  s3Key: string; // S3 object key
  s3Url: string; // full S3 URL
  status: KBDocumentStatus;
  tags?: string[]; // user or AI-assigned tags
  projectName?: string; // user-provided context
  notes?: string; // user-provided context
  extractedText?: string; // raw text extracted from file (truncated)
  processingError?: string; // error message if processing failed
  entriesCount?: number; // how many KnowledgeEntries were extracted
  createdAt: Date;
  updatedAt: Date;
}

// ── Knowledge Entry types ──────────────────────────────────────────
export type KnowledgeEntryType =
  | "resource_price"
  | "boq_pattern"
  | "project_config"
  | "general";

export interface ResourcePriceEntry {
  resourceName: string;
  resourceType: "material" | "labor" | "plant";
  unit: string;
  price: number;
  currency?: string;
  location?: string;
  date?: string;
  source?: string;
}

export interface BoqPatternEntry {
  description: string;
  unit: string;
  typicalQuantityRange?: { min: number; max: number };
  typicalRate?: number;
  smmStyle?: string;
  projectType?: string;
}

export interface ProjectConfigEntry {
  projectType?: string;
  location?: { country?: string; region?: string };
  smm?: string;
  riskProfile?: string;
  contingencyPercent?: number;
  currency?: string;
}

export interface GeneralEntry {
  summary: string;
  details?: string;
  category?: string;
}

// ── Knowledge Entry (extracted structured data) ────────────────────
export interface KnowledgeEntry {
  _id?: ObjectId;
  workspaceId: string;
  sourceDocumentId: string; // links back to KnowledgeDocument._id
  entryType: KnowledgeEntryType;
  data: ResourcePriceEntry | BoqPatternEntry | ProjectConfigEntry | GeneralEntry;
  confidence: number; // 0-1
  createdAt: Date;
}

// ── API request/response shapes ────────────────────────────────────
export interface UploadKBDocumentBody {
  projectName?: string;
  notes?: string;
  tags?: string[];
}

export interface UpdateKBDocumentBody {
  projectName?: string;
  notes?: string;
  tags?: string[];
}

export interface KBResourceSuggestion {
  resourceName: string;
  resourceType: "material" | "labor" | "plant";
  unit: string;
  suggestedRate: number;
  currency?: string;
  occurrences: number; // how many times seen in KB
  confidence: number;
  sources: string[]; // source document names
}

export interface KBRateSuggestion {
  item_no: string;
  description: string;
  suggestedRate: number;
  currency?: string;
  confidence: number;
  source: string; // where this rate came from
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
