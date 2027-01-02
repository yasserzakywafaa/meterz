import { NextFunction, Request, Response } from "express";
import { SaveProjectBoqBody } from "../models/types/project";
import { AuthenticatedRequest } from "../middleware/authMiddleware";

import BoqExportService from "../services/BoqExportService";
import { deleteUserAccount } from "../services/userDeletionService";
import { ObjectId } from "mongodb";
import { Resource } from "../models/types/resource";
import { suggestBoqDescriptions } from "../services/BoqDescriptionService";
import { runBoqPricing, withProjectPrices } from "../services/BoqPricingService";
import { priceBoq } from "../services/boq/marketRates";
import { COUNTRIES } from "../services/marketPrices/catalog";
import {
  getFinancialSummary,
  getParetoItems,
  getValueEngineeringSuggestions,
} from "../services/FinancialAdvisorService";
import DashboardServices from "../services/dashboardService";
import { canAccessProject, projectScopeOf } from "../middleware/ownership";
import ProjectServices, { pickProjectUpdate } from "../services/projectService";
import type { Project } from "../models/types/project";
import QtoService from "../services/QtoService";
import type { QtoOverrides } from "../models/types/qto";
import type { PdfTakeoffDraft, PdfTakeoffOptions } from "../models/types/pdfTakeoff";
import { CorrectionError, readCorrectionInputs, readCorrections, type Correction } from "../services/pdfTakeoff/corrections";
import { MalformedDraftError } from "../services/pdfTakeoff/steelForSet";
import PdfTakeoffService, { type ReviewCorrections } from "../services/PdfTakeoffService";
import { compareBoq, readClientBoq } from "../services/BoqCompareService";
import type { BoqItem } from "../models/types/boq";
import { buildTakeoffWorkbook, type TakeoffFile } from "../services/boq/takeoffWorkbook";
import { buildBoqPdf } from "../services/boq/boqPdf";
import { readMissing } from "../services/boq/boqDocument";
import { media } from "../services/media";
import { jobStore, publicJob, type QtoJob, readResult } from "../services/qtoJobs";
import { keepWithProject, startTakeoff, type StartTakeoff, takeoffsOf } from "../services/takeoffs";
import CONFIG from "../config";
import { userName } from "../models/types/user";
import { currentRulebook, rulebookVersion } from "../services/steelTakeoff/rulebookEdits";
import WorkspaceService from "../services/workspaceService";
import { Refusal, type RefusalCode, refuse } from "../utils/refusal";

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

/** Text of the address, never an object the database would read as an operator. */
const queryText = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 100) || undefined : undefined);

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
      { workspaceId: queryText(request.query.workspaceId), q: queryText(request.query.q) },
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

// Projects: the caller's own and those of their workspace
const getProjectsCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    response.status(200).json(await ProjectServices.countProjects(projectScopeOf(request)));
  } catch (error) {
    next(error);
  }
};

/** A member shares a project of their own with the workspace: from then on it belongs to the workspace. */
const shareWithWorkspace = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const { userId, workspaceId } = projectScopeOf(request);
    if (!userId || !workspaceId) {
      response.status(400).json({ message: "User does not belong to a workspace" });
      return;
    }
    const moved = await ProjectServices.moveToWorkspace(userId, workspaceId, request.params.projectId);
    if (!moved) {
      response.status(404).json({ message: "Project not found" });
      return;
    }
    response.status(200).json({ results: { workspaceId } });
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
    const { pageNumber, pageSize } = request.query;
    const projects = await ProjectServices.listProjects(
      projectScopeOf(request),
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
    response.status(200).json({ results: await withProjectPrices(project as Project | null) });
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
    const body = pickProjectUpdate(request.body);
    if (!body) {
      response.status(400).json({ message: "❌ Nothing to update" });
      return;
    }
    const project = await ProjectServices.updateProject(projectId, body);
    response.status(200).json({ results: project });
  } catch (error) {
    next(error);
  }
};

/**
 * Save or update BOQ (and optional tender info, QTO summary) for a project.
 */
/** The takeoff behind the saved quantities stays with the project. The quantities are saved either way. */
const keepTakeoff = async (projectId: string, userId: string, takeoffId: string) => {
  try {
    await keepWithProject(projectId, userId, takeoffId);
  } catch (error) {
    console.error(`❌ [takeoff ${takeoffId.slice(0, 40)}] not kept with the project:`, error instanceof Error ? error.message : error);
  }
};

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
    if (project && typeof body.takeoffId === "string") await keepTakeoff(projectId, jobUserId(request), body.takeoffId);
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
    const priced = await withProjectPrices(project, String(request.query.country ?? ""));
    const summary = getFinancialSummary(priced);
    const pareto = getParetoItems(priced);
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
      await withProjectPrices(project),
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
    const buffer = await BoqExportService.generateBoqPdf(await withProjectPrices(project));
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
 * The project a takeoff is for: its id, undefined when none is named, or null with a 404 already sent
 * when the project is not one the caller may open.
 */
const projectFor = async (request: Request, response: Response): Promise<string | undefined | null> => {
  const id = request.body?.projectId;
  if (typeof id !== "string" || !id) return undefined;
  if (await mayOpen(request, id)) return id;
  response.status(404).json({ message: "Project not found" });
  return null;
};
const mayOpen = async (request: Request, projectId: string): Promise<boolean> =>
  ObjectId.isValid(projectId) && canAccessProject(request, (await ProjectServices.getProjectById(projectId)) as Project | null);

/** One takeoff of a kind at a time for an account: 409 with the one that runs, which the page then follows. */
const answeredRunning = async (request: Request, response: Response, kind: QtoJob["kind"]): Promise<boolean> => {
  const running = (await jobStore().list({ userId: jobUserId(request), kind, active: true })).map((j) => publicJob(j)).find((j) => j.status !== "failed");
  if (running) response.status(409).json({ ...new Refusal("takeoffRunning", "A takeoff is already running for your account. Showing its progress.").body, job: running });
  return !!running;
};

/**
 * Starts a takeoff and answers. The web app asks for it in the background (`background`) and gets 202 with the
 * job to follow. A page opened before that was possible waits for the result of a DWG or model takeoff, as it
 * always did; the files and the result are kept just the same.
 */
export const answerTakeoff = async (request: Request, response: Response, takeoff: StartTakeoff, ended?: () => void): Promise<void> => {
  const { job, finished, over } = await startTakeoff(takeoff);
  void over.then(ended);
  if (takeoff.kind === "pdf-takeoff" || request.body?.background) {
    response.status(202).json({ job: publicJob(job) });
    return;
  }
  await finished;
  const now = await jobStore().get(job._id);
  const gz = now?.status === "done" ? await readResult(now) : null;
  if (gz) sendGzippedJson(response, gz);
  else if (now?.refusal) refuse(response, now.refusal.code === "notStored" ? 503 : 400, new Refusal(now.refusal.code as RefusalCode, now.error ?? "", now.refusal.params));
  else refuse(response, 500, new Refusal("failed", "The takeoff could not be finished. Please try again or use other files."));
};

/** DWG / DXF drawings, models and bar schedules, or one ZIP of them. */
const cadTakeoff = (zip: boolean) => async (request: MulterRequest, response: Response, next: NextFunction) => {
  try {
    const uploads = (zip ? [request.file].filter(Boolean) : request.files ?? []) as Express.Multer.File[];
    console.log("⌛︎ DWG / model takeoff...", { files: uploads.length, zip });
    if (!uploads.length) {
      refuse(response, 400, new Refusal("noFiles", "No files uploaded"));
      return;
    }
    const projectId = await projectFor(request, response);
    if (projectId === null || (await answeredRunning(request, response, "cad-takeoff"))) return;
    await answerTakeoff(request, response, {
      userId: jobUserId(request),
      projectId,
      kind: "cad-takeoff",
      uploads,
      input: { zip, metadata: tenderMetadataFrom(request.body), overrides: parseOverrides(request.body) },
    });
  } catch (error) {
    console.error("❌ Failed to start the DWG / model takeoff:", error);
    next(error);
  }
};
const bulkUploadQto = cadTakeoff(false);
const processZipQto = cadTakeoff(true);

/**
 * Parse PDF takeoff options (uplift factors, default dimensions) from a
 * multipart field "options".
 */
export function parsePdfTakeoffOptions(body: Record<string, unknown>): PdfTakeoffOptions {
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

/** The options of a request with the steel rules in force. */
export const pdfTakeoffOptionsFor = async (body: Record<string, unknown> = {}): Promise<PdfTakeoffOptions> => ({
  ...parsePdfTakeoffOptions(body),
  steelRulebook: await currentRulebook(),
});

export const tenderMetadataFrom = (body: Record<string, any>) => ({
  tenderReferenceId: body.tenderReferenceId,
  submissionDeadline: body.submissionDeadline,
  discipline: body.discipline,
});

/**
 * AI takeoff from vector PDF drawings, as a background job: responds 202 with
 * a job id at once; the client polls GET /qto/jobs/:jobId and fetches
 * /qto/jobs/:jobId/result (the usual aggregated QTO result plus reviewable
 * drafts, `pdfTakeoff`) when it is done. A takeoff takes minutes, longer than
 * the hosting proxy keeps a request open.
 */
const pdfTakeoffQto = async (
  request: MulterRequest,
  response: Response,
  next: NextFunction,
) => {
  console.log("⌛︎ PDF AI takeoff...", { filesCount: request.files?.length || 0 });

  if (!CONFIG.PDF_TAKEOFF.ENABLED) {
    refuse(response, 503, new Refusal("pdfOff", "PDF takeoff is disabled on this server"));
    return;
  }
  if (!CONFIG.OPENROUTER_API_KEY) {
    refuse(response, 503, new Refusal("pdfOff", "AI is not configured (missing OpenRouter API key)"));
    return;
  }

  try {
    const files = request.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      refuse(response, 400, new Refusal("noFiles", "No PDF files uploaded"));
      return;
    }
    const projectId = await projectFor(request, response);
    if (projectId === null || (await answeredRunning(request, response, "pdf-takeoff"))) return;
    await answerTakeoff(request, response, {
      userId: jobUserId(request),
      projectId,
      kind: "pdf-takeoff",
      uploads: files,
      input: { metadata: tenderMetadataFrom(request.body), options: parsePdfTakeoffOptions(request.body) },
    });
  } catch (error) {
    console.error("❌ Failed to start PDF takeoff:", error);
    next(error);
  }
};

/** The authenticated user's id. */
const jobUserId = (request: Request): string => {
  const user = (request as AuthenticatedRequest).user as { _id?: { toString(): string } } | undefined;
  return user?._id?.toString() || "anonymous";
};

/**
 * May the caller open this takeoff? One in a project: whoever may open the project. Any other: who started it
 * (for the demo: whoever knows its random id).
 */
const mayOpenJob = async (request: Request, job: QtoJob): Promise<boolean> => {
  if (job.expiresAt && +job.expiresAt <= Date.now()) return false;
  return job.projectId ? mayOpen(request, job.projectId) : job.userId === jobUserId(request);
};

/** A job the caller may open, or a 404 already sent. */
const openedJob = async (request: Request, response: Response): Promise<QtoJob | null> => {
  const job = await jobStore().get(String(request.params.jobId || ""));
  if (job && (await mayOpenJob(request, job))) return job;
  response.status(404).json({ message: "Takeoff not found" });
  return null;
};

/** Status and progress of a background QTO job (polled every few seconds). */
const getQtoJob = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const job = await openedJob(request, response);
    if (job) response.status(200).json({ job: publicJob(job) });
  } catch (error) {
    next(error);
  }
};

/** The user's running PDF takeoff, if any: asked by pages that were opened before `projectTakeoffs`. */
const getActiveQtoJob = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const projectId = typeof request.query.projectId === "string" ? request.query.projectId : undefined;
    const jobs = await jobStore().list({ userId: jobUserId(request), kind: "pdf-takeoff", projectId, active: true });
    response.status(200).json({ job: jobs.map((j) => publicJob(j)).find((j) => j.status !== "failed") ?? null });
  } catch (error) {
    next(error);
  }
};

/** What the page of a project opens with: of PDF drawings and of DWG files / models the last takeoff each (requireProjectAccess). */
const projectTakeoffs = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const takeoffs = await takeoffsOf(request.params.projectId);
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ takeoffs: takeoffs.map(({ job, saved }) => ({ job: publicJob(job), saved: saved && publicJob(saved) })) });
  } catch (error) {
    next(error);
  }
};

/** One of the uploaded files, by its place in the list. It is read with the server's own access: the file has no address. */
const getQtoJobFile = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const job = await openedJob(request, response);
    if (!job) return;
    const file = job.files?.[Number(request.params.file) - 1];
    const body = file && (await media().read(file.key));
    if (!body) {
      response.status(404).json({ message: "This file is not there any more" });
      return;
    }
    response.attachment(file.name);
    response.setHeader("Content-Type", "application/octet-stream");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "private, no-store");
    response.end(body);
  } catch (error) {
    next(error);
  }
};

/** A stored result goes out as it is kept: gzipped JSON. */
export const sendGzippedJson = (response: Response, gz: Buffer) => {
  response.status(200);
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Content-Encoding", "gzip");
  response.setHeader("Content-Length", String(gz.length));
  response.setHeader("Cache-Control", "no-store");
  response.end(gz);
};

/** The stored result of a finished job. */
const getQtoJobResult = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const job = await openedJob(request, response);
    if (!job) return;
    if (job.status !== "done") {
      response.status(409).json({ message: `Job is ${publicJob(job).status}`, job: publicJob(job) });
      return;
    }
    const gz = await readResult(job);
    if (!gz) {
      response.status(410).json({ message: "The result is not there any more. Please run the takeoff again." });
      return;
    }
    sendGzippedJson(response, gz);
  } catch (error) {
    next(error);
  }
};

/** What a review request brings with it: the record of corrections so far, and the new ones. */
const reviewFrom = (request: Request): ReviewCorrections => {
  const list = (raw: unknown) => {
    if (typeof raw !== "string" || !raw) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      throw new CorrectionError("The corrections are not readable");
    }
  };
  return {
    saved: readCorrections(list(request.body?.corrections)),
    added: readCorrectionInputs(list(request.body?.changes)),
    by: userName((request as AuthenticatedRequest).user),
  };
};

/** Keeps the record with the job, for as long as the job is there. The answer does not depend on it. */
const keepCorrections = async (request: Request, corrections: Correction[]) => {
  const id = request.body?.jobId;
  if (typeof id !== "string" || !id) return;
  try {
    const job = await jobStore().get(id);
    if (job && (await mayOpenJob(request, job))) await jobStore().update(id, { corrections });
  } catch (error) {
    console.warn(`[QTO job ${id}] the corrections were not kept:`, error instanceof Error ? error.message : error);
  }
};

/** The reviewed drafts of a request, or null with a 400 already sent. */
const draftsFrom = (request: Request, response: Response): PdfTakeoffDraft[] | null => {
  const raw = request.body?.drafts;
  let drafts: PdfTakeoffDraft[];
  try {
    drafts = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    response.status(400).json({ message: "❌ Invalid drafts payload" });
    return null;
  }
  if (!Array.isArray(drafts) || drafts.length === 0) {
    response.status(400).json({ message: "❌ No drafts to recompute" });
    return null;
  }
  const isValidDraft = (d: any) =>
    d && typeof d.fileName === "string" && Array.isArray(d.pages) &&
    d.pages.every((p: any) => Array.isArray(p?.polygons) && Array.isArray(p?.elements));
  if (!drafts.every(isValidDraft)) {
    response.status(400).json({ message: "❌ Malformed draft" });
    return null;
  }
  return drafts;
};

/** A request that cannot be used: answered with the reason. */
const answeredBadReview = (error: unknown, response: Response): boolean => {
  const message = error instanceof MalformedDraftError ? "❌ Malformed draft" : error instanceof CorrectionError ? error.message : "";
  if (message) response.status(400).json({ message });
  return !!message;
};

/** Which steel rules are in force now. A result that was calculated with others is run again. */
const steelRulesVersion = async (_request: Request, response: Response, next: NextFunction) => {
  try {
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ version: rulebookVersion(await currentRulebook()) });
  } catch (error) {
    next(error);
  }
};

/**
 * Recompute PDF takeoff quantities from reviewed drafts (no AI call), with the corrections so far
 * (`corrections`) and the new ones (`changes`).
 */
const pdfTakeoffRecompute = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const drafts = draftsFrom(request, response);
    if (!drafts) return;
    const result = PdfTakeoffService.recomputeFromDrafts(
      drafts,
      tenderMetadataFrom(request.body || {}),
      await pdfTakeoffOptionsFor(request.body),
      reviewFrom(request),
    );
    await keepCorrections(request, result.corrections ?? []);
    response.status(200).json(result);
  } catch (error) {
    if (answeredBadReview(error, response)) return;
    console.error("❌ Failed PDF takeoff recompute:", error);
    next(error);
  }
};

/** BOQ lines sent by the web app, or null with a 400 already sent. */
const itemsFrom = (request: Request, response: Response): BoqItem[] | null => {
  try {
    const items = JSON.parse(String(request.body?.items || "[]"));
    if (Array.isArray(items) && items.every((i) => i && typeof i === "object")) return items;
  } catch {
    // answered below
  }
  response.status(400).json({ message: "Invalid takeoff items" });
  return null;
};

/** { items, country } → the same lines at today's market prices, with date and source of each price. No AI: the stored prices. */
const priceTakeoffBoq = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { items, country, ownCurrency } = request.body ?? {};
    if (!Array.isArray(items) || items.length > 2000 || !items.every((i) => i && typeof i === "object")) {
      response.status(400).json({ message: "Invalid takeoff items" });
      return;
    }
    const priced = await priceBoq(items, String(country ?? ""), typeof ownCurrency === "string" ? ownCurrency : undefined);
    response.setHeader("Cache-Control", "no-store");
    response.status(200).json({ ...priced, countries: COUNTRIES.map((c) => c.code) });
  } catch (error) {
    next(error);
  }
};

/** What the files of a takeoff are made from (no AI call): a PDF takeoff from its `drafts`, any other from its BOQ `items`. */
const takeoffFileFrom = async (request: Request, response: Response): Promise<TakeoffFile | null> => {
  const list = (raw: unknown) => {
    try {
      return JSON.parse(String(raw || "[]"));
    } catch {
      return [];
    }
  };
  const text = (v: unknown, most: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, most) : undefined);
  const missing = readMissing(list(request.body?.missing));
  const about = { ...(missing.length ? { missing } : {}), project: text(request.body?.projectName, 200), reference: text(request.body?.tenderReferenceId, 100) };
  if (request.body?.drafts) {
    const drafts = draftsFrom(request, response);
    return drafts && { ...(await PdfTakeoffService.takeoffFile(drafts, tenderMetadataFrom(request.body), await pdfTakeoffOptionsFor(request.body), reviewFrom(request))), ...about };
  }
  const items = itemsFrom(request, response);
  if (!items) return null;
  const files = list(request.body?.files);
  return { items, files: Array.isArray(files) ? files.filter((f) => typeof f === "string").slice(0, 60) : [], ...about };
};

const sendTakeoff = (build: (file: TakeoffFile) => Promise<Buffer>, type: string, name: string) => async (request: Request, response: Response, next: NextFunction) => {
  try {
    const file = await takeoffFileFrom(request, response);
    if (!file) return;
    response.setHeader("Content-Type", type);
    response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    const { items, prices } = await priceBoq(file.items, String(request.body?.country ?? ""));
    response.status(200).send(await build(prices ? { ...file, items, prices, currency: prices.currency } : file));
  } catch (error) {
    if (answeredBadReview(error, response)) return;
    next(error);
  }
};

/** The takeoff as one Excel file, and its bill of quantities as a PDF. */
const takeoffWorkbook = sendTakeoff(buildTakeoffWorkbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "meterz-quantities.xlsx");
const takeoffPdf = sendTakeoff(buildBoqPdf, "application/pdf", "meterz-quantities.pdf");

/**
 * Compare a client's BOQ (multipart `clientBoq`, .xlsx or .csv) with the takeoff's BOQ items
 * (field `items`, JSON): steel and concrete per element group, with the variance.
 */
const compareClientBoq = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const file = (request as Request & { file?: Express.Multer.File }).file;
    if (!file) {
      response.status(400).json({ message: "Upload the client's BOQ (.xlsx or .csv)" });
      return;
    }
    const items = itemsFrom(request, response);
    if (!items) return;
    let client;
    try {
      client = await readClientBoq(file.buffer, file.originalname);
    } catch (err) {
      response.status(422).json({ message: err instanceof Error ? err.message : "Could not read the BOQ" });
      return;
    }
    response.status(200).json(compareBoq(items, client));
  } catch (error) {
    next(error);
  }
};

const DashboardController = {
  shareWithWorkspace,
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
  takeoffWorkbook,
  takeoffPdf,
  priceTakeoffBoq,
  steelRulesVersion,
  compareClientBoq,
  getQtoJob,
  getActiveQtoJob,
  getQtoJobResult,
  getQtoJobFile,
  projectTakeoffs,
};

export default DashboardController;
