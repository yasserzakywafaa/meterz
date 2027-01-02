import { NextFunction, Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/authMiddleware";
import { User } from "../models/types/user";
import KnowledgeBaseService from "../services/KnowledgeBaseService";
import KnowledgeProcessingService from "../services/KnowledgeProcessingService";
import KnowledgeSuggestionService from "../services/KnowledgeSuggestionService";
import ProjectServices from "../services/projectService";
import { Project } from "../models/types/project";
import { KnowledgeDocument, KnowledgeEntry } from "../models/types/knowledgeBase";

/** A document as its workspace sees it: where the file is stays on the server. */
const shown = (doc: KnowledgeDocument) => {
  const { s3Key, s3Url, ...rest } = doc as KnowledgeDocument & { s3Url?: string };
  return rest;
};

function getWorkspaceId(req: Request): string {
  const user = (req as AuthenticatedRequest).user as User;
  if (!user?.workspaceId) {
    throw new Error("User does not belong to a workspace");
  }
  return user.workspaceId;
}

function getUserId(req: Request): string {
  const user = (req as AuthenticatedRequest).user as User;
  return user?._id?.toString() || "";
}

// ── Document CRUD ──────────────────────────────────────────────────

const uploadDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const userId = getUserId(req);
    const file = req.file;
    if (!file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const { projectName, notes, tags } = req.body;
    const parsedTags = tags
      ? typeof tags === "string"
        ? JSON.parse(tags)
        : tags
      : [];

    const doc = await KnowledgeBaseService.uploadDocument(
      workspaceId,
      userId,
      file,
      { projectName, notes, tags: parsedTags },
    );

    return res.status(201).json({ results: shown(doc) });
  } catch (error) {
    return next(error);
  }
};

const listDocuments = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const docs = await KnowledgeBaseService.listDocuments(workspaceId);
    return res.json({ results: docs.map(shown) });
  } catch (error) {
    return next(error);
  }
};

const getDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const doc = await KnowledgeBaseService.getDocument(req.params.docId);
    if (!doc || doc.workspaceId !== workspaceId) {
      return res.status(404).json({ message: "Document not found" });
    }

    // Also fetch associated entries
    const entries = await KnowledgeBaseService.getEntriesByDocument(
      req.params.docId,
    );

    return res.json({ results: { ...shown(doc), entries } });
  } catch (error) {
    return next(error);
  }
};

const updateDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const doc = await KnowledgeBaseService.getDocument(req.params.docId);
    if (!doc || doc.workspaceId !== workspaceId) {
      return res.status(404).json({ message: "Document not found" });
    }

    const updated = await KnowledgeBaseService.updateDocumentMetadata(
      req.params.docId,
      req.body,
    );
    return res.json({ results: updated && shown(updated) });
  } catch (error) {
    return next(error);
  }
};

const deleteDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const doc = await KnowledgeBaseService.getDocument(req.params.docId);
    if (!doc || doc.workspaceId !== workspaceId) {
      return res.status(404).json({ message: "Document not found" });
    }

    await KnowledgeBaseService.deleteDocumentAndEntries(req.params.docId);
    return res.json({ message: "Document deleted" });
  } catch (error) {
    return next(error);
  }
};

// ── Processing ─────────────────────────────────────────────────────

const processDocument = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const doc = await KnowledgeBaseService.getDocument(req.params.docId);
    if (!doc || doc.workspaceId !== workspaceId) {
      return res.status(404).json({ message: "Document not found" });
    }

    const entriesCount = await KnowledgeProcessingService.processDocument(
      req.params.docId,
    );
    return res.json({
      message: "Document processed successfully",
      entriesCount,
    });
  } catch (error) {
    return next(error);
  }
};

// ── Entries ────────────────────────────────────────────────────────

const listEntries = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const entryType = req.query.type as string | undefined;
    const entries = await KnowledgeBaseService.getEntriesByWorkspace(
      workspaceId,
      entryType,
    );
    return res.json({ results: entries });
  } catch (error) {
    return next(error);
  }
};

// ── Suggestions ────────────────────────────────────────────────────

const suggestResources = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const { projectId } = req.params;
    const suggestions = await KnowledgeSuggestionService.suggestResources(
      workspaceId,
      projectId,
    );
    return res.json({ results: suggestions });
  } catch (error) {
    return next(error);
  }
};

const suggestRates = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const { projectId } = req.params;
    const suggestions = await KnowledgeSuggestionService.suggestRatesForBoq(
      workspaceId,
      projectId,
    );
    return res.json({ results: suggestions });
  } catch (error) {
    return next(error);
  }
};

const suggestSettings = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const suggestion =
      await KnowledgeSuggestionService.suggestProjectSettings(workspaceId);
    return res.json({ results: suggestion });
  } catch (error) {
    return next(error);
  }
};

// ── Learn from Project (Phase 4) ──────────────────────────────────

const learnFromProject = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = getWorkspaceId(req);
    const { projectId } = req.params;

    const project = (await ProjectServices.getProjectById(
      projectId,
    )) as Project | null;
    if (!project || project.workspaceId !== workspaceId) {
      return res.status(404).json({ message: "Project not found" });
    }

    if (!project.boq?.items?.length) {
      return res
        .status(400)
        .json({ message: "Project has no BOQ items to learn from" });
    }

    const now = new Date();
    const entries: KnowledgeEntry[] = [];
    const resources = project.resources ?? [];

    // Extract resource prices from BOQ items that have rates
    for (const item of project.boq.items) {
      if (item.rate != null && item.rate > 0) {
        // Try to find the linked resource for type info
        const resource = item.resourceId
          ? resources.find((r) => r._id === item.resourceId)
          : undefined;

        entries.push({
          workspaceId,
          sourceDocumentId: `project:${projectId}`,
          entryType: "resource_price",
          data: {
            resourceName: resource?.name || item.description,
            resourceType: resource?.type || "material",
            unit: resource?.unit || item.unit,
            price: item.rate,
            currency: project.boq?.currency || project.settings?.location?.currency,
            location: project.settings?.location?.country,
            date: now.toISOString().slice(0, 10),
            source: project.name || "Project",
          },
          confidence: 0.95, // high confidence: these are actual project values
          createdAt: now,
        });
      }

      // BOQ patterns from all items
      if (item.description && item.unit) {
        entries.push({
          workspaceId,
          sourceDocumentId: `project:${projectId}`,
          entryType: "boq_pattern",
          data: {
            description: item.description,
            unit: item.unit,
            typicalRate: item.rate,
            smmStyle: project.settings?.smm,
            projectType: project.settings?.projectType,
          },
          confidence: 0.95,
          createdAt: now,
        });
      }
    }

    // Project config entry
    if (project.settings) {
      entries.push({
        workspaceId,
        sourceDocumentId: `project:${projectId}`,
        entryType: "project_config",
        data: {
          projectType: project.settings.projectType,
          location: project.settings.location,
          smm: project.settings.smm,
          riskProfile: project.settings.riskProfile,
          contingencyPercent: project.settings.contingencyPercent,
          currency: project.settings.location?.currency,
        },
        confidence: 1.0,
        createdAt: now,
      });
    }

    const savedCount = await KnowledgeBaseService.saveEntries(entries);

    return res.json({
      message: `Learned ${savedCount} entries from project "${project.name}"`,
      entriesCount: savedCount,
    });
  } catch (error) {
    return next(error);
  }
};

const KnowledgeBaseController = {
  uploadDocument,
  listDocuments,
  getDocument,
  updateDocument,
  deleteDocument,
  processDocument,
  listEntries,
  suggestResources,
  suggestRates,
  suggestSettings,
  learnFromProject,
};

export default KnowledgeBaseController;
