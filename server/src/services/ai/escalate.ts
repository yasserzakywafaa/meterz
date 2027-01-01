/**
 * A lighter model first, the usual one only when it is needed. The answer is checked by code (ids that
 * exist, tables that were read, scales that are printed); one that fails is never used, not even in
 * part. Is there no money left for the usual model, the question stays unanswered (AiLimitError), as
 * for any other call.
 */

import type { AiRoute } from "./router";
import { AiLimitError, currentAiRun } from "./run";

/** What is wrong with an answer, in a few words; null when it can be used. */
export type AnswerCheck = (answer: unknown) => string | null;

export const withEscalation = async (route: AiRoute, call: (route: AiRoute) => Promise<unknown>, check?: AnswerCheck): Promise<unknown> => {
  const { strongModel, ...first } = route;
  if (!strongModel) return call(first);
  const strong: AiRoute = { ...first, model: strongModel };
  // what nobody can check is not left to the lighter model
  if (!check) return call(strong);
  let why: string | null;
  try {
    const answer = await call(first);
    why = check(answer);
    if (!why) return answer;
  } catch (e) {
    if (e instanceof AiLimitError) throw e;
    why = `no answer: ${e instanceof Error ? e.message : e}`;
  }
  console.log(`[AI] ${route.pass}: asked again with ${strongModel} (${why})`);
  currentAiRun()?.escalated.push({ pass: route.pass, why: why.slice(0, 200) });
  return call(strong);
};
