import type { NextFunction, Request, RequestHandler, Response } from "express";
import { readResult } from "../services/qtoJobs";
import { demoTakeoffOf } from "../services/takeoffs";
import { sendGzippedJson } from "./DashboardController";
import { demoSummary, listDemoLinks, listDemoRuns, listProjects, listWorkspaces, readDemoRun } from "../services/adminService";

/** The admin pages. Who may ask is decided in apiGuards.ts. */
const answer = (read: (request: Request) => Promise<unknown>): RequestHandler => async (request: Request, response: Response, next: NextFunction) => {
  try {
    // the addresses of links are keys
    response.setHeader("Cache-Control", "no-store");
    const found = await read(request);
    if (found) response.status(200).json(found);
    else response.status(404).json({ message: "Not found" });
  } catch (error) {
    next(error);
  }
};

const demoResult: RequestHandler = async (request, response, next) => {
  try {
    const takeoff = await demoTakeoffOf(String(request.params.runId));
    const gz = takeoff && (await readResult(takeoff));
    if (gz) sendGzippedJson(response, gz);
    else response.status(404).json({ message: "Not kept" });
  } catch (error) {
    next(error);
  }
};

const AdminController = {
  demoResult,
  projects: answer((request) => listProjects(request.query)),
  workspaces: answer((request) => listWorkspaces(request.query)),
  demoSummary: answer(() => demoSummary()),
  demoRuns: answer((request) => listDemoRuns(request.query)),
  demoRun: answer((request) => readDemoRun(String(request.params.runId))),
  demoLinks: answer((request) => listDemoLinks(request.query)),
};
export default AdminController;
