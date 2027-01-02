/**
 * Which model answers which AI pass of a takeoff, how hard it may think, and what a call of that pass
 * usually costs. Every pass has a name of its own, so a cheaper model can take over one pass at a
 * time once it was measured. Set AI_MODEL_<PASS> or AI_EFFORT_<PASS> to change one
 * (AI_MODEL_TAKEOFF_REVIEW, AI_EFFORT_VIEW_LABELS).
 *
 * Two models for one pass: set AI_LIGHT_MODEL and the passes marked `light` ask that one first. Code
 * checks its answer, and only when the check fails is the usual model asked (services/ai/escalate.ts).
 * Without AI_LIGHT_MODEL every pass has one model, as before.
 */

export const AI_PASSES = [
  "sheet_reading",
  "view_labels",
  "steel_links",
  "schedule_copy",
  "takeoff_review",
  "dwg_hybrid_read",
  "dwg_hybrid_merge",
  "dwg_takeoff_review",
] as const;
export type AiPass = (typeof AI_PASSES)[number];

export const AI_EFFORTS = ["minimal", "low", "medium", "high"] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

export interface AiRoute {
  pass: AiPass;
  model: string;
  /** asked when the answer of `model` does not pass its check; undefined: there is only one model */
  strongModel?: string;
  /** undefined: the model decides */
  effort?: AiEffort;
  /** what one call costs before any of this run has been billed (USD) */
  estimateUsd: number;
  /** share of the run's money this pass may use up to, so that the passes after it still get some */
  upTo: number;
}

/**
 * Estimates: the PDF passes from billed runs, the DWG ones from their token sizes. The two checking
 * passes only raise flags and the steel links are checked by code, so these think less. The reading passes keep
 * the model's own setting until a lower one was measured.
 *
 * `light`: a cheaper model may answer first, because code can tell a bad answer from a good one. What
 * the plan labels and the DWG readings get wrong goes straight into the quantities: always the usual model.
 */
const PASSES: Record<AiPass, Pick<AiRoute, "estimateUsd" | "upTo" | "effort"> & { light?: true }> = {
  sheet_reading: { estimateUsd: 0.1, upTo: 0.5, light: true },
  view_labels: { estimateUsd: 0.24, upTo: 1 },
  steel_links: { estimateUsd: 0.045, upTo: 1, effort: "low", light: true },
  schedule_copy: { estimateUsd: 0.08, upTo: 1, effort: "low", light: true },
  takeoff_review: { estimateUsd: 0.06, upTo: 1, effort: "low", light: true },
  dwg_hybrid_read: { estimateUsd: 0.1, upTo: 1 },
  dwg_hybrid_merge: { estimateUsd: 0.2, upTo: 1 },
  dwg_takeoff_review: { estimateUsd: 0.06, upTo: 0.2, effort: "low", light: true },
};

export type AiRouter = (pass: AiPass, model?: string) => AiRoute;

export const createAiRouter = (strongModel: string, env: Record<string, string | undefined> = {}): AiRouter => {
  const lightModel = env.AI_LIGHT_MODEL?.trim();
  const read = (kind: "MODEL" | "EFFORT", pass: AiPass) => env[`AI_${kind}_${pass.toUpperCase()}`]?.trim() || undefined;
  return (pass, model) => {
    const effort = read("EFFORT", pass);
    if (effort && !AI_EFFORTS.includes(effort as AiEffort)) console.warn(`[AI] AI_EFFORT_${pass.toUpperCase()}=${effort} is not one of ${AI_EFFORTS.join(", ")}; ignored`);
    const { light, ...usual } = PASSES[pass];
    // a model named for the pass, or by the caller, answers alone
    const named = model || read("MODEL", pass);
    return {
      pass,
      ...usual,
      ...(!named && light && lightModel && lightModel !== strongModel ? { model: lightModel, strongModel } : { model: named || strongModel }),
      effort: AI_EFFORTS.includes(effort as AiEffort) ? (effort as AiEffort) : PASSES[pass].effort,
    };
  };
};
