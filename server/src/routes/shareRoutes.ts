import { Router } from "express";
import rateLimit from "express-rate-limit";
import ShareController from "../controllers/ShareController";
import END_POINTS from "../models/endpoints";
import { Refusal } from "../utils/refusal";

/** Links to a takeoff: services/takeoffShares.ts. */
const shareRoutes = Router();

const slowDown = new Refusal("tooManyRequests", "Too many requests. Please try again in a few minutes.").body;
/** Anyone with the link can write, without an account. */
const answerLimit = rateLimit({ windowMs: 15 * 60_000, limit: 60, message: slowDown });

const { SHARES, SHARE } = END_POINTS.DASHBOARD.QTO;
shareRoutes.post(SHARES, ShareController.create);
shareRoutes.get(SHARES, ShareController.mine);
shareRoutes.delete(SHARE, ShareController.stop);

shareRoutes.get(END_POINTS.SHARE.READ, ShareController.read);
shareRoutes.post(END_POINTS.SHARE.ANSWERS, answerLimit, ShareController.answer);

export default shareRoutes;
