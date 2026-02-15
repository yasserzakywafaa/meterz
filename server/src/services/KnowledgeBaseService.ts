import {
  DBCollectionsEnum,
  deleteDocumentByQuery,
  getDocumentsByQueryFromDb,
} from "../models/mongoDb";
import {
  KBDocumentType,
  KnowledgeDocument,
  KnowledgeEntry,
  UpdateKBDocumentBody,
  UploadKBDocumentBody,
} from "../models/types/knowledgeBase";
import {
  createBulkDocuments,
  createDocument,
  deleteDocument,
  readDocument,
  updateDocument,
} from "../models/mongoDb/crudOperations";
import { deleteObject, getBucket, uploadFileToS3 } from "./amazonS3";

import CONFIG from "../config";
import { ObjectId } from "mongodb";

// ── Helpers ────────────────────────────────────────────────────────

function resolveFileType(mimeType: string, fileName: string): KBDocumentType {
  if (mimeType === "application/pdf") return "pdf";
  if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mimeType === "application/vnd.ms-excel"
  )
    return "xlsx";
  if (mimeType === "text/csv") return "csv";
  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  )
    return "docx";

  // Fallback: check extension
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "pdf";
  if (ext === "xlsx" || ext === "xls") return "xlsx";
  if (ext === "csv") return "csv";
  if (ext === "docx") return "docx";
  if (["png", "jpg", "jpeg"].includes(ext || "")) return "image";
  return "other";
}

// ── Document CRUD ──────────────────────────────────────────────────

async function uploadDocument(
  workspaceId: string,
  userId: string,
  file: Express.Multer.File,
  body: UploadKBDocumentBody,
): Promise<KnowledgeDocument> {
  // Check workspace document limit
  const existing = await getDocumentsByQueryFromDb<KnowledgeDocument>(
    { workspaceId } as any,
    DBCollectionsEnum.knowledgeDocuments,
  );
  if (existing.length >= CONFIG.KNOWLEDGE_BASE.MAX_DOCUMENTS_PER_WORKSPACE) {
    throw new Error(
      `Workspace has reached the maximum of ${CONFIG.KNOWLEDGE_BASE.MAX_DOCUMENTS_PER_WORKSPACE} knowledge base documents`,
    );
  }

  const docId = new ObjectId();
  const s3Key = `workspaces/${workspaceId}/knowledgeBase/${docId.toString()}/${file.originalname}`;

  // Upload to S3
  const s3Url = await uploadFileToS3(s3Key, file.buffer, file.mimetype);

  const now = new Date();
  const doc: KnowledgeDocument = {
    _id: docId,
    workspaceId,
    uploadedBy: userId,
    fileName: file.originalname,
    fileType: resolveFileType(file.mimetype, file.originalname),
    fileSize: file.size,
    s3Key,
    s3Url,
    status: "uploaded",
    tags: body.tags ?? [],
    projectName: body.projectName,
    notes: body.notes,
    createdAt: now,
    updatedAt: now,
  };

  await createDocument(doc, DBCollectionsEnum.knowledgeDocuments);
  return doc;
}

async function listDocuments(
  workspaceId: string,
): Promise<KnowledgeDocument[]> {
  const docs = await getDocumentsByQueryFromDb<KnowledgeDocument>(
    { workspaceId } as any,
    DBCollectionsEnum.knowledgeDocuments,
  );
  // Sort newest first
  return docs.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

async function getDocument(docId: string): Promise<KnowledgeDocument | null> {
  const doc = await readDocument(
    new ObjectId(docId),
    DBCollectionsEnum.knowledgeDocuments,
  );
  return doc as KnowledgeDocument | null;
}

async function updateDocumentMetadata(
  docId: string,
  body: UpdateKBDocumentBody,
): Promise<KnowledgeDocument | null> {
  const fields: Record<string, any> = { updatedAt: new Date() };
  if (body.projectName !== undefined) fields.projectName = body.projectName;
  if (body.notes !== undefined) fields.notes = body.notes;
  if (body.tags !== undefined) fields.tags = body.tags;

  const updated = await updateDocument<KnowledgeDocument>(
    docId,
    fields,
    DBCollectionsEnum.knowledgeDocuments,
  );
  return updated as KnowledgeDocument | null;
}

async function deleteDocumentAndEntries(docId: string): Promise<boolean> {
  const doc = (await readDocument(
    new ObjectId(docId),
    DBCollectionsEnum.knowledgeDocuments,
  )) as KnowledgeDocument | null;

  if (doc?.s3Key) {
    const bucket = getBucket();
    try {
      await deleteObject(bucket, doc.s3Key);
    } catch {
      // Ignore 404 / NoSuchKey; object may already be deleted
    }
  }

  // Delete all associated knowledge entries
  await deleteDocumentByQuery(
    { sourceDocumentId: docId },
    DBCollectionsEnum.knowledgeEntries,
  );

  // Delete the document itself
  return deleteDocument(docId, DBCollectionsEnum.knowledgeDocuments);
}

// ── Knowledge Entries ──────────────────────────────────────────────

async function saveEntries(entries: KnowledgeEntry[]): Promise<number> {
  if (entries.length === 0) return 0;
  const result = await createBulkDocuments(
    entries,
    DBCollectionsEnum.knowledgeEntries,
  );
  return result.insertedCount;
}

async function getEntriesByWorkspace(
  workspaceId: string,
  entryType?: string,
): Promise<KnowledgeEntry[]> {
  const query: Record<string, any> = { workspaceId };
  if (entryType) query.entryType = entryType;

  return getDocumentsByQueryFromDb<KnowledgeEntry>(
    query as any,
    DBCollectionsEnum.knowledgeEntries,
  );
}

async function getEntriesByDocument(
  sourceDocumentId: string,
): Promise<KnowledgeEntry[]> {
  return getDocumentsByQueryFromDb<KnowledgeEntry>(
    { sourceDocumentId } as any,
    DBCollectionsEnum.knowledgeEntries,
  );
}

async function updateDocumentStatus(
  docId: string,
  status: KnowledgeDocument["status"],
  extra?: Partial<KnowledgeDocument>,
): Promise<void> {
  const fields: Record<string, any> = {
    status,
    updatedAt: new Date(),
    ...extra,
  };
  await updateDocument<KnowledgeDocument>(
    docId,
    fields,
    DBCollectionsEnum.knowledgeDocuments,
  );
}

const KnowledgeBaseService = {
  uploadDocument,
  listDocuments,
  getDocument,
  updateDocumentMetadata,
  deleteDocumentAndEntries,
  saveEntries,
  getEntriesByWorkspace,
  getEntriesByDocument,
  updateDocumentStatus,
};

export default KnowledgeBaseService;
