import { type RequestHandler, Router } from "express";
import rateLimit from "express-rate-limit";
import CONFIG from "../config";
import ShareController from "../controllers/ShareController";
import END_POINTS from "../models/endpoints";
import { DEMO_OFF } from "../middleware/demoGuard";
import { Refusal, refuse } from "../utils/refusal";

/** Links to a takeoff: services/takeoffShares.ts. */
const shareRoutes = Router();

const slowDown = new Refusal("tooManyRequests", "Too many requests. Please try again in a few minutes.").body;
/** Anyone with the link can write, without an account. */
const answerLimit = rateLimit({ windowMs: 15 * 60_000, limit: 60, message: slowDown });

/** Counting only: a page opened again and again by one address stops counting. */
const viewLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, message: slowDown });
/** Each download is built for the reader. */
const fileLimit = rateLimit({ windowMs: 15 * 60_000, limit: 40, message: slowDown });
/** A demo link is kept for weeks, so one visitor makes a few and not hundreds, and all of them together have a limit too. */
const linkLimit = rateLimit({ windowMs: 60 * 60_000, limit: 20, message: slowDown });
const allLinksLimit = rateLimit({ windowMs: 24 * 60 * 60_000, limit: 1000, keyGenerator: () => "all", message: slowDown });
const demoOn: RequestHandler = (_request, response, next) => (CONFIG.DEMO.ENABLED ? next() : refuse(response, 503, DEMO_OFF));

const { SHARES, SHARE } = END_POINTS.DASHBOARD.QTO;
shareRoutes.post(SHARES, ShareController.create);
shareRoutes.get(SHARES, ShareController.mine);
shareRoutes.delete(SHARE, ShareController.stop);

shareRoutes.get(END_POINTS.SHARE.READ, ShareController.read);
shareRoutes.post(END_POINTS.SHARE.VIEWS, viewLimit, ShareController.viewed);
shareRoutes.post(END_POINTS.SHARE.ANSWERS, answerLimit, ShareController.answer);
shareRoutes.get(END_POINTS.SHARE.PDF, fileLimit, ShareController.pdf);
shareRoutes.get(END_POINTS.SHARE.EXCEL, fileLimit, ShareController.excel);

shareRoutes.post(END_POINTS.DEMO.LINKS, demoOn, linkLimit, allLinksLimit, ShareController.createDemo);
shareRoutes.delete(END_POINTS.DEMO.LINK, fileLimit, ShareController.stopDemo);

export default shareRoutes;
