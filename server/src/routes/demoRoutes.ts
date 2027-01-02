import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import CONFIG from "../config";
import DashboardController from "../controllers/DashboardController";
import DemoController from "../controllers/DemoController";
import { createDemoActionGuard, createDemoGuard, demoUpload, holdingDemoSlot } from "../middleware/demoGuard";
import { createCountStore } from "../middleware/takeoffLimit";
import { Refusal } from "../utils/refusal";
import END_POINTS from "../models/endpoints";
import { database } from "../models/mongoDb";
import { countDemo } from "../services/demoDays";

/** Public: the takeoff on /demo, without login. Limits are in middleware/demoGuard.ts. */
const demoRoutes = Router();

const takeoffGuard = createDemoGuard(
  createCountStore(() => database, "demoRateLimits"),
  {
    perHour: CONFIG.DEMO.TAKEOFFS_PER_HOUR,
    perDay: CONFIG.DEMO.TAKEOFFS_PER_DAY,
    concurrent: CONFIG.DEMO.MAX_CONCURRENT,
  },
);

const FIFTEEN_MINUTES = 15 * 60_000;
const slowDown = new Refusal("tooManyRequests", "Too many requests. Please try again in a few minutes.").body;
/** Recalculating and comparing: no AI, but some work. */
const actionLimit = rateLimit({ windowMs: FIFTEEN_MINUTES, limit: 60, message: slowDown });
/** One guard for both, so they share the places. The drafts of a PDF set can reach 40 MB. */
const actionGuard = createDemoActionGuard({ maxMb: 45, concurrent: 4 });
/** Progress polling: every 3 s is 300 in 15 minutes. */
const pollLimit = rateLimit({ windowMs: FIFTEEN_MINUTES, limit: 1500, message: slowDown });

demoRoutes.post(
  END_POINTS.DEMO.BULK_UPLOAD,
  takeoffGuard,
  demoUpload({ field: "dwgFiles", extensions: [".dwg", ".dxf", ".rvt", ".ifc", ".xlsx", ".xlsm", ".csv"], maxSchedules: CONFIG.DEMO.MAX_SCHEDULES }),
  DemoController.bulkUpload,
);

demoRoutes.post(
  END_POINTS.DEMO.PROCESS_ZIP,
  takeoffGuard,
  demoUpload({ field: "zipFile", extensions: [".zip"], maxFiles: 1 }),
  DemoController.processZip,
);

demoRoutes.post(
  END_POINTS.DEMO.PDF_TAKEOFF,
  takeoffGuard,
  demoUpload({
    field: "pdfFiles",
    extensions: [".pdf"],
    maxFiles: Math.min(CONFIG.DEMO.MAX_FILES, CONFIG.PDF_TAKEOFF.MAX_FILES),
  }),
  DemoController.pdfTakeoff,
);

/** The demo page was opened: one more for the day, nothing about the visitor. */
demoRoutes.post(END_POINTS.DEMO.VISITS, rateLimit({ windowMs: FIFTEEN_MINUTES, limit: 30, message: slowDown }), (_request, response) => {
  countDemo("visits");
  response.status(204).end();
});

/** No AI and little work. Samples are files that are read: no AI, so they do not use up a visitor's takeoffs. */
const lightLimit = rateLimit({ windowMs: FIFTEEN_MINUTES, limit: 300, message: slowDown });
demoRoutes.get(END_POINTS.DEMO.SAMPLES, lightLimit, DemoController.samples);
demoRoutes.get(END_POINTS.DEMO.SAMPLE_LICENCE, lightLimit, DemoController.licenceOfSamples);
demoRoutes.get(END_POINTS.DEMO.SAMPLE_RESULT, lightLimit, DemoController.sample);
demoRoutes.get(END_POINTS.DEMO.SAMPLE_FILE, lightLimit, DemoController.samplePdf);

demoRoutes.get(END_POINTS.DEMO.JOB, pollLimit, DemoController.asDemoVisitor, DashboardController.getQtoJob);
demoRoutes.get(END_POINTS.DEMO.JOB_RESULT, pollLimit, DemoController.asDemoVisitor, DashboardController.getQtoJobResult);
demoRoutes.get(END_POINTS.DEMO.JOB_FILE, lightLimit, DemoController.asDemoVisitor, DashboardController.getQtoJobFile);
demoRoutes.get(END_POINTS.DEMO.STEEL_RULES_VERSION, pollLimit, DashboardController.steelRulesVersion);

demoRoutes.post(
  END_POINTS.DEMO.PDF_TAKEOFF_RECOMPUTE,
  actionLimit,
  actionGuard,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DemoController.asDemoVisitor,
  holdingDemoSlot(DashboardController.pdfTakeoffRecompute),
);

demoRoutes.post(
  END_POINTS.DEMO.WORKBOOK,
  actionLimit,
  actionGuard,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DemoController.asDemoVisitor,
  holdingDemoSlot(DashboardController.takeoffWorkbook),
);

demoRoutes.post(
  END_POINTS.DEMO.BOQ_PDF,
  actionLimit,
  actionGuard,
  multer({ limits: { fieldSize: 40 * 1024 * 1024, fields: 10 } }).none(),
  DemoController.asDemoVisitor,
  holdingDemoSlot(DashboardController.takeoffPdf),
);

/** Asked again with every recalculation and every change of country. */
demoRoutes.post(END_POINTS.DEMO.PRICE_BOQ, lightLimit, DashboardController.priceTakeoffBoq);

demoRoutes.post(
  END_POINTS.DEMO.COMPARE_BOQ,
  actionLimit,
  actionGuard,
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, fieldSize: 5 * 1024 * 1024 } }).single("clientBoq"),
  holdingDemoSlot(DashboardController.compareClientBoq),
);

export default demoRoutes;
