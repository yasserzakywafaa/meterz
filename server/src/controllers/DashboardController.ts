import { NextFunction, Request, Response } from "express";
import { SaveProjectBoqBody, UpdateProjectBody } from "../models/types/project";
import { AuthenticatedRequest } from "../middleware/authMiddleware";

import BoqExportService from "../services/BoqExportService";
import { deleteUserAccount } from "../services/userDeletionService";
import { ObjectId } from "mongodb";
import { Resource } from "../models/types/resource";
import { suggestBoqDescriptions } from "../services/BoqDescriptionService";
import { runBoqPricing } from "../services/BoqPricingService";
import {
  getFinancialSummary,
  getParetoItems,
  getValueEngineeringSuggestions,
} from "../services/FinancialAdvisorService";
import DashboardServices from "../services/dashboardService";
import ProjectServices from "../services/projectService";
import QtoService from "../services/QtoService";
import type { QtoOverrides } from "../models/types/qto";
import type { PdfTakeoffDraft, PdfTakeoffOptions } from "../models/types/pdfTakeoff";
import PdfTakeoffService from "../services/PdfTakeoffService";
import CONFIG from "../config";
import WorkspaceService from "../services/workspaceService";

const getUsersCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const usersCount = await DashboardServices.getUsersCount();
    response.status(200).json({ count: usersCount });
  } catch (error) {
    next(error);
  }
};

const getAllUsers = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const pageNumber = parseInt(request.query.pageNumber as string) || 1;
  const pageSize = parseInt(request.query.pageSize as string) || 10;

  try {
    const { results, paging } = await DashboardServices.getAllUsers(
      pageNumber,
      pageSize,
    );

    console.log("✅ Users fetched successfully:", {
      totalCount: paging?.totalCount,
      pageNumber,
      pageSize,
    });

    response.status(200).json({
      results,
      paging: paging || {
        pageNumber: 1,
        pageSize: 10,
        totalCount: 0,
        totalPagesCount: 0,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getUserById = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const user = await DashboardServices.getUserById(request.params.userId);
    response.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

const updateUserInfo = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const user = await DashboardServices.updateUserInfo(
      request.params.userId,
      request.body,
    );
    response.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

const blockUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const user = await DashboardServices.blockUser(request.params.userId);
    response.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

const unblockUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const user = await DashboardServices.unblockUser(request.params.userId);
    response.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

const deleteUser = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  const userId = request.params.userId;

  if (!userId || !ObjectId.isValid(userId)) {
    response.status(400).json({ message: "❌ Invalid user ID" });
    return;
  }

  try {
    const result = await deleteUserAccount(userId, { isAdminDelete: true });

    response.status(200).json({
      message: "✅ User deleted successfully",
      deleted: result.deleted,
      warnings: result.warnings,
    });
  } catch (error) {
    console.error("❌ Failed to delete user:", error);

    if (error instanceof Error && error.message === "User not found") {
      response.status(404).json({ message: "❌ User not found" });
      return;
    }

    next(error);
  }
};

// Projects (workspace-scoped for overview: current user's workspace only)
const getProjectsCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const req = request as AuthenticatedRequest;
    const workspaceId = req.user?.workspaceId;
    const projectsCount =
      workspaceId != null
        ? await ProjectServices.getWorkspaceProjectsCount(workspaceId)
        : 0;
    response.status(200).json({ count: projectsCount });
  } catch (error) {
    next(error);
  }
};

const createProject = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const body = request.body;

    // Auto-copy workspace resources into new project as a template
    if (body.workspaceId && (!body.resources || body.resources.length === 0)) {
      const workspace = await WorkspaceService.getWorkspaceById(body.workspaceId);
      if (workspace?.resources?.length) {
        const now = new Date().toISOString();
        body.resources = workspace.resources.map((r: Resource) => ({
          ...r,
          _id: new ObjectId().toString(),
          sourceWorkspaceId: body.workspaceId,
          createdAt: now,
          updatedAt: now,
        }));
      }
    }

    const projectId = await ProjectServices.createProject(body);
    response.status(201).json({
      results: { projectId },
    });
  } catch (error) {
    next(error);
  }
};

const getUserProjectsCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const workspaceId = request.query.workspaceId as string;
    const projectsCount = await ProjectServices.getWorkspaceProjectsCount(
      workspaceId,
    );
    response.status(200).json({ count: projectsCount });
  } catch (error) {
    next(error);
  }
};

const getWorkspaceMembersCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const req = request as AuthenticatedRequest;
    const workspaceId = req.user?.workspaceId;
    const count =
      workspaceId != null
        ? await WorkspaceService.getWorkspaceMembersCount(workspaceId)
        : 0;
    response.status(200).json({ count });
  } catch (error) {
    next(error);
  }
};

const getUserProjects = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const { workspaceId, pageNumber, pageSize } = request.query;
    const projects = await ProjectServices.getWorkspaceProjects(
      workspaceId as string,
      Number(pageNumber) || 1,
      Number(pageSize) || 10,
    );
    response.status(200).json(projects);
  } catch (error) {
    next(error);
  }
};

const getProjectById = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const project = await ProjectServices.getProjectById(
      request.query.projectId as string,
    );
    response.status(200).json({ results: project });
  } catch (error) {
    next(error);
  }
};

const deleteProject = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const project = await ProjectServices.deleteProject(
      request.params.projectId,
    );
    response.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

const updateProject = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const body = request.body as UpdateProjectBody;
    const project = await ProjectServices.updateProject(projectId, body);
    response.status(200).json({ results: project });
  } catch (error) {
    next(error);
  }
};

/**
 * Save or update BOQ (and optional tender info, QTO summary) for a project.
 */
const saveProjectBoq = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const body = request.body as SaveProjectBoqBody;
    if (!body?.boq?.items) {
      response.status(400).json({
        message: "Invalid request: boq.items is required",
      });
      return;
    }
    const project = await ProjectServices.updateProjectBoq(projectId, body);
    response.status(200).json(project);
  } catch (error) {
    next(error);
  }
};

/**
 * Suggest SMM-compliant BOQ descriptions for current items (AI). Does not persist.
 */
const suggestDescriptions = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = (await ProjectServices.getProjectById(projectId)) as any;
    const items = project?.boq?.items ?? [];
    if (!items.length) {
      response.status(400).json({ message: "No BOQ items to describe" });
      return;
    }
    const settings = project?.settings;
    const suggestions = await suggestBoqDescriptions({
      items: items.map((i: any) => ({
        item_no: i.item_no,
        description: i.description,
        quantity: i.quantity,
        unit: i.unit,
        notes: i.notes,
      })),
      smm: settings?.smm,
      projectType: settings?.projectType,
      location: settings?.location,
    });
    response.status(200).json({ suggestions });
  } catch (error) {
    next(error);
  }
};

/**
 * Run pricing: fetch prices from URLs, rate buildup, save BOQ.
 */
const runPricing = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = await runBoqPricing(projectId);
    response.status(200).json({ results: project });
  } catch (error) {
    next(error);
  }
};

/**
 * Get financial summary (budget vs total) and Pareto items.
 */
const getFinancialSummaryHandler = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = (await ProjectServices.getProjectById(projectId)) as any;
    if (!project) {
      response.status(404).json({ message: "Project not found" });
      return;
    }
    const summary = getFinancialSummary(project);
    const pareto = getParetoItems(project);
    response.status(200).json({ summary, pareto });
  } catch (error) {
    next(error);
  }
};

/**
 * Get value engineering suggestions (AI).
 */
const getValueEngineeringHandler = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = (await ProjectServices.getProjectById(projectId)) as any;
    if (!project) {
      response.status(404).json({ message: "Project not found" });
      return;
    }
    const suggestions = await getValueEngineeringSuggestions(project);
    response.status(200).json({ suggestions });
  } catch (error) {
    next(error);
  }
};

/**
 * Export project BOQ as XLSX.
 */
const exportBoqXlsx = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = (await ProjectServices.getProjectById(projectId)) as any;
    if (!project?.boq?.items?.length) {
      response.status(404).json({ message: "No BOQ found for this project" });
      return;
    }
    const template =
      (request.query.template as string) === "detailed" ? "detailed" : "default";
    const buffer = await BoqExportService.generateBoqTenderPackXlsx(
      project,
      template,
    );
    const filename =
      template === "detailed"
        ? `boq-tender-pack-${projectId}.xlsx`
        : `boq-${projectId}.xlsx`;
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`,
    );
    response.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    response.send(buffer);
  } catch (error) {
    next(error);
  }
};

/**
 * Export project BOQ as PDF.
 */
const exportBoqPdf = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectId = request.params.projectId as string;
    const project = (await ProjectServices.getProjectById(projectId)) as any;
    if (!project?.boq?.items?.length) {
      response.status(404).json({ message: "No BOQ found for this project" });
      return;
    }
    const buffer = await BoqExportService.generateBoqPdf(project);
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="boq-${projectId}.pdf"`,
    );
    response.setHeader("Content-Type", "application/pdf");
    response.send(buffer);
  } catch (error) {
    next(error);
  }
};

interface MulterRequest extends Request {
  file?: Express.Multer.File;
  files?: Express.Multer.File[];
}

/**
 * Parse QtoOverrides from a multipart/JSON request body field "overrides".
 */
function parseOverrides(body: Record<string, unknown>): QtoOverrides | undefined {
  try {
    const raw = body.overrides;
    if (!raw) return undefined;
    return typeof raw === "string" ? JSON.parse(raw) : (raw as QtoOverrides);
  } catch {
    return undefined;
  }
}

/**
 * Pre-scan uploaded DWG/DXF files (fast, no quantity extraction).
 * Returns layer info for the client-side layer mapping step.
 */
const preScanQto = async (
  request: MulterRequest,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ Pre-scan QTO layers...", { filesCount: request.files?.length || 0 });

  try {
    const files = request.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      response.status(400).json({ message: "❌ No files uploaded for pre-scan" });
      return;
    }

    const result = await QtoService.prescanMultipleFiles(files);
    response.status(200).json(result);
  } catch (error) {
    console.error("❌ Failed to pre-scan QTO:", error);
    next(error);
  }
};

/**
 * Bulk upload multiple DWG/DXF files (or a single file)
 */
const bulkUploadQto = async (
  request: MulterRequest,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ Bulk Upload QTO...", {
    filesCount: request.files?.length || 0,
  });

  try {
    const files = request.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      response.status(400).json({ message: "❌ No files uploaded" });
      return;
    }

    const metadata = {
      tenderReferenceId: request.body.tenderReferenceId,
      submissionDeadline: request.body.submissionDeadline,
      discipline: request.body.discipline,
    };
    const overrides = parseOverrides(request.body);

    const result = await QtoService.processMultipleFiles(files, metadata, overrides);
    response.status(200).json(result);
  } catch (error) {
    console.error("❌ Failed to bulk upload QTO:", error);
    next(error);
  }
};

/**
 * Process a ZIP archive containing DWG/DXF files
 */
const processZipQto = async (
  request: MulterRequest,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ Processing ZIP for QTO...", {
    fileName: request.file?.originalname,
  });

  try {
    if (!request.file) {
      response.status(400).json({ message: "❌ No ZIP file uploaded" });
      return;
    }

    const metadata = {
      tenderReferenceId: request.body.tenderReferenceId,
      submissionDeadline: request.body.submissionDeadline,
      discipline: request.body.discipline,
    };
    const overrides = parseOverrides(request.body);

    const result = await QtoService.processZipFile(request.file, metadata, overrides);
    response.status(200).json(result);
  } catch (error) {
    console.error("❌ Failed to process ZIP for QTO:", error);
    next(error);
  }
};

/**
 * Parse PDF takeoff options (uplift factors, default dimensions) from a
 * multipart field "options".
 */
function parsePdfTakeoffOptions(body: Record<string, unknown>): PdfTakeoffOptions {
  try {
    const raw = body.options;
    if (!raw) return {};
    const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as PdfTakeoffOptions;
    const options: PdfTakeoffOptions = {};
    if (parsed.upliftMap && typeof parsed.upliftMap === "object") {
      options.upliftMap = Object.fromEntries(
        Object.entries(parsed.upliftMap).filter(
          ([, v]) => typeof v === "number" && v >= 0 && v <= 1,
        ),
      );
    }
    if (parsed.defaults && typeof parsed.defaults === "object") {
      options.defaults = Object.fromEntries(
        Object.entries(parsed.defaults).filter(([, v]) => typeof v === "number" && v > 0),
      );
    }
    return options;
  } catch {
    return {};
  }
}

const tenderMetadataFrom = (body: Record<string, any>) => ({
  tenderReferenceId: body.tenderReferenceId,
  submissionDeadline: body.submissionDeadline,
  discipline: body.discipline,
});

/**
 * AI takeoff from vector PDF drawings. Returns the usual aggregated QTO result
 * plus reviewable drafts (`pdfTakeoff`).
 */
const pdfTakeoffQto = async (
  request: MulterRequest,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ PDF AI takeoff...", { filesCount: request.files?.length || 0 });

  if (!CONFIG.PDF_TAKEOFF.ENABLED) {
    response.status(503).json({ message: "PDF takeoff is disabled on this server" });
    return;
  }
  if (!CONFIG.OPENROUTER_API_KEY) {
    response.status(503).json({ message: "AI is not configured (missing OpenRouter API key)" });
    return;
  }

  try {
    const files = request.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      response.status(400).json({ message: "❌ No PDF files uploaded" });
      return;
    }
    const result = await PdfTakeoffService.processPdfFiles(
      files,
      tenderMetadataFrom(request.body),
      parsePdfTakeoffOptions(request.body),
    );
    response.status(200).json(result);
  } catch (error) {
    console.error("❌ Failed PDF takeoff:", error);
    next(error);
  }
};

/**
 * Recompute PDF takeoff quantities from reviewed drafts (no AI call).
 */
const pdfTakeoffRecompute = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const raw = request.body?.drafts;
    let drafts: PdfTakeoffDraft[];
    try {
      drafts = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      response.status(400).json({ message: "❌ Invalid drafts payload" });
      return;
    }
    if (!Array.isArray(drafts) || drafts.length === 0) {
      response.status(400).json({ message: "❌ No drafts to recompute" });
      return;
    }
    const isValidDraft = (d: any) =>
      d && typeof d.fileName === "string" && Array.isArray(d.pages) &&
      d.pages.every((p: any) => Array.isArray(p?.polygons) && Array.isArray(p?.elements));
    if (!drafts.every(isValidDraft)) {
      response.status(400).json({ message: "❌ Malformed draft" });
      return;
    }
    const result = PdfTakeoffService.recomputeFromDrafts(
      drafts,
      tenderMetadataFrom(request.body || {}),
      parsePdfTakeoffOptions(request.body || {}),
    );
    response.status(200).json(result);
  } catch (error) {
    console.error("❌ Failed PDF takeoff recompute:", error);
    next(error);
  }
};

const DashboardController = {
  getUsersCount,
  getAllUsers,
  getUserById,
  updateUserInfo,
  blockUser,
  unblockUser,
  deleteUser,
  // Projects
  getProjectsCount,
  getWorkspaceMembersCount,
  createProject,
  getUserProjectsCount,
  getUserProjects,
  getProjectById,
  updateProject,
  deleteProject,
  saveProjectBoq,
  suggestDescriptions,
  runPricing,
  getFinancialSummary: getFinancialSummaryHandler,
  getValueEngineering: getValueEngineeringHandler,
  exportBoqXlsx,
  exportBoqPdf,

  // QTO
  preScanQto,
  bulkUploadQto,
  processZipQto,
  pdfTakeoffQto,
  pdfTakeoffRecompute,
};

export default DashboardController;
