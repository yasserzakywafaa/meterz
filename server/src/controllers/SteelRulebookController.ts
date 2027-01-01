import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/authMiddleware";
import { isAdminUser } from "../middleware/ownership";
import { RuleEditError, readEdits, saveRuleEdit } from "../services/steelTakeoff/rulebookEdits";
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

/** { title?, note?, confirmed?, settings?: { key: value } }; null takes an edit back to the rulebook. Answers with the whole page. */
const updateRule = async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
  try {
    const user = request.user!;
    const name = [user.name?.givenName, user.name?.familyName].filter(Boolean).join(" ") || user.email || "Admin";
    await saveRuleEdit(request.params.ruleId, request.body, { id: String(user._id), name });
    response.status(200).json(await view(request));
  } catch (error) {
    if (error instanceof RuleEditError) {
      response.status(400).json({ message: error.message });
      return;
    }
    next(error);
  }
};

const SteelRulebookController = { getRulebook, updateRule };

export default SteelRulebookController;
