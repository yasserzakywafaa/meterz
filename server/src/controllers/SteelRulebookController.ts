import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/authMiddleware";
import { isAdminUser } from "../middleware/ownership";
import { userName } from "../models/types/user";
import { RuleChangedError, RuleEditError, readEdits, saveRuleEdit } from "../services/steelTakeoff/rulebookEdits";
import { RULEBOOK_LANGUAGES, type RulebookLanguage } from "../services/steelTakeoff/rulebookText";
import { rulebookView } from "../services/steelTakeoff/rulebookView";

/** The steel rules page. Who may call these is decided in middleware/apiGuards.ts. */

const view = async (request: AuthenticatedRequest) => {
  const lang = RULEBOOK_LANGUAGES.find((l) => l === request.query.lang) ?? ("en" satisfies RulebookLanguage);
  return rulebookView(await readEdits(), lang, isAdminUser(request));
};

/** ?lang=en|ar|de|fr */
const getRulebook = async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
  try {
    response.status(200).json(await view(request));
  } catch (error) {
    next(error);
  }
};

/** { title?, note?, confirmed?, settings?: { key: value }, covers? }; null takes an edit back to the rulebook. Answers with the whole page; 409 when a rule is confirmed with other defaults (`covers`) than it has now. */
const updateRule = async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
  try {
    await saveRuleEdit(request.params.ruleId, request.body, { id: String(request.user!._id), name: userName(request.user) || "Admin" });
    response.status(200).json(await view(request));
  } catch (error) {
    if (error instanceof RuleEditError || error instanceof RuleChangedError) {
      response.status(error instanceof RuleEditError ? 400 : 409).json({ message: error.message });
      return;
    }
    next(error);
  }
};

const SteelRulebookController = { getRulebook, updateRule };

export default SteelRulebookController;
