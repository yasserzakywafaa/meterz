/**
 * What an admin changed in the steel rules: the title, note and confirmed mark of a rule, and the
 * defaults. Kept in one document in MongoDB with who and when, laid over the rulebook for every
 * takeoff. Without an edit the rulebook counts. Formulas are code and cannot be changed here.
 *
 * A confirmation covers a rule with its defaults as they were at that moment. Changing one of them puts
 * every rule that uses it back to "awaiting confirmation" until it is confirmed again, also when the old
 * value comes back. A title or note never does.
 */

import { createHash } from "crypto";
import { DBCollectionsEnum, database } from "../../models/mongoDb";
import {
  RULES, SETTING_SPECS, STANDARD_RULEBOOK, ruleOf, specOf,
  type NumberField, type RuleId, type Rulebook, type SettingKey, type SettingSpec, type SteelRule, type SteelSettings,
} from "./rulebook";
import { settingText } from "./rulesDoc";

export interface Editor {
  id: string;
  name: string;
}
export interface Edit<T = unknown> {
  value: T;
  updatedAt: Date;
  updatedBy: Editor;
}
export const RULE_FIELDS = ["title", "note", "confirmed"] as const;
export type RuleField = (typeof RULE_FIELDS)[number];
export interface ConfirmedEdit extends Edit<boolean> {
  /** the defaults of the rule it was confirmed with */
  covers?: Partial<SteelSettings>;
  /** not taken back by a person, but by a changed default */
  reset?: boolean;
}
export type RuleEdits = { title?: Edit; note?: Edit; confirmed?: ConfirmedEdit };

/** What happened to a rule's confirmation or to a default, in the order it happened. Only added to. */
export type RuleEvent = { at: Date; by: Editor } & (
  | { kind: "confirmed" | "undone"; rule: RuleId }
  | { kind: "default"; key: SettingKey; from: unknown; to: unknown }
);
export interface RulebookEdits {
  rules: Partial<Record<RuleId, RuleEdits>>;
  settings: Partial<Record<SettingKey, Edit>>;
  log: RuleEvent[];
}

/** The change cannot be saved; the message says why. */
export class RuleEditError extends Error {}
/** Someone changed the rule's defaults after the page was opened, so the confirmation would cover other values. */
export class RuleChangedError extends Error {}

const LIMITS = { title: 80, note: 600 };

const fail = (message: string): never => {
  throw new RuleEditError(message);
};

const numberFor = (f: NumberField, v: unknown, name: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) return fail(`${name}: a number is needed`);
  if (v < f.min || v > f.max) return fail(`${name}: must be between ${f.min} and ${f.max}${f.unit ? ` ${f.unit}` : ""}`);
  if (f.whole && !Number.isInteger(v)) return fail(`${name}: must be a whole number`);
  if (f.oneOf && !f.oneOf.includes(v)) return fail(`${name}: must be one of ${f.oneOf.join(", ")}`);
  return v;
};

/** The value as it may be stored, or a RuleEditError. */
export const settingValue = (spec: SettingSpec, v: unknown): SteelSettings[SettingKey] => {
  if (spec.kind === "choice") return spec.options.some((o) => o.value === v) ? (v as SteelSettings[SettingKey]) : fail(`${spec.label}: unknown choice`);
  if (spec.kind === "number") return numberFor(spec.field, v, spec.label);
  if (!v || typeof v !== "object" || Array.isArray(v)) return fail(`${spec.label}: every figure is needed`);
  const extra = Object.keys(v).find((k) => !spec.fields.some((f) => f.key === k));
  if (extra) return fail(`${spec.label}: unknown figure`);
  return Object.fromEntries(spec.fields.map((f) => [f.key, numberFor(f, (v as Record<string, unknown>)[f.key], `${spec.label}, ${f.label}`)])) as unknown as SteelSettings[SettingKey];
};

const fieldValue = (field: RuleField, v: unknown): string | boolean => {
  if (field === "confirmed") return typeof v === "boolean" ? v : fail("Confirmed must be yes or no");
  if (typeof v !== "string") return fail(`The ${field} must be text`);
  const text = v.trim();
  if (field === "title" && !text) return fail("The title cannot be empty");
  if (text.length > LIMITS[field]) return fail(`The ${field} can have at most ${LIMITS[field]} characters`);
  return text;
};

const same = (a: unknown, b: unknown): boolean =>
  a && b && typeof a === "object" && typeof b === "object" ? Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => same(v, (b as Record<string, unknown>)[k])) : a === b;

/** What a save changes, as paths in the document: a new value, or back to the rulebook; and what joins the log. */
export interface EditChange {
  set: Record<string, unknown>;
  unset: string[];
  log?: RuleEvent[];
}

const coveredBy = (rule: SteelRule, settings: Readonly<SteelSettings>): Partial<SteelSettings> => Object.fromEntries(rule.uses.map((k) => [k, settings[k]]));

/**
 * Checks the whole request before anything is stored. `null`, or the rulebook's own value, takes the
 * edit away. A default can only be changed from a rule that uses it. A confirmation (or taking one
 * back) is always kept, so that it is known who decided it and when, and never comes with a changed default.
 */
export const readRuleEdit = (ruleId: string, body: unknown): EditChange => {
  const rule = RULES.find((r) => r.id === ruleId) ?? fail("There is no such rule");
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Nothing to save");
  // `covers`: the defaults the reader saw, checked in saveRuleEdit
  const { settings = {}, covers: _covers, ...fields } = body as Record<string, unknown>;
  const out: EditChange = { set: {}, unset: [] };
  const put = (path: string, value: unknown, standard: unknown) => (value === null || same(value, standard) ? void out.unset.push(path) : void (out.set[path] = value));
  for (const [k, v] of Object.entries(fields)) {
    const field = RULE_FIELDS.find((f) => f === k) ?? fail(`"${k.slice(0, 40)}" cannot be changed`);
    put(`rules.${rule.id}.${field}`, v === null && field !== "confirmed" ? null : fieldValue(field, v), field === "confirmed" ? undefined : rule[field]);
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return fail("The defaults are not readable");
  for (const [k, v] of Object.entries(settings)) {
    const key = rule.uses.find((u) => u === k) ?? fail(`"${k.slice(0, 40)}" is not a default of this rule`);
    put(`settings.${key}`, v === null ? null : settingValue(specOf(key), v), STANDARD_RULEBOOK.settings[key]);
  }
  if (!Object.keys(out.set).length && !out.unset.length) return fail("Nothing to save");
  if (fields.confirmed === true && Object.keys(settings).length) return fail("Save the changed defaults first, then confirm the rule");
  return out;
};

/** Edits that no longer fit the rulebook (an old id, a value outside new limits) are left out, and said so in the log. */
export const usableEdits = (stored: unknown): RulebookEdits => {
  const raw = (stored ?? {}) as Partial<RulebookEdits>;
  const out: RulebookEdits = { rules: {}, settings: {}, log: (raw.log ?? []).filter((e) => (e.kind === "default" ? SETTING_SPECS.some((s) => s.key === e.key) : RULES.some((r) => r.id === e.rule))) };
  const keep = (what: string, save: () => void) => {
    try {
      save();
    } catch (e) {
      console.warn(`Steel rules: the saved ${what} is not used: ${e instanceof Error ? e.message : e}`);
    }
  };
  for (const r of RULES)
    for (const f of RULE_FIELDS) {
      const edit = raw.rules?.[r.id]?.[f];
      if (edit) keep(`${f} of ${r.id}`, () => void Object.assign((out.rules[r.id] ??= {}), { [f]: { ...edit, value: fieldValue(f, edit.value) } }));
    }
  for (const spec of SETTING_SPECS) {
    const edit = raw.settings?.[spec.key];
    if (edit) keep(spec.key, () => void (out.settings[spec.key] = { ...edit, value: settingValue(spec, edit.value) }));
  }
  return out;
};

/** The rulebook with the edits laid over it: what the calculator, the BOQ and the workbook use. */
export const withEdits = (edits: RulebookEdits): Rulebook => {
  const settings = { ...STANDARD_RULEBOOK.settings, ...Object.fromEntries(Object.entries(edits.settings).map(([k, e]) => [k, e!.value])) } as SteelSettings;
  const rules = RULES.map((r): SteelRule => {
    const { title, note, confirmed } = edits.rules[r.id] ?? {};
    // never confirmed for other defaults than it was confirmed with, however they came to differ
    const covers = confirmed ? confirmed.covers : coveredBy(r, STANDARD_RULEBOOK.settings);
    return {
      ...r,
      ...(title ? { title: title.value as string } : {}),
      ...(note ? { note: note.value as string } : {}),
      confirmed: (confirmed?.value ?? r.confirmed) && (!covers || same(coveredBy(r, settings), covers)),
    };
  });
  const edited = [
    ...SETTING_SPECS.filter((s) => edits.settings[s.key]).map((s) => `${s.label}: ${settingText(s.key, settings)} (rulebook: ${settingText(s.key, STANDARD_RULEBOOK.settings)})`),
    ...rules.filter((r) => r.confirmed !== ruleOf(r.id).confirmed).map((r) => `${r.title}: ${r.confirmed ? "confirmed" : "awaiting confirmation"}`),
  ];
  const confirmedAt = Object.fromEntries(
    rules.flatMap((r) => (r.confirmed && edits.rules[r.id]?.confirmed ? [[r.id, new Date(edits.rules[r.id]!.confirmed!.updatedAt).toISOString()]] : [])),
  );
  return { rules, settings, edited, confirmedAt };
};

/** Changes whenever anything a result depends on or says about its rules does. */
export const rulebookVersion = (book: Rulebook): string =>
  createHash("sha1").update(JSON.stringify([book.settings, book.rules.map((r) => [r.id, r.title, r.formula, r.confirmed])])).digest("hex").slice(0, 12);

// ---- store -------------------------------------------------------------------------------------

export interface RulebookStore {
  read(): Promise<unknown>;
  /** One write, so a rule and its defaults are saved together or not at all. */
  write(change: EditChange): Promise<void>;
}

const DOC_ID = "current";

export const mongoRulebookStore = (): RulebookStore => {
  const col = () => database.collection<{ _id: string }>(DBCollectionsEnum.steelRulebook);
  return {
    read: () => col().findOne({ _id: DOC_ID }),
    async write({ set, unset, log }) {
      await col().updateOne(
        { _id: DOC_ID },
        { ...(Object.keys(set).length ? { $set: set } : {}), ...(unset.length ? { $unset: Object.fromEntries(unset.map((p) => [p, ""])) } : {}), ...(log?.length ? { $push: { log: { $each: log } } } : {}) } as object,
        { upsert: true },
      );
    },
  };
};

/** For tests and for a server without a database. */
export const memoryRulebookStore = (): RulebookStore => {
  const doc = new Map<string, unknown>();
  const events: RuleEvent[] = [];
  return {
    async read() {
      const out: Record<string, any> = { log: [...events] };
      for (const [path, value] of doc) {
        const keys = path.split(".");
        const last = keys.pop()!;
        keys.reduce((o, k) => (o[k] ??= {}), out)[last] = value;
      }
      return out;
    },
    async write({ set, unset, log }) {
      events.push(...(log ?? []));
      for (const p of unset) doc.delete(p);
      for (const [p, v] of Object.entries(set)) doc.set(p, v);
    },
  };
};

let store: RulebookStore | undefined;
const withoutDatabase = memoryRulebookStore();
// asked every time: the database may connect after the first call
const rulebookStore = (): RulebookStore => store ?? (database ? mongoRulebookStore() : withoutDatabase);
/** Tests swap the store. */
export const setRulebookStore = (s: RulebookStore | undefined) => {
  store = s;
};

export const readEdits = async (): Promise<RulebookEdits> => usableEdits(await rulebookStore().read());

/**
 * The steel rules in force. Read for every takeoff, so an edit counts from the next one. When the
 * edits cannot be read this throws: a takeoff must not quietly go back to other defaults.
 */
export const currentRulebook = async (): Promise<Rulebook> => withEdits(await readEdits());

/**
 * Saves a change and, with it in the same write, what follows from it: a changed default takes back the
 * confirmation of every rule that uses it, and both go into the log with who and when.
 */
export const saveRuleEdit = async (ruleId: string, body: unknown, editor: Editor): Promise<void> => {
  const { set, unset } = readRuleEdit(ruleId, body);
  const { title, note, confirmed, settings, covers } = body as { title?: unknown; note?: unknown; confirmed?: boolean; settings?: Partial<Record<SettingKey, unknown>>; covers?: Partial<SteelSettings> };
  const at = new Date();
  const stamp = { updatedAt: at, updatedBy: editor };
  const change: EditChange & { log: RuleEvent[] } = { set: {}, unset: unset.filter((p) => !p.startsWith("settings.")), log: [] };
  const book = withEdits(await readEdits());
  const rule = ruleOf(ruleId as RuleId, book.rules);

  for (const field of Object.entries({ title, note }).filter(([, v]) => v != null).map(([k]) => `rules.${ruleId}.${k}`)) if (field in set) change.set[field] = { value: set[field], ...stamp };
  for (const key of Object.keys(settings ?? {}) as SettingKey[]) {
    const path = `settings.${key}`;
    const to = path in set ? set[path] : STANDARD_RULEBOOK.settings[key];
    if (same(to, book.settings[key])) continue;
    if (path in set) change.set[path] = { value: to, ...stamp };
    else change.unset.push(path);
    change.log.push({ kind: "default", key, from: book.settings[key], to, at, by: editor });
    for (const r of book.rules) if (r.confirmed && r.uses.includes(key)) change.set[`rules.${r.id}.confirmed`] = { value: false, reset: true, ...stamp };
  }
  if (confirmed !== undefined) {
    const now = coveredBy(rule, book.settings);
    if (confirmed && covers && !same(now, covers)) throw new RuleChangedError("The defaults of this rule changed since the page was opened. Check them and confirm again.");
    change.set[`rules.${ruleId}.confirmed`] = { value: confirmed, ...(confirmed ? { covers: now } : {}), ...stamp };
    change.log.push({ kind: confirmed ? "confirmed" : "undone", rule: rule.id, at, by: editor });
  }
  if (Object.keys(change.set).length || change.unset.length) await rulebookStore().write(change);
};
