import type { NextFunction, Request, Response } from "express";
import CONFIG from "../config";
import type { AuthenticatedRequest } from "../middleware/authMiddleware";
import type { DemoRequest } from "../middleware/demoGuard";
import { zipProblem } from "../services/DemoService";
import { listSamples, sampleFile, sampleLicence, sampleOf, sampleResult } from "../services/demoSamples";
import type { StartTakeoff } from "../services/takeoffs";
import { DEMO_OWNER } from "../services/takeoffShares";
import { Refusal, refuse } from "../utils/refusal";
import { answerTakeoff, parsePdfTakeoffOptions, sendGzippedJson, tenderMetadataFrom } from "./DashboardController";

/**
 * The takeoff of the dashboard for visitors of /demo: same services, no login, nothing saved to a
 * project. The uploaded files and the result are kept in S3 under demo/ for DEMO_KEEP_RESULTS_DAYS.
 */

/** Lets the dashboard's job handlers serve demo jobs (and only those): they share one owner, and the random job id is the key to one. */
const asDemoVisitor = (request: Request, _response: Response, next: NextFunction) => {
  (request as AuthenticatedRequest).user = { _id: DEMO_OWNER } as unknown as AuthenticatedRequest["user"];
  next();
};

const uploadedFiles = (request: Request) => request.files as Express.Multer.File[];

/** Runs as in the dashboard. The demo slot is given back once the takeoff has ended and its files are in S3, because they are held in memory until then. */
const takeoff = async (request: DemoRequest, response: Response, next: NextFunction, what: Pick<StartTakeoff, "kind" | "input">) => {
  try {
    await answerTakeoff(request, response, { ...what, userId: DEMO_OWNER, uploads: uploadedFiles(request) }, request.releaseDemoSlot);
  } catch (error) {
    request.releaseDemoSlot?.();
    next(error);
  }
};

/** DWG/DXF drawings, Revit/IFC models and rebar schedules. */
const bulkUpload = (request: DemoRequest, response: Response, next: NextFunction) =>
  takeoff(request, response, next, { kind: "cad-takeoff", input: { metadata: tenderMetadataFrom(request.body), overrides: { enableTextMining: true } } });

const processZip = (request: DemoRequest, response: Response, next: NextFunction) => {
  const problem = zipProblem(uploadedFiles(request)[0].buffer);
  if (problem) {
    request.releaseDemoSlot?.();
    refuse(response, 400, problem);
    return;
  }
  return takeoff(request, response, next, { kind: "cad-takeoff", input: { zip: true, metadata: tenderMetadataFrom(request.body) } });
};

const pdfTakeoff = (request: DemoRequest, response: Response, next: NextFunction) => {
  if (!CONFIG.PDF_TAKEOFF.ENABLED || !CONFIG.OPENROUTER_API_KEY) {
    request.releaseDemoSlot?.();
    refuse(response, 503, new Refusal("pdfOff", "Reading PDF drawings is not available at the moment."));
    return;
  }
  return takeoff(request, response, next, { kind: "pdf-takeoff", input: { metadata: tenderMetadataFrom(request.body), options: parsePdfTakeoffOptions(request.body) } });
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
