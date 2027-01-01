/**
 * What an admin changed in the steel rules: the title, note and confirmed mark of a rule, and the
 * defaults. Kept in one document in MongoDB with who and when, laid over the rulebook for every
 * takeoff. Without an edit the rulebook counts. Formulas are code and cannot be changed here.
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
export type RuleEdits = Partial<Record<RuleField, Edit>>;
export interface RulebookEdits {
  rules: Partial<Record<RuleId, RuleEdits>>;
  settings: Partial<Record<SettingKey, Edit>>;
}

/** The change cannot be saved; the message says why. */
export class RuleEditError extends Error {}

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

const same = (a: unknown, b: unknown) => (a && typeof a === "object" ? Object.entries(a).every(([k, v]) => (b as Record<string, unknown>)[k] === v) : a === b);

/** What a save changes, as paths in the document: a new value, or back to the rulebook. */
export interface EditChange {
  set: Record<string, unknown>;
  unset: string[];
}

/**
 * Checks the whole request before anything is stored. `null`, or the rulebook's own value, takes the
 * edit away. A default can only be changed from a rule that uses it. A confirmation (or taking one
 * back) is always kept, so that it is known who decided it and when.
 */
export const readRuleEdit = (ruleId: string, body: unknown): EditChange => {
  const rule = RULES.find((r) => r.id === ruleId) ?? fail("There is no such rule");
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Nothing to save");
  const { settings = {}, ...fields } = body as Record<string, unknown>;
  const out: EditChange = { set: {}, unset: [] };
  const put = (path: string, value: unknown, standard: unknown) => (value === null || same(value, standard) ? void out.unset.push(path) : void (out.set[path] = value));
  for (const [k, v] of Object.entries(fields)) {
    const field = RULE_FIELDS.find((f) => f === k) ?? fail(`"${k.slice(0, 40)}" cannot be changed`);
    put(`rules.${rule.id}.${field}`, v === null ? null : fieldValue(field, v), field === "confirmed" ? undefined : rule[field]);
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return fail("The defaults are not readable");
  for (const [k, v] of Object.entries(settings)) {
    const key = rule.uses.find((u) => u === k) ?? fail(`"${k.slice(0, 40)}" is not a default of this rule`);
    put(`settings.${key}`, v === null ? null : settingValue(specOf(key), v), STANDARD_RULEBOOK.settings[key]);
  }
  if (!Object.keys(out.set).length && !out.unset.length) return fail("Nothing to save");
  return out;
};

/** Edits that no longer fit the rulebook (an old id, a value outside new limits) are left out, and said so in the log. */
export const usableEdits = (stored: unknown): RulebookEdits => {
  const raw = (stored ?? {}) as Partial<RulebookEdits>;
  const out: RulebookEdits = { rules: {}, settings: {} };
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
      if (edit) keep(`${f} of ${r.id}`, () => void ((out.rules[r.id] ??= {})[f] = { ...edit, value: fieldValue(f, edit.value) }));
    }
  for (const spec of SETTING_SPECS) {
    const edit = raw.settings?.[spec.key];
    if (edit) keep(spec.key, () => void (out.settings[spec.key] = { ...edit, value: settingValue(spec, edit.value) }));
  }
  return out;
};

/** The rulebook with the edits laid over it: what the calculator, the BOQ and the workbook use. */
export const withEdits = (edits: RulebookEdits): Rulebook => {
  const rules = RULES.map((r): SteelRule => ({ ...r, ...Object.fromEntries(Object.entries(edits.rules[r.id] ?? {}).map(([k, e]) => [k, e!.value])) }));
  const settings = { ...STANDARD_RULEBOOK.settings, ...Object.fromEntries(Object.entries(edits.settings).map(([k, e]) => [k, e!.value])) } as SteelSettings;
  const edited = [
    ...SETTING_SPECS.filter((s) => edits.settings[s.key]).map((s) => `${s.label}: ${settingText(s.key, settings)} (rulebook: ${settingText(s.key, STANDARD_RULEBOOK.settings)})`),
    ...rules.filter((r) => r.confirmed !== ruleOf(r.id).confirmed).map((r) => `${r.title}: ${r.confirmed ? "confirmed" : "marked as unconfirmed"}`),
  ];
  const confirmedAt = Object.fromEntries(
    Object.entries(edits.rules).filter(([, e]) => e?.confirmed?.value === true).map(([id, e]) => [id, new Date(e!.confirmed!.updatedAt).toISOString()]),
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
    async write({ set, unset }) {
      await col().updateOne(
        { _id: DOC_ID },
        { ...(Object.keys(set).length ? { $set: set } : {}), ...(unset.length ? { $unset: Object.fromEntries(unset.map((p) => [p, ""])) } : {}) },
        { upsert: true },
      );
    },
  };
};

/** For tests and for a server without a database. */
export const memoryRulebookStore = (): RulebookStore => {
  const doc = new Map<string, unknown>();
  return {
    async read() {
      const out: Record<string, any> = {};
      for (const [path, value] of doc) {
        const keys = path.split(".");
        const last = keys.pop()!;
        keys.reduce((o, k) => (o[k] ??= {}), out)[last] = value;
      }
      return out;
    },
    async write({ set, unset }) {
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

export const saveRuleEdit = async (ruleId: string, body: unknown, editor: Editor): Promise<void> => {
  const { set, unset } = readRuleEdit(ruleId, body);
  const stamp = { updatedAt: new Date(), updatedBy: editor };
  await rulebookStore().write({ set: Object.fromEntries(Object.entries(set).map(([p, value]) => [p, { value, ...stamp }])), unset });
};
