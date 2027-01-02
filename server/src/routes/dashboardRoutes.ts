import DashboardController from "../controllers/DashboardController";
import AdminController from "../controllers/AdminController";
import SteelRulebookController from "../controllers/SteelRulebookController";
import END_POINTS from "../models/endpoints";
// Auth (and admin for users/admin sections) comes from apiGuard in server.ts.
import {
  bindProjectOwner,
  requireProjectAccess,
} from "../middleware/ownership";
import { Router } from "express";
import multer from "multer";
import CONFIG from "../config";
import { createCountStore, createTakeoffLimit } from "../middleware/takeoffLimit";
import { database } from "../models/mongoDb";
import { Refusal, refuse } from "../utils/refusal";

const dashboardRoutes = Router();

/** Browsers send file names as UTF-8; read any other way, Arabic or German ones are kept garbled. */
const FILES: multer.Options = { storage: multer.memoryStorage(), defParamCharset: "utf8" };

const takeoffLimit = createTakeoffLimit(
  createCountStore(() => database, "takeoffRateLimits"),
  { perHour: CONFIG.TAKEOFF_LIMITS.PER_HOUR, perDay: CONFIG.TAKEOFF_LIMITS.PER_DAY },
);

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

// Admin pages (apiGuard: admins only)
const { PROJECTS: ADMIN_PROJECTS, WORKSPACES: ADMIN_WORKSPACES, DEMOS } = END_POINTS.DASHBOARD.ADMIN;
dashboardRoutes.get(ADMIN_PROJECTS.GET_ALL_PROJECTS, AdminController.projects);
dashboardRoutes.get(ADMIN_WORKSPACES, AdminController.workspaces);
dashboardRoutes.get(DEMOS.SUMMARY, AdminController.demoSummary);
dashboardRoutes.get(DEMOS.RUNS, AdminController.demoRuns);
dashboardRoutes.get(DEMOS.RUN, AdminController.demoRun);
dashboardRoutes.get(DEMOS.RESULT, AdminController.demoResult);
dashboardRoutes.get(DEMOS.LINKS, AdminController.demoLinks);

// Steel rules: admins read and change them (apiGuard)
dashboardRoutes.get(END_POINTS.DASHBOARD.STEEL_RULEBOOK.GET, SteelRulebookController.getRulebook);
dashboardRoutes.put(END_POINTS.DASHBOARD.STEEL_RULEBOOK.UPDATE_RULE(":ruleId"), SteelRulebookController.updateRule);

// Overview (the caller's own, and their workspace's)
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_PROJECTS_COUNT,
  DashboardController.getProjectsCount,
);
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_WORKSPACE_MEMBERS_COUNT,
  DashboardController.getWorkspaceMembersCount,
);

// Project Routes

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.CREATE_PROJECT,
  bindProjectOwner,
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
  requireProjectAccess("query"),
  DashboardController.getProjectById,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.SHARE_WITH_WORKSPACE(":projectId"),
  requireProjectAccess("params"),
  DashboardController.shareWithWorkspace,
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.PROJECTS.UPDATE_PROJECT(":projectId"),
  requireProjectAccess("params"),
  DashboardController.updateProject,
);

dashboardRoutes.delete(
  END_POINTS.DASHBOARD.PROJECTS.DELETE_PROJECT(":projectId"),
  requireProjectAccess("params"),
  DashboardController.deleteProject,
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.PROJECTS.SAVE_PROJECT_BOQ(":projectId"),
  requireProjectAccess("params"),
  DashboardController.saveProjectBoq,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.TAKEOFFS(":projectId"),
  requireProjectAccess("params"),
  DashboardController.projectTakeoffs,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.SUGGEST_BOQ_DESCRIPTIONS(":projectId"),
  requireProjectAccess("params"),
  DashboardController.suggestDescriptions,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.RUN_BOQ_PRICING(":projectId"),
  requireProjectAccess("params"),
  DashboardController.runPricing,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.FINANCIAL_SUMMARY(":projectId"),
  requireProjectAccess("params"),
  DashboardController.getFinancialSummary,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.VALUE_ENGINEERING(":projectId"),
  requireProjectAccess("params"),
  DashboardController.getValueEngineering,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_XLSX(":projectId"),
  requireProjectAccess("params"),
  DashboardController.exportBoqXlsx,
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_PDF(":projectId"),
  requireProjectAccess("params"),
  DashboardController.exportBoqPdf,
);

// QTO - Pre-scan (fast layer-only scan, no quantity extraction)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PRE_SCAN,
  multer(FILES).array("dwgFiles", 30),
  DashboardController.preScanQto,
);

// QTO - Bulk upload (multiple files or single file)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.BULK_UPLOAD,
  takeoffLimit,
  multer(FILES).array("dwgFiles", 30),
  DashboardController.bulkUploadQto,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PROCESS_ZIP,
  takeoffLimit,
  multer(FILES).single("zipFile"),
  DashboardController.processZipQto,
);

/** What multer stopped the upload for. */
const uploadRefusal = (err: unknown): Refusal => {
  if (err instanceof Refusal) return err;
  const { MAX_FILES: n, MAX_FILE_SIZE_MB: mb } = CONFIG.PDF_TAKEOFF;
  const code = err instanceof multer.MulterError ? err.code : "";
  if (code === "LIMIT_FILE_SIZE") return new Refusal("fileTooLarge", `A PDF is larger than ${mb} MB.`, { mb });
  if (/LIMIT_(FILE_COUNT|UNEXPECTED_FILE)/.test(code)) return new Refusal("tooManyFiles", `Up to ${n} PDF files at a time.`, { n });
  return new Refusal("failed", err instanceof Error ? err.message : "Upload failed");
};

// QTO - PDF + AI takeoff (vector PDF drawings)
const pdfUpload = multer({
  ...FILES,
  limits: {
    fileSize: CONFIG.PDF_TAKEOFF.MAX_FILE_SIZE_MB * 1024 * 1024,
    files: CONFIG.PDF_TAKEOFF.MAX_FILES,
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");
    if (isPdf) cb(null, true);
    else cb(new Refusal("fileType", `Only PDF files are accepted (got ${file.originalname})`, { file: file.originalname }));
  },
});

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF,
  takeoffLimit,
  (req, res, next) =>
    pdfUpload.array("pdfFiles", CONFIG.PDF_TAKEOFF.MAX_FILES)(req, res, (err: unknown) => {
      if (err) {
        refuse(res, 400, uploadRefusal(err));
        return;
      }
      next();
    }),
  DashboardController.pdfTakeoffQto,
);

// A takeoff that runs in the background or is finished: status, result, uploaded files
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOBS_ACTIVE, DashboardController.getActiveQtoJob);
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOB, DashboardController.getQtoJob);
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOB_RESULT, DashboardController.getQtoJobResult);
dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.JOB_FILE, DashboardController.getQtoJobFile);

// Recompute reviewed drafts (no AI). Multipart text fields avoid the 5 MB JSON limit.
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.PDF_TAKEOFF_RECOMPUTE,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DashboardController.pdfTakeoffRecompute,
);

dashboardRoutes.get(END_POINTS.DASHBOARD.QTO.STEEL_RULES_VERSION, DashboardController.steelRulesVersion);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.WORKBOOK,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DashboardController.takeoffWorkbook,
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.BOQ_PDF,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DashboardController.takeoffPdf,
);

dashboardRoutes.post(END_POINTS.DASHBOARD.QTO.PRICE_BOQ, DashboardController.priceTakeoffBoq);

// Client BOQ against the takeoff (no AI)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO.COMPARE_BOQ,
  multer({ ...FILES, limits: { fileSize: 20 * 1024 * 1024, fieldSize: 5 * 1024 * 1024 } }).single("clientBoq"),
  DashboardController.compareClientBoq,
);

export default dashboardRoutes;
