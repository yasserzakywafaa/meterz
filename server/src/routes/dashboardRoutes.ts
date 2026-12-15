import DashboardController from "../controllers/DashboardController";
import END_POINTS from "../models/endpoints";
import { authMiddleware } from "../middleware/authMiddleware";
import { Router } from "express";
import multer from "multer";
import CONFIG from "../config";

const dashboardRoutes = Router();

// Define API routes
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_USERS_COUNT,
  DashboardController.getUsersCount,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.USERS.GET_ALL_USERS,
  DashboardController.getAllUsers,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.USERS.GET_USER_BY_ID(":userId"),
  DashboardController.getUserById,
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.USERS.UPDATE_USER_INFO(":userId"),
  DashboardController.updateUserInfo,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.ADMIN.USERS.BLOCK_USER(":userId"),
  DashboardController.blockUser,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.ADMIN.USERS.UNBLOCK_USER(":userId"),
  DashboardController.unblockUser,
);

dashboardRoutes.delete(
  END_POINTS.DASHBOARD.USERS.DELETE_USER(":userId"),
  DashboardController.deleteUser,
);

// Overview (authenticated, workspace-scoped)
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_PROJECTS_COUNT,
  authMiddleware,
  DashboardController.getProjectsCount,
);
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_WORKSPACE_MEMBERS_COUNT,
  authMiddleware,
  DashboardController.getWorkspaceMembersCount,
);

// Project Routes

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.CREATE_PROJECT,
  DashboardController.createProject,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.USERS.GET_USER_PROJECTS_COUNT(":userId"),
  DashboardController.getUserProjectsCount,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.GET_USER_PROJECTS,
  DashboardController.getUserProjects,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.GET_PROJECT_BY_ID,
  DashboardController.getProjectById,
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.PROJECTS.UPDATE_PROJECT(":projectId"),
  DashboardController.updateProject,
);

dashboardRoutes.delete(
  END_POINTS.DASHBOARD.PROJECTS.DELETE_PROJECT(":projectId"),
  DashboardController.deleteProject,
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(":projectId"),
  DashboardController.saveProjectBoq,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.SUGGEST_BOQ_DESCRIPTIONS(":projectId"),
  DashboardController.suggestDescriptions,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.RUN_BOQ_PRICING(":projectId"),
  DashboardController.runPricing,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.FINANCIAL_SUMMARY(":projectId"),
  DashboardController.getFinancialSummary,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.VALUE_ENGINEERING(":projectId"),
  DashboardController.getValueEngineering,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_XLSX(":projectId"),
  DashboardController.exportBoqXlsx,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_PDF(":projectId"),
  DashboardController.exportBoqPdf,
);

// QTO - Pre-scan (fast layer-only scan, no quantity extraction)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PRE_SCAN,
  multer({ storage: multer.memoryStorage() }).array("dwgFiles", 30),
  DashboardController.preScanQto,
);

// QTO - Bulk upload (multiple files or single file)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.BULK_UPLOAD,
  multer({ storage: multer.memoryStorage() }).array("dwgFiles", 30),
  DashboardController.bulkUploadQto,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PROCESS_ZIP,
  multer({ storage: multer.memoryStorage() }).single("zipFile"),
  DashboardController.processZipQto,
);

// QTO - PDF + AI takeoff (vector PDF drawings)
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: CONFIG.PDF_TAKEOFF.MAX_FILE_SIZE_MB * 1024 * 1024,
    files: CONFIG.PDF_TAKEOFF.MAX_FILES,
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");
    if (isPdf) cb(null, true);
    else cb(new Error(`Only PDF files are accepted (got ${file.originalname})`));
  },
});

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF,
  authMiddleware,
  (req, res, next) =>
    pdfUpload.array("pdfFiles", CONFIG.PDF_TAKEOFF.MAX_FILES)(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({ message: err instanceof Error ? err.message : "Upload failed" });
        return;
      }
      next();
    }),
  DashboardController.pdfTakeoffQto,
);

// Background QTO jobs (PDF takeoff): poll status, fetch result, resume the active one
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOBS_ACTIVE, authMiddleware, DashboardController.getActiveQtoJob);
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOB, authMiddleware, DashboardController.getQtoJob);
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOB_RESULT, authMiddleware, DashboardController.getQtoJobResult);

// Recompute reviewed drafts (no AI). Multipart text fields avoid the 5 MB JSON limit.
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF_RECOMPUTE,
  authMiddleware,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DashboardController.pdfTakeoffRecompute,
);

// Client BOQ against the takeoff (no AI)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.COMPARE_BOQ,
  authMiddleware,
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, fieldSize: 5 * 1024 * 1024 } }).single("clientBoq"),
  DashboardController.compareClientBoq,
);

export default dashboardRoutes;
