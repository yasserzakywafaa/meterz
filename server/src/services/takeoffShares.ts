/**
 * A takeoff behind a link: its quantities as they were on the screen and, when an admin shares it, the
 * steel rules awaiting confirmation with what each weighs in it. Whoever has the link can read it and, when
 * allowed, answer and comment; the answers stay with the link and never change a rule or a number.
 *
 * Only the fields listed in `readSharedResult` are kept. Drawings, their pictures, positions and bar notes
 * are never among them; file names and one bar per rule only when the person who shares it chose so.
 *
 * A visitor of the demo makes one without an account: the numbers only, nothing to answer, and a key to stop it
 * that the server keeps as a hash.
 */

import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { DBCollectionsEnum, database } from "../models/mongoDb";
import { countDemo } from "./demoDays";
import type { BoqItem, BoqPrices } from "../models/types/boq";
import { priceBoq } from "./boq/marketRates";
import { basisText, type BoqPaper, missingSteel } from "./boq/boqDocument";
import type { SteelElement } from "./steelTakeoff/records";
import { RULES, type RuleId } from "./steelTakeoff/rulebook";
import { readEdits, rulebookVersion, usableEdits, withEdits, type RulebookEdits } from "./steelTakeoff/rulebookEdits";
import type { RulebookLanguage } from "./steelTakeoff/rulebookText";
import { rulebookView, type RuleView } from "./steelTakeoff/rulebookView";

/** How long a link may work, in days. */
export const SHARE_DAYS = [7, 30, 90] as const;
/** Links that work at the same time, per person. */
export const MAX_SHARES = 50;
export const MAX_ANSWERS = 500;
const DAY_MS = 24 * 60 * 60_000;

/** What a rule weighs in the takeoff: in the total, and assumed beside it. */
export interface RuleWeight {
  id: RuleId;
  counted: number;
  assumed: number;
  lines: number;
  /** one bar it was used for; only when chosen */
  example?: { note: string; working: string; kg: number };
}

export interface SharedResult {
  steelT: number;
  concreteM3: number;
  /** bars are open, assumed or missing: the steel total is never shown without saying so */
  partial: boolean;
  items: Pick<BoqItem, "item_no" | "description" | "quantity" | "unit" | "allowance" | "rate" | "amount" | "market">[];
  /** the market prices of the day the link was made, put in by the server */
  prices?: BoqPrices;
  by_dia: Record<string, number>;
  steel: {
    total_kg: number;
    unconfirmed_kg: number;
    assumed_kg: number;
    allowance_kg: number | null;
    open: { element: string; what: string; reason: string; count: number; kg: number | null }[];
  } | null;
  /** what the concrete total leaves out */
  concrete: { partial: boolean; missing: string[]; unread: number; low: boolean } | null;
  rules: RuleWeight[];
  files: string[];
}

export const VERDICTS = ["agree", "change", "comment"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface ShareAnswer {
  /** null: about the takeoff as a whole */
  rule: RuleId | null;
  verdict: Verdict;
  text: string;
  /** as the reader wrote it; not checked */
  name: string;
  at: Date;
}

export interface TakeoffShare {
  /** the secret part of the link */
  _id: string;
  userId: string;
  projectId?: string;
  label: string;
  createdAt: Date;
  expiresAt: Date;
  /** readers may answer and comment */
  open: boolean;
  result: SharedResult;
  /** the admins' changes to the rules at that moment, without names; null: the rules are not shown */
  rulebook: Pick<RulebookEdits, "rules" | "settings"> | null;
  rulesVersion: string;
  answers: ShareAnswer[];
  /** made on the demo, without an account: the hash of the key that stops it */
  demo?: {
    stop: string;
    /** the demo takeoff it came from (`aiRuns`), as the page said */
    run?: string;
  };
  /** demo links: how often the page was opened by somebody other than its maker or an admin; links before January 2027 do not say */
  views?: number;
  lastViewedAt?: Date;
}

export class ShareError extends Error {
  constructor(readonly code: "invalid" | "rulesChanged" | "tooMany" | "gone" | "closed" | "full", message: string) {
    super(message);
  }
}

// ---- what is kept of a request -------------------------------------------------------------------

const invalid = (what: string): never => {
  throw new ShareError("invalid", `${what} is not usable`);
};
const obj = (v: unknown, what: string): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : invalid(what));
const num = (v: unknown, what: string): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e9 ? v : invalid(what));
const str = (v: unknown, max: number, what: string): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : invalid(what));
const list = (v: unknown, max: number, what: string): unknown[] => (Array.isArray(v) && v.length <= max ? v : invalid(what));
const ELEMENT = /^[a-z_]{1,20}$/;
const word = (v: unknown, what: string): string => (typeof v === "string" && ELEMENT.test(v) ? v : invalid(what));
const group = (v: unknown, what: string): string => (typeof v === "string" && /^[A-Za-z ]{1,30}$/.test(v) ? v : invalid(what));
const ruleId = (v: unknown): RuleId => RULES.find((r) => r.id === v)?.id ?? invalid("The rule");

export const readSharedResult = (raw: unknown): SharedResult => {
  const r = obj(raw, "The takeoff");
  const steel = r.steel ? obj(r.steel, "The steel") : null;
  const concrete = r.concrete ? obj(r.concrete, "The concrete") : null;
  const open = steel
    ? list(steel.open, 200, "The open bars").map((v) => {
        const o = obj(v, "An open bar");
        return {
          element: word(o.element, "An element") as SteelElement, what: str(o.what, 40, "A bar"), count: num(o.count, "A count"),
          // names the sheet, which is the file name of the drawing
          reason: str(o.reason, 200, "A reason").replace(/^bars drawn in the sections of .*$/, "sections"),
          kg: o.kg === null ? null : num(o.kg, "A weight"),
        };
      })
    : [];
  const assumed_kg = steel ? num(steel.assumed_kg, "The assumed steel") : 0;
  return {
    steelT: num(r.steelT, "The steel total"),
    concreteM3: num(r.concreteM3, "The concrete total"),
    partial: r.partial === true || open.length > 0 || assumed_kg > 0,
    items: list(r.items, 2000, "The BOQ").map((v) => {
      const i = obj(v, "A BOQ line");
      return { item_no: str(i.item_no, 20, "A number"), description: str(i.description, 300, "A description"), quantity: num(i.quantity, "A quantity"), unit: str(i.unit, 20, "A unit"), ...(i.allowance === true ? { allowance: true as const } : {}) };
    }),
    by_dia: Object.fromEntries(Object.entries(obj(r.by_dia, "The bar sizes")).map(([d, kg]) => [/^\d{1,2}$/.test(d) ? d : invalid("A bar size"), num(kg, "A weight")])),
    steel: steel && {
      total_kg: num(steel.total_kg, "The steel total"), unconfirmed_kg: num(steel.unconfirmed_kg, "The steel total"), assumed_kg,
      allowance_kg: steel.allowance_kg === null ? null : num(steel.allowance_kg, "The allowance"), open,
    },
    concrete: concrete && {
      partial: concrete.partial === true, low: concrete.low === true, unread: num(concrete.unread, "The concrete"),
      missing: list(concrete.missing, 20, "The concrete").map((g) => group(g, "An element")),
    },
    rules: list(r.rules, RULES.length, "The rules").map((v) => {
      const w = obj(v, "A rule");
      const e = w.example ? obj(w.example, "A bar") : null;
      return {
        id: ruleId(w.id), counted: num(w.counted, "A weight"), assumed: num(w.assumed, "A weight"), lines: num(w.lines, "A count"),
        ...(e ? { example: { note: str(e.note, 200, "A bar note"), working: str(e.working, 200, "A calculation"), kg: num(e.kg, "A weight") } } : {}),
      };
    }),
    files: list(r.files, 60, "The files").map((f) => str(f, 200, "A file name")),
  };
};

export const readAnswer = (raw: unknown): Omit<ShareAnswer, "at"> => {
  const a = obj(raw, "The answer");
  const verdict = VERDICTS.find((v) => v === a.verdict) ?? invalid("The answer");
  const rule = a.rule === null || a.rule === undefined ? null : ruleId(a.rule);
  const text = str(a.text ?? "", 1000, "The comment");
  const name = str(a.name, 80, "The name");
  if (!name) return invalid("The name");
  // a rule can be agreed to without a word; anything else has to say something
  if (verdict === "agree" ? !rule : !text) return invalid("The comment");
  return { rule, verdict, text, name };
};

// ---- store ---------------------------------------------------------------------------------------

export interface ShareStore {
  create(share: TakeoffShare): Promise<void>;
  get(id: string): Promise<TakeoffShare | null>;
  /** the newest first */
  mine(userId: string): Promise<TakeoffShare[]>;
  remove(where: { _id: string; userId: string } | { _id: string; "demo.stop": string } | { userId: string } | { projectId: string }): Promise<number>;
  /** One more view; false when it is gone. */
  viewed(id: string): Promise<boolean>;
  /** false when it is full, closed or gone */
  answer(id: string, answer: ShareAnswer): Promise<boolean>;
}

const mongoShareStore = (): ShareStore => {
  const col = () => database.collection<TakeoffShare>(DBCollectionsEnum.takeoffShares);
  return {
    create: async (share) => void (await col().insertOne(share)),
    get: (id) => col().findOne({ _id: id }),
    mine: (userId) => col().find({ userId, expiresAt: { $gt: new Date() } }, { projection: { result: 0, rulebook: 0 } }).sort({ createdAt: -1 }).toArray() as Promise<TakeoffShare[]>,
    remove: async (where) => (await col().deleteMany(where)).deletedCount,
    viewed: async (id) => (await col().updateOne({ _id: id, expiresAt: { $gt: new Date() } }, { $inc: { views: 1 }, $set: { lastViewedAt: new Date() } })).modifiedCount === 1,
    // one write, so two readers at once lose nothing and the limit holds
    answer: async (id, answer) =>
      (await col().updateOne({ _id: id, open: true, expiresAt: { $gt: new Date() }, [`answers.${MAX_ANSWERS - 1}`]: { $exists: false } }, { $push: { answers: answer } })).modifiedCount === 1,
  };
};

export const memoryShareStore = (): ShareStore => {
  const all = new Map<string, TakeoffShare>();
  return {
    create: async (share) => void all.set(share._id, structuredClone(share)),
    get: async (id) => structuredClone(all.get(id) ?? null),
    mine: async (userId) => [...all.values()].filter((s) => s.userId === userId && s.expiresAt > new Date()).reverse(),
    remove: async (where) => {
      const gone = [...all.values()].filter((s) => Object.entries(where).every(([k, v]) => (k === "demo.stop" ? s.demo?.stop : s[k as "userId"]) === v));
      gone.forEach((s) => all.delete(s._id));
      return gone.length;
    },
    viewed: async (id) => {
      const s = all.get(id);
      if (!s || s.expiresAt <= new Date()) return false;
      Object.assign(s, { views: (s.views ?? 0) + 1, lastViewedAt: new Date() });
      return true;
    },
    answer: async (id, answer) => {
      const s = all.get(id);
      if (!s?.open || s.expiresAt <= new Date() || s.answers.length >= MAX_ANSWERS) return false;
      s.answers.push(answer);
      return true;
    },
  };
};

let store: ShareStore | undefined;
const withoutDatabase = memoryShareStore();
const shareStore = (): ShareStore => store ?? (database ? mongoShareStore() : withoutDatabase);
/** Tests swap the store. */
export const setShareStore = (s: ShareStore | undefined) => {
  store = s;
};

export const createShareIndexes = async (): Promise<void> => {
  const col = database.collection(DBCollectionsEnum.takeoffShares);
  await col.createIndex({ userId: 1, createdAt: -1 });
  await col.createIndex({ projectId: 1 }, { sparse: true });
  await col.createIndex({ "demo.run": 1 }, { sparse: true });
  // the database deletes a link with its answers once its time is over
  await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
};

// ---- the links -----------------------------------------------------------------------------------

export interface ShareRow {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  answers: number;
}
const rowOf = (s: TakeoffShare): ShareRow => ({ id: s._id, label: s.label, createdAt: s.createdAt.toISOString(), expiresAt: s.expiresAt.toISOString(), answers: s.answers.length });

/** Priced here, when the link is made: never with a rate the browser sent. The prices stay as they were, like the quantities. */
const atMarketPrices = async (result: SharedResult, country: unknown): Promise<SharedResult> => {
  const { items, prices } = await priceBoq(result.items.map((i) => ({ ...i, notes: "" })), String(country ?? ""));
  return prices ? { ...result, items: items.map(({ notes: _notes, ...i }) => i), prices } : result;
};

/** Without who changed what: a reader of the link is not told. */
const withoutNames = ({ rules, settings }: RulebookEdits): Pick<RulebookEdits, "rules" | "settings"> => {
  const nobody = { id: "", name: "" };
  const plain = (edits: object) => Object.fromEntries(Object.entries(edits).map(([k, e]) => [k, { ...e, updatedBy: nobody }]));
  return { rules: Object.fromEntries(Object.entries(rules).map(([id, e]) => [id, plain(e!)])), settings: plain(settings) };
};

/** `seesRules`: may this person read the steel rules? Nobody can pass on by link what they may not see themselves. */
export const createShare = async (body: unknown, userId: string, seesRules: boolean): Promise<ShareRow> => {
  const b = obj(body, "The request");
  const days = SHARE_DAYS.find((d) => d === b.days) ?? invalid("The time");
  const label = str(b.label, 120, "The name");
  const result = await atMarketPrices(readSharedResult(b.result), b.country);
  const edits = await readEdits();
  const version = rulebookVersion(withEdits(edits));
  const withRules = b.withRules === true && seesRules && !!result.steel;
  // the weights beside the rules must be those of the rules shown
  if (withRules && b.rulesVersion !== version) throw new ShareError("rulesChanged", "The steel rules changed since this takeoff was calculated");
  if ((await shareStore().mine(userId)).length >= MAX_SHARES) throw new ShareError("tooMany", `At most ${MAX_SHARES} links at a time`);
  const now = new Date();
  const share: TakeoffShare = {
    _id: randomBytes(24).toString("base64url"),
    userId,
    ...(typeof b.projectId === "string" && b.projectId ? { projectId: b.projectId.slice(0, 64) } : {}),
    label,
    createdAt: now,
    expiresAt: new Date(now.getTime() + days * DAY_MS),
    open: b.open !== false,
    result: withRules ? result : { ...result, rules: [] },
    rulebook: withRules ? withoutNames(edits) : null,
    rulesVersion: version,
    answers: [],
  };
  await shareStore().create(share);
  return rowOf(share);
};

const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
/** No account has this id. */
export const DEMO_OWNER = "demo";
const RUN_ID = /^[0-9a-f-]{36}$/;

/** A link of a demo visitor. `stopKey` is said once, here: whoever has it can stop the link. */
export const createDemoShare = async (body: unknown): Promise<ShareRow & { stopKey: string }> => {
  const b = obj(body, "The request");
  const days = SHARE_DAYS.find((d) => d === b.days) ?? invalid("The time");
  const label = str(b.label ?? "", 120, "The name");
  const result = { ...(await atMarketPrices(readSharedResult(b.result), b.country)), rules: [] };
  if (!result.items.length) return invalid("The BOQ");
  const now = new Date();
  const stopKey = randomBytes(24).toString("base64url");
  const share: TakeoffShare = {
    _id: randomBytes(24).toString("base64url"), userId: DEMO_OWNER, label, createdAt: now, expiresAt: new Date(now.getTime() + days * DAY_MS),
    open: false, result, rulebook: null, rulesVersion: "", answers: [], views: 0,
    demo: { stop: keyHash(stopKey), ...(typeof b.run === "string" && RUN_ID.test(b.run) ? { run: b.run } : {}) },
  };
  await shareStore().create(share);
  countDemo("links");
  return { ...rowOf(share), stopKey };
};

export const stopDemoShare = async (id: string, key: unknown): Promise<boolean> => {
  if (typeof key !== "string" || !/^[\w-]{32}$/.test(key) || !/^[\w-]{32}$/.test(id)) return false;
  const stop = (await shareStore().get(id))?.demo?.stop;
  const given = keyHash(key);
  if (!stop || !timingSafeEqual(Buffer.from(stop), Buffer.from(given))) return false;
  return (await shareStore().remove({ _id: id, "demo.stop": given })) > 0;
};

export const sharesOf = async (userId: string): Promise<ShareRow[]> => (await shareStore().mine(userId)).map(rowOf);

export const stopShare = async (id: string, userId: string): Promise<boolean> => (await shareStore().remove({ _id: id, userId })) > 0;
export const removeSharesOf = (where: { userId: string } | { projectId: string }): Promise<number> => shareStore().remove(where);

export interface ShareView {
  label: string;
  createdAt: string;
  expiresAt: string;
  open: boolean;
  result: Omit<SharedResult, "rules">;
  /** the rules awaiting confirmation when it was shared, the heaviest first; null when they are not shown */
  rules: (RuleView & { weight: RuleWeight | null })[] | null;
  /** made on the demo */
  demo: boolean;
  /** the rules were changed since: the page shows those the numbers were calculated with */
  rulesChanged: boolean;
  answers: (Omit<ShareAnswer, "at"> & { at: string })[];
}

const live = async (id: string): Promise<TakeoffShare> => {
  const share = /^[\w-]{32}$/.test(id) ? await shareStore().get(id) : null;
  if (!share || share.expiresAt <= new Date()) throw new ShareError("gone", "This link does not work any more");
  return share;
};

/** What the Excel and PDF files of a link are made from: what its page shows. */
export const shareFile = async (id: string): Promise<BoqPaper> => {
  const { label, createdAt, result } = await live(id);
  const { steel, concrete } = result;
  return {
    project: label || undefined,
    files: result.files,
    date: createdAt,
    items: result.items.map((i) => ({ ...i, notes: "" })),
    prices: result.prices,
    currency: result.prices?.currency,
    basis: steel ? basisText(steel) : undefined,
    missing: [
      ...missingSteel((steel?.open ?? []).map((o) => ({ ...o, reason: o.reason === "sections" ? "bars drawn only in the sections are not taken off" : o.reason }))),
      ...(concrete?.missing ?? []).map((element) => ({ of: "concrete" as const, element, what: "Missing or incomplete in the figure" })),
    ],
  };
};

const answersOf = (s: TakeoffShare): ShareView["answers"] => s.answers.map((a) => ({ ...a, at: a.at.toISOString() }));

export const readShare = async (id: string, lang: RulebookLanguage): Promise<ShareView> => {
  const s = await live(id);
  const { rules: weights, ...result } = s.result;
  const heavy = (w: RuleWeight | null) => (w ? w.counted + w.assumed : -1);
  return {
    label: s.label, createdAt: s.createdAt.toISOString(), expiresAt: s.expiresAt.toISOString(), open: s.open, demo: !!s.demo, result,
    rules: s.rulebook && rulebookView(usableEdits(s.rulebook), lang).topics
      .flatMap((t) => t.rules)
      .filter((r) => !r.confirmed)
      .map((r) => ({ ...r, weight: weights.find((w) => w.id === r.id) ?? null }))
      .sort((a, b) => heavy(b.weight) - heavy(a.weight)),
    rulesChanged: !!s.rulebook && s.rulesVersion !== rulebookVersion(withEdits(await readEdits())),
    answers: answersOf(s),
  };
};

/** Its page was opened. Counted for the links of the demo only. */
export const viewShare = async (id: string): Promise<void> => {
  if ((await live(id)).demo && (await shareStore().viewed(id))) countDemo("views");
};

export const answerShare = async (id: string, body: unknown): Promise<ShareView["answers"]> => {
  const s = await live(id);
  if (!s.open) throw new ShareError("closed", "This link is for reading only");
  const answer = readAnswer(body);
  if (answer.rule && !s.rulebook) return invalid("The rule");
  if (!(await shareStore().answer(id, { ...answer, at: new Date() }))) throw new ShareError("full", "This link takes no more answers");
  return answersOf(await live(id));
};
