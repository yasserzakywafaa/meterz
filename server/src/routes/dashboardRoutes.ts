import DashboardController from "../controllers/DashboardController";
import END_POINTS from "../models/endpoints";
import { Router } from "express";
import multer from "multer";

const dashboardRoutes = Router();

// Define API routes
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_USERS_COUNT,
  DashboardController.getUsersCount
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.USERS.GET_ALL_USERS,
  DashboardController.getAllUsers
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.USERS.GET_USER_BY_ID(":userId"),
  DashboardController.getUserById
);

dashboardRoutes.put(
  END_POINTS.DASHBOARD.USERS.UPDATE_USER_INFO(":userId"),
  DashboardController.updateUserInfo
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.ADMIN.USERS.BLOCK_USER(":userId"),
  DashboardController.blockUser
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.ADMIN.USERS.UNBLOCK_USER(":userId"),
  DashboardController.unblockUser
);

dashboardRoutes.delete(
  END_POINTS.DASHBOARD.USERS.DELETE_USER(":userId"),
  DashboardController.deleteUser
);

// Project Routes
dashboardRoutes.get(
  END_POINTS.DASHBOARD.OVERVIEW.GET_PROJECTS_COUNT,
  DashboardController.getProjectsCount
);

dashboardRoutes.post(
  END_POINTS.DASHBOARD.PROJECTS.CREATE_PROJECT,
  DashboardController.createProject
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.GET_USER_PROJECTS,
  DashboardController.getUserProjects
);

dashboardRoutes.get(
  END_POINTS.DASHBOARD.PROJECTS.GET_PROJECT_BY_ID,
  DashboardController.getProjectById
);

dashboardRoutes.delete(
  END_POINTS.DASHBOARD.PROJECTS.DELETE_PROJECT(":projectId"),
  DashboardController.deleteProject
);

// QTO DEMO - Single file upload
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO_DEMO.UPLOAD,
  multer({ storage: multer.memoryStorage() }).single("dwgFile"),
  DashboardController.uploadStreamQtoDemo
);

// QTO DEMO - Bulk upload (multiple files)
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO_DEMO.BULK_UPLOAD,
  multer({ storage: multer.memoryStorage() }).array("dwgFiles", 30),
  DashboardController.bulkUploadQto
);

// QTO DEMO - ZIP archive upload
dashboardRoutes.post(
  END_POINTS.DASHBOARD.QTO_DEMO.PROCESS_ZIP,
  multer({ storage: multer.memoryStorage() }).single("zipFile"),
  DashboardController.processZipQto
);

export default dashboardRoutes;
