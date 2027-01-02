import { Router, type RequestHandler } from "express";
import multer from "multer";
import END_POINTS from "../models/endpoints";
import { authMiddleware as signedIn } from "../middleware/authMiddleware";
import { requireProjectAccess, workspaceIdOf } from "../middleware/ownership";
import KnowledgeBaseController from "../controllers/KnowledgeBaseController";
import CONFIG from "../config";

const knowledgeBaseRoutes = Router();
const KB = END_POINTS.WORKSPACE.KNOWLEDGE_BASE;

/** The knowledge base belongs to a workspace, which is optional. */
const authMiddleware: RequestHandler[] = [
  signedIn,
  (req, res, next) => {
    if (workspaceIdOf(req)) return next();
    res.status(403).json({ message: "The knowledge base needs a workspace" });
  },
];

const upload = multer({
  defParamCharset: "utf8",
  storage: multer.memoryStorage(),
  limits: {
    fileSize: CONFIG.KNOWLEDGE_BASE.MAX_FILE_SIZE_MB * 1024 * 1024,
  },
});

// ── Document CRUD ──────────────────────────────────────────────────

knowledgeBaseRoutes.post(
  KB.UPLOAD,
  authMiddleware,
  upload.single("file"),
  KnowledgeBaseController.uploadDocument,
);

knowledgeBaseRoutes.get(
  KB.LIST_DOCUMENTS,
  authMiddleware,
  KnowledgeBaseController.listDocuments,
);

knowledgeBaseRoutes.get(
  KB.GET_DOCUMENT(":docId"),
  authMiddleware,
  KnowledgeBaseController.getDocument,
);

knowledgeBaseRoutes.put(
  KB.UPDATE_DOCUMENT(":docId"),
  authMiddleware,
  KnowledgeBaseController.updateDocument,
);

knowledgeBaseRoutes.delete(
  KB.DELETE_DOCUMENT(":docId"),
  authMiddleware,
  KnowledgeBaseController.deleteDocument,
);

// ── Processing ─────────────────────────────────────────────────────

knowledgeBaseRoutes.post(
  KB.PROCESS_DOCUMENT(":docId"),
  authMiddleware,
  KnowledgeBaseController.processDocument,
);

// ── Entries ────────────────────────────────────────────────────────

knowledgeBaseRoutes.get(
  KB.LIST_ENTRIES,
  authMiddleware,
  KnowledgeBaseController.listEntries,
);

// ── Suggestions ────────────────────────────────────────────────────

knowledgeBaseRoutes.get(
  KB.SUGGEST_RESOURCES(":projectId"),
  authMiddleware,
  requireProjectAccess("params"),
  KnowledgeBaseController.suggestResources,
);

knowledgeBaseRoutes.get(
  KB.SUGGEST_RATES(":projectId"),
  authMiddleware,
  requireProjectAccess("params"),
  KnowledgeBaseController.suggestRates,
);

knowledgeBaseRoutes.get(
  KB.SUGGEST_SETTINGS,
  authMiddleware,
  KnowledgeBaseController.suggestSettings,
);

// ── Learn from Project ─────────────────────────────────────────────

knowledgeBaseRoutes.post(
  KB.LEARN_FROM_PROJECT(":projectId"),
  authMiddleware,
  KnowledgeBaseController.learnFromProject,
);

export default knowledgeBaseRoutes;
