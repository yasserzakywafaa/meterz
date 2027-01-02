/**
 * The AI calls of one takeoff: what each cost, and when to stop. A run has a limit in USD. A call
 * that would go over it is not made: whoever asked gets an AiLimitError and carries on without that
 * answer. What the code reads and calculates costs nothing and is never stopped.
 *
 * The run is found through the async context, so the passes need not hand it to each other. Calls
 * outside a run (descriptions, prices) are recorded one by one.
 */

import { AsyncLocalStorage } from "async_hooks";
import crypto from "crypto";
import type { AiPass, AiRoute } from "./router";

export interface AiCallRecord {
  /** the pass of a takeoff, or "other" */
  pass: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** of tokensOut: thinking */
  tokensThinking: number;
  /** as billed, else from the price list (`listed`); 0 when it came from the store */
  usd: number;
  /** nothing was billed with the answer: tokens × list price */
  listed?: true;
  ms: number;
  /** answered from the store of earlier answers */
  stored: boolean;
  ok: boolean;
}

export interface AiRunRecord {
  _id: string;
  /** demo: a visitor. app: a signed-in user. test: a benchmark. */
  surface: "demo" | "app" | "test";
  kind: "pdf" | "cad" | "single";
  userId?: string;
  jobId?: string;
  files: number;
  sheets: number;
  limitUsd: number | null;
  usd: number;
  ms: number;
  /** calls not made because the limit was reached, by pass */
  refused: Partial<Record<AiPass, number>>;
  calls: AiCallRecord[];
  /** answers of the lighter model that did not pass their check, so the usual model was asked */
  escalated: { pass: AiPass; why: string }[];
  /** the takeoff itself: records before January 2027 do not say */
  failed?: boolean;
  /** kinds of files, e.g. pdf, dwg; never their names */
  types?: string[];
  found?: RunFound;
  createdAt: Date;
}

/** What a takeoff came to, in short. */
export interface RunFound {
  steelT: number;
  /** some steel is open, assumed or missing */
  partial: boolean;
  concreteM3: number;
}

export class AiLimitError extends Error {
  constructor() {
    super("the AI reading limit of this takeoff was reached");
  }
}

export interface AiRunOptions {
  surface: AiRunRecord["surface"];
  kind: "pdf" | "cad";
  files: number;
  userId?: string;
  jobId?: string;
  /** for the whole run */
  limitUsd?: number;
  /** for each sheet of the run */
  limitUsdPerSheet?: number;
  /** A plan that is begun is finished: reading the last one may go over the limit, by at most its own price. */
  lastPlanMayGoOver?: boolean;
  /** most sheets (views of a DWG) the AI reads in one run */
  maxSheets?: number;
  types?: string[];
  /** Keep the record of a run without any AI call too. */
  always?: boolean;
}

const round = (usd: number) => Math.round(usd * 1e5) / 1e5;

export class AiRun {
  readonly id = crypto.randomUUID();
  readonly calls: AiCallRecord[] = [];
  readonly refused: Partial<Record<AiPass, number>> = {};
  readonly escalated: AiRunRecord["escalated"] = [];
  private readonly started = Date.now();
  private readonly createdAt = new Date();
  /** estimates of the calls being made now */
  private open = 0;
  /** set aside for a pass that has to come last */
  private held = new Map<AiPass, number>();
  private sheetCount = 0;
  failed = false;
  found?: RunFound;

  constructor(readonly options: AiRunOptions) {}

  get sheets(): number {
    return this.sheetCount;
  }
  get maxSheets(): number {
    return this.options.maxSheets ?? Infinity;
  }
  /** The run has at least this many sheets; the limit per sheet counts no more than `maxSheets`. */
  atLeastSheets(n: number) {
    this.sheetCount = Math.max(this.sheetCount, Math.min(n, this.maxSheets));
  }
  get usd(): number {
    return this.calls.reduce((a, c) => a + c.usd, 0);
  }
  get limitUsd(): number {
    const { limitUsd = Infinity, limitUsdPerSheet } = this.options;
    return Math.min(limitUsd, limitUsdPerSheet === undefined ? Infinity : limitUsdPerSheet * Math.max(1, this.sheetCount));
  }

  /** What a call of this pass costs: as this model billed it in this run so far, else the usual price. */
  private priceOf({ pass, model, estimateUsd }: AiRoute): number {
    const billed = this.calls.filter((c) => c.pass === pass && c.model === model && c.usd > 0);
    return billed.length ? billed.reduce((a, c) => a + c.usd, 0) / billed.length : estimateUsd;
  }

  /** Keep the price of one call of a later pass free. */
  hold(route: AiRoute) {
    this.held.set(route.pass, this.priceOf(route));
  }

  /** Ask before a call; the answer is called when the call has ended. Throws AiLimitError when there is no money for it. */
  begin(route: AiRoute): () => void {
    this.held.delete(route.pass);
    const price = this.priceOf(route);
    const kept = [...this.held.values()].reduce((a, b) => a + b, 0);
    const mayGoOver = this.options.lastPlanMayGoOver && route.pass === "view_labels";
    if (this.usd + this.open + kept + (mayGoOver ? 0 : price) > this.limitUsd * route.upTo + (mayGoOver ? -1e-9 : 1e-9)) {
      this.refused[route.pass] = (this.refused[route.pass] ?? 0) + 1;
      throw new AiLimitError();
    }
    this.open += price;
    let ended = false;
    return () => {
      if (!ended) this.open = Math.max(0, this.open - price);
      ended = true;
    };
  }

  record(): AiRunRecord {
    const { surface, kind, userId, jobId, files, types } = this.options;
    const limit = this.limitUsd;
    return {
      _id: this.id, surface, kind, ...(userId ? { userId } : {}), ...(jobId ? { jobId } : {}), files, sheets: this.sheetCount,
      limitUsd: Number.isFinite(limit) ? round(limit) : null, usd: round(this.usd), ms: Date.now() - this.started,
      refused: this.refused, calls: this.calls, escalated: this.escalated,
      failed: this.failed, ...(types ? { types } : {}), ...(this.found ? { found: this.found } : {}), createdAt: this.createdAt,
    };
  }
}

const context = new AsyncLocalStorage<AiRun>();
export const currentAiRun = (): AiRun | undefined => context.getStore();

/** Answers of the AI a result was made with, and how many of them were stored from an earlier reading. */
export interface AiAnswers {
  total: number;
  stored: number;
}
/** For the result of the takeoff running now; nothing when it did without AI. */
export const aiAnswers = (): { aiAnswers?: AiAnswers } => {
  const answered = currentAiRun()?.calls.filter((c) => c.ok) ?? [];
  return answered.length ? { aiAnswers: { total: answered.length, stored: answered.filter((c) => c.stored).length } } : {};
};

/** Where finished records go; the server sets the database at start. */
let save: (record: AiRunRecord) => Promise<void> = async () => undefined;
export const saveAiRunsWith = (fn: typeof save) => {
  save = fn;
};
const keep = (record: AiRunRecord) => void save(record).catch((e) => console.warn("[AI] the cost record was not kept:", e instanceof Error ? e.message : e));

/** What the demo takeoffs of the last 24 hours cost; the server asks the database. */
let demoUsd: () => Promise<number> = async () => 0;
export const readDemoCostWith = (fn: typeof demoUsd) => {
  demoUsd = fn;
};
/** What is left for one more demo takeoff today. Nothing left: it carries on with what the software reads. */
export const demoMoneyLeft = async (perTakeoff: number, perDay: number): Promise<number> => {
  const spent = await demoUsd().catch((e) => {
    console.warn("[AI] the demo cost of today could not be read:", e instanceof Error ? e.message : e);
    return 0;
  });
  return Math.max(0, Math.min(perTakeoff, perDay - spent));
};

/** Run a takeoff with its own cost record and limit. The record is kept whether it works or not. */
export const withAiRun = async <T>(options: AiRunOptions, work: () => Promise<T>): Promise<T> => {
  const run = new AiRun(options);
  try {
    return await context.run(run, work);
  } catch (error) {
    run.failed = true;
    throw error;
  } finally {
    const r = run.record();
    if (r.calls.length || Object.keys(r.refused).length) {
      const stored = r.calls.filter((c) => c.stored).length;
      const refused = Object.values(r.refused).reduce((a, n) => a + n, 0);
      console.log(`[AI] ${r.surface} ${r.kind}: $${r.usd.toFixed(3)} of ${r.limitUsd === null ? "no limit" : `$${r.limitUsd.toFixed(2)}`}, ${r.calls.length} call(s)${stored ? `, ${stored} from the store` : ""}${r.escalated.length ? `, ${r.escalated.length} asked again with the stronger model` : ""}${refused ? `, ${refused} not made (limit)` : ""}, ${r.sheets} sheet(s), ${Math.round(r.ms / 1000)} s`);
    }
    if (options.always || r.calls.length || Object.keys(r.refused).length) keep(r);
  }
};

/** Note one call: in the run it belongs to, else on its own. */
export const recordAiCall = (call: AiCallRecord) => {
  const run = currentAiRun();
  if (run) {
    run.calls.push(call);
    return;
  }
  if (call.ok) keep({ _id: crypto.randomUUID(), surface: "app", kind: "single", files: 0, sheets: 0, limitUsd: null, usd: round(call.usd), ms: call.ms, refused: {}, calls: [call], escalated: [], createdAt: new Date() });
};
