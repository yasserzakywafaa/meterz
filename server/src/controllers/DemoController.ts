import path from "path";
import type { NextFunction, Request, Response } from "express";
import CONFIG from "../config";
import type { AuthenticatedRequest } from "../middleware/authMiddleware";
import type { DemoRequest } from "../middleware/demoGuard";
import { storingDemoFiles, zipProblem } from "../services/DemoService";
import PdfTakeoffService from "../services/PdfTakeoffService";
import QtoService from "../services/QtoService";
import { currentAiRun, demoMoneyLeft, withAiRun, type AiRunOptions, type RunFound } from "../services/ai/run";
import { keepDemoResult } from "../services/demoResults";
import { Refusal, refuse } from "../utils/refusal";
import { jobStore, newJob, publicJob, runJob } from "../services/qtoJobs";
import { listSamples, sampleFile, sampleLicence, sampleOf, sampleResult } from "../services/demoSamples";
import { pdfTakeoffOptionsFor, sendGzippedJson, tenderMetadataFrom } from "./DashboardController";

/**
 * The takeoff of the dashboard for visitors of /demo: same services, no login, nothing saved to a
 * project. The uploaded files are kept in S3 under demo/.
 */

/** Demo jobs share this owner, so a signed-in user's jobs are out of reach; the random job id is the key to one. */
const DEMO_OWNER = "demo";

/** Lets the dashboard's job handlers serve demo jobs (and only those). */
const asDemoVisitor = (request: Request, _response: Response, next: NextFunction) => {
  (request as AuthenticatedRequest).user = { _id: DEMO_OWNER } as unknown as AuthenticatedRequest["user"];
  next();
};

/** What the AI may cost in one demo takeoff: its own limit, or what is left of the day. */
const demoRun = async (kind: AiRunOptions["kind"], files: Express.Multer.File[]): Promise<AiRunOptions> => ({
  surface: "demo",
  kind,
  files: files.length,
  types: typesOf(files),
  always: true,
  limitUsd: await demoMoneyLeft(kind === "pdf" ? CONFIG.AI.DEMO_LIMIT_USD : CONFIG.AI.DEMO_LIMIT_USD_CAD, CONFIG.AI.DEMO_LIMIT_USD_PER_DAY),
  ...(kind === "pdf" ? { limitUsdPerSheet: CONFIG.AI.DEMO_LIMIT_USD_PER_SHEET } : {}),
  maxSheets: CONFIG.DEMO.MAX_SHEETS,
});

const uploadedFiles = (request: Request) => request.files as Express.Multer.File[];
const typesOf = (files: Express.Multer.File[]) => [...new Set(files.map((f) => path.extname(f.originalname).slice(1, 6).toLowerCase()))].filter((t) => /^[a-z]+$/.test(t)).sort();

interface Measured {
  totalSteel?: { weight_tonnes: number };
  totalConcrete?: { volume_m3: number };
  steel?: { partial?: boolean } | null;
  steelGaps?: unknown[];
}
const foundIn = (r: Measured): RunFound => ({
  steelT: r.totalSteel?.weight_tonnes ?? 0,
  partial: !!r.steel?.partial || !!r.steelGaps?.length,
  concreteM3: r.totalConcrete?.volume_m3 ?? 0,
});
/** Notes in the run what was measured, and in the result which run it is: a link to these numbers then belongs to it. */
const noted = async <T extends object>(takeoff: () => Promise<T>): Promise<T & { runId?: string }> => {
  const result = await takeoff();
  const run = currentAiRun();
  if (!run) return result;
  run.found = foundIn(result as Measured);
  const shown = { ...result, runId: run.id };
  void keepDemoResult(run.id, shown);
  return shown;
};

/**
 * Run the takeoff, answer with its result, and always give the demo slot back: once the files are
 * in S3 too, because they are held in memory until then.
 */
const answerWith =
  (takeoff: (request: Request) => Promise<object>) =>
  async (request: DemoRequest, response: Response, next: NextFunction) => {
    const stored = storingDemoFiles(uploadedFiles(request));
    try {
      response.status(200).json(await withAiRun(await demoRun("cad", uploadedFiles(request)), () => noted(() => takeoff(request))));
    } catch (error) {
      console.error("❌ Demo takeoff failed:", error);
      if (response.headersSent) return next(error);
      refuse(response, 500, new Refusal("failed", "The takeoff could not be finished. Please try again or use other files."));
    } finally {
      void stored.then(() => request.releaseDemoSlot?.());
    }
  };

/** DWG/DXF drawings, Revit/IFC models and rebar schedules. */
const bulkUpload = answerWith((request) =>
  QtoService.processMultipleFiles(uploadedFiles(request), tenderMetadataFrom(request.body), { enableTextMining: true }),
);

const processZip = (request: DemoRequest, response: Response, next: NextFunction) => {
  const [file] = uploadedFiles(request);
  const problem = zipProblem(file.buffer);
  if (problem) {
    request.releaseDemoSlot?.();
    refuse(response, 400, problem);
    return;
  }
  return answerWith(() => QtoService.processZipFile(file, tenderMetadataFrom(request.body)))(request, response, next);
};

/** PDF drawings: a background job, as in the dashboard (202 + job id). */
const pdfTakeoff = async (request: DemoRequest, response: Response, next: NextFunction) => {
  try {
    if (!CONFIG.PDF_TAKEOFF.ENABLED || !CONFIG.OPENROUTER_API_KEY) {
      request.releaseDemoSlot?.();
      refuse(response, 503, new Refusal("pdfOff", "Reading PDF drawings is not available at the moment."));
      return;
    }
    const files = uploadedFiles(request);
    const options = await pdfTakeoffOptionsFor(request.body);
    const limits = await demoRun("pdf", files);
    const job = newJob(DEMO_OWNER, "pdf-takeoff", files.map((f) => f.originalname));
    await jobStore().create(job);
    // not awaited: runs after the response; the slot is held until it ends and the files are stored
    const stored = storingDemoFiles(files);
    void runJob(job._id, (report) =>
      withAiRun({ ...limits, jobId: job._id }, () =>
        noted(() => PdfTakeoffService.processPdfFiles(files, tenderMetadataFrom(request.body), options, undefined, report)),
      ),
    ).finally(() => stored.then(() => request.releaseDemoSlot?.()));
    response.status(202).json({ job: publicJob(job) });
  } catch (error) {
    request.releaseDemoSlot?.();
    next(error);
  }
};

const noSample = (response: Response) => refuse(response, 404, new Refusal("sampleGone", "This sample is not available at the moment."));

const samples = async (_request: Request, response: Response, next: NextFunction) => {
  try {
    response.status(200).json(await listSamples());
  } catch (error) {
    next(error);
  }
};

/** The takeoff of a sample, made in advance: no AI, no demo slot, no record of a run. */
const sample = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const known = sampleOf(request.params.sampleId);
    const gz = known && (await sampleResult(known.id));
    if (!gz) return void noSample(response);
    sendGzippedJson(response, gz);
  } catch (error) {
    next(error);
  }
};

/** One of the drawings, by its place in the list. Only files of the list can be asked for. */
const samplePdf = async (request: Request, response: Response) => {
  const known = sampleOf(request.params.sampleId);
  const name = known?.files[Number(request.params.file) - 1];
  const pdf = known && name && (await sampleFile(known.id, name).catch(() => null));
  if (!pdf) return void noSample(response);
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `inline; filename="${name}"`);
  response.setHeader("Cache-Control", "public, max-age=86400");
  response.end(pdf);
};

const licenceOfSamples = async (_request: Request, response: Response) => {
  const text = await sampleLicence().catch(() => null);
  if (!text) return void noSample(response);
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end(text);
};

const DemoController = { asDemoVisitor, bulkUpload, processZip, pdfTakeoff, samples, sample, samplePdf, licenceOfSamples };

export default DemoController;
