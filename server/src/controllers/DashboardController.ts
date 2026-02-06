import { NextFunction, Request, Response } from "express";
import { SaveProjectBoqBody, UpdateProjectBody } from "../models/types/project";

import BoqExportService from "../services/BoqExportService";
import DashboardServices from "../services/dashboardService";
import ProjectServices from "../services/projectService";
import QtoService from "../services/QtoService";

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
  try {
    const user = await DashboardServices.deleteUser(request.params.userId);
    response.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

// Projects
const getProjectsCount = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    const projectsCount = await ProjectServices.getProjectsCount();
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
    const projectId = await ProjectServices.createProject(request.body);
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
    const projectsCount = await ProjectServices.getUserProjectsCount(
      request.params.userId,
    );
    response.status(200).json({ count: projectsCount });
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
    const { userId, pageNumber, pageSize } = request.query;
    const projects = await ProjectServices.getUserProjects(
      userId as string,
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
    const buffer = await BoqExportService.generateBoqXlsx(project);
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="boq-${projectId}.xlsx"`,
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

    // Extract metadata from request body
    const metadata = {
      tenderReferenceId: request.body.tenderReferenceId,
      submissionDeadline: request.body.submissionDeadline,
      discipline: request.body.discipline,
    };

    // Stream the response
    await QtoService.processMultipleFilesStream(files, response, metadata);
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

    // Extract metadata from request body
    const metadata = {
      tenderReferenceId: request.body.tenderReferenceId,
      submissionDeadline: request.body.submissionDeadline,
      discipline: request.body.discipline,
    };

    // Stream the response
    await QtoService.processZipFile(request.file, response, metadata);
  } catch (error) {
    console.error("❌ Failed to process ZIP for QTO:", error);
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
  createProject,
  getUserProjectsCount,
  getUserProjects,
  getProjectById,
  updateProject,
  deleteProject,
  saveProjectBoq,
  exportBoqXlsx,
  exportBoqPdf,

  // QTO
  bulkUploadQto,
  processZipQto,
};

export default DashboardController;
