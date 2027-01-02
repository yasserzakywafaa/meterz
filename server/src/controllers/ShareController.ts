import type { NextFunction, Request, RequestHandler, Response } from "express";
import CONFIG from "../config";
import { isAdminUser, userIdOf } from "../middleware/ownership";
import { RULEBOOK_LANGUAGES, type RulebookLanguage } from "../services/steelTakeoff/rulebookText";
import { buildBoqPdf } from "../services/boq/boqPdf";
import { buildTakeoffWorkbook } from "../services/boq/takeoffWorkbook";
import { ShareError, answerShare, createDemoShare, createShare, readShare, shareFile, sharesOf, stopDemoShare, stopShare, viewShare } from "../services/takeoffShares";

/** Links to a takeoff. Making and stopping them needs a sign-in (apiGuards.ts); reading and answering needs the link. */

const STATUS: Record<ShareError["code"], number> = { invalid: 400, rulesChanged: 409, tooMany: 409, gone: 404, closed: 403, full: 409 };

const handle = (work: (request: Request, response: Response) => Promise<void>): RequestHandler => async (request: Request, response: Response, next: NextFunction) => {
  try {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
    await work(request, response);
  } catch (error) {
    if (error instanceof ShareError) {
      response.status(STATUS[error.code]).json({ message: error.message, code: error.code });
      return;
    }
    next(error);
  }
};

const create = handle(async (request, response) => {
  const seesRules = isAdminUser(request) || CONFIG.STEEL_RULES_ACCESS === "users";
  response.status(201).json(await createShare(request.body, userIdOf(request)!, seesRules));
});

const mine = handle(async (request, response) => void response.status(200).json({ shares: await sharesOf(userIdOf(request)!) }));

const stop = handle(async (request, response) => {
  if (!(await stopShare(String(request.params.shareId), userIdOf(request)!))) throw new ShareError("gone", "This link does not work any more");
  response.status(200).json({ shares: await sharesOf(userIdOf(request)!) });
});

/** ?lang=en|ar|de|fr */
const read = handle(async (request, response) => {
  const lang = RULEBOOK_LANGUAGES.find((l) => l === request.query.lang) ?? ("en" satisfies RulebookLanguage);
  response.status(200).json(await readShare(String(request.params.shareId), lang));
});

/** The page was opened. Nothing about who opened it is kept. */
const viewed = handle(async (request, response) => {
  await viewShare(String(request.params.shareId));
  response.status(204).end();
});

/** { rule: id | null, verdict: agree | change | comment, text, name } → all answers of the link */
const answer = handle(async (request, response) => void response.status(201).json({ answers: await answerShare(String(request.params.shareId), request.body) }));

const createDemo = handle(async (request, response) => void response.status(201).json(await createDemoShare(request.body)));

/** { stopKey }: as given when the link was made */
const stopDemo = handle(async (request, response) => {
  if (!(await stopDemoShare(String(request.params.shareId), request.body?.stopKey))) throw new ShareError("gone", "This link does not work any more");
  response.status(200).json({ stopped: true });
});

/** The bill of quantities behind a link, as a file: .pdf or .xlsx */
const file = (build: (paper: Awaited<ReturnType<typeof shareFile>>) => Promise<Buffer>, type: string, name: string) =>
  handle(async (request, response) => {
    const made = await build(await shareFile(String(request.params.shareId)));
    response.setHeader("Content-Type", type);
    response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    response.status(200).send(made);
  });
const pdf = file(buildBoqPdf, "application/pdf", "meterz-quantities.pdf");
const excel = file(buildTakeoffWorkbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "meterz-quantities.xlsx");

const ShareController = { create, mine, stop, read, viewed, answer, createDemo, stopDemo, pdf, excel };
export default ShareController;
