/** The rulebook for the steel rules page, in the reader's language: generated, like the skill's chapter, so there is no second copy to keep in step. */

import { NOTATION, NOT_INCLUDED, OPEN_QUESTIONS, PRINCIPLES, RULES, TOPICS, ruleOf, specOf, STANDARD_RULEBOOK, type NumberField, type RuleId, type SettingKey, type SteelRule, type TopicId } from "./rulebook";
import { withEdits, type Edit, type Editor, type RulebookEdits } from "./rulebookEdits";
import { workedExample, type WorkedExample } from "./rulebookExamples";
import { rulebookText, type RulebookLanguage } from "./rulebookText";

const HISTORY_SHOWN = 10;

/** Who changed it is only told to admins. */
export interface EditView {
  at: string;
  by?: string;
}

/** What happened to a rule's confirmation, or to one of its defaults. */
export type RuleEventView = EditView & ({ kind: "confirmed" | "undone" } | { kind: "default"; key: SettingKey; from: unknown; to: unknown });

export interface SettingView {
  key: SettingKey;
  label: string;
  question: string;
  kind: "choice" | "number" | "group";
  options?: { value: string; label: string }[];
  fields?: NumberField[];
  value: unknown;
  /** the rulebook's own value */
  standard: unknown;
  /** the other rules that use it */
  alsoUsedBy: string[];
  edited: EditView | null;
}

export interface RuleView {
  id: RuleId;
  title: string;
  formula: string;
  note: string;
  source: string;
  confirmed: boolean;
  /** until it is confirmed, its steel stands beside the total as assumed */
  fillsGap: boolean;
  standard: { title: string; note: string; confirmed: boolean };
  edited: Partial<Record<"title" | "note" | "confirmed", EditView>>;
  /** the changed defaults that took its confirmation back; empty for every other reason */
  reset: RuleEventView[];
  /** the newest first */
  history: RuleEventView[];
  inputs: { key: string; name: string; unit: string; from: string }[];
  settings: SettingView[];
  example: WorkedExample | null;
}

export interface TopicView {
  id: TopicId;
  stage: "read" | "element" | "result";
  title: string;
  summary: string;
  rules: RuleView[];
  points: { title: string; text: string }[];
  /** bar notes and what they mean */
  notation: { note: string; meaning: string }[];
  questions: { question: string; usedNow: string }[];
  notIncluded: string[];
}

export interface RulebookView {
  canEdit: boolean;
  topics: TopicView[];
}

export const rulebookView = (edits: RulebookEdits, lang: RulebookLanguage = "en", canEdit = false): RulebookView => {
  const t = (text: string) => rulebookText(text, lang);
  const book = withEdits(edits);
  const stamp = (at: Date, by: Editor): EditView => ({ at: new Date(at).toISOString(), ...(canEdit ? { by: by.name } : {}) });
  const seen = (e?: Edit): EditView | null => (e ? stamp(e.updatedAt, e.updatedBy) : null);
  const historyOf = (r: SteelRule): RuleEventView[] =>
    edits.log
      .filter((e) => (e.kind === "default" ? r.uses.includes(e.key) : e.rule === r.id))
      .map((e): RuleEventView => ({ ...stamp(e.at, e.by), ...(e.kind === "default" ? { kind: e.kind, key: e.key, from: e.from, to: e.to } : { kind: e.kind }) }))
      .reverse();
  /** An admin's own words are shown as they wrote them. */
  const own = (id: RuleId, field: "title" | "note", text: string) => (edits.rules[id]?.[field] ? text : t(text));
  const field = (f: NumberField): NumberField => ({ ...f, label: t(f.label), oneOf: f.oneOf });

  const settingView = (key: SettingKey, rule: SteelRule): SettingView => {
    const s = specOf(key);
    return {
      key, kind: s.kind, label: t(s.label), question: t(s.question ?? ""),
      ...(s.kind === "choice" ? { options: s.options.map((o) => ({ value: o.value, label: t(o.label) })) } : { fields: (s.kind === "number" ? [s.field] : s.fields).map(field) }),
      value: book.settings[key],
      standard: STANDARD_RULEBOOK.settings[key],
      alsoUsedBy: book.rules.filter((r) => r.id !== rule.id && r.uses.includes(key)).map((r) => own(r.id, "title", r.title)),
      edited: seen(edits.settings[key]),
    };
  };

  const ruleView = (r: SteelRule): RuleView => {
    const standard = ruleOf(r.id);
    const mine = edits.rules[r.id] ?? {};
    // in signs only, so that it reads the same in every language
    const example = workedExample(r.id, book.settings);
    const history = historyOf(r);
    const decided = history.findIndex((e) => e.kind !== "default");
    return {
      id: r.id,
      title: own(r.id, "title", r.title),
      formula: t(r.formula),
      note: own(r.id, "note", r.note),
      source: t(r.source),
      confirmed: r.confirmed,
      fillsGap: !!r.fillsGap,
      standard: { title: t(standard.title), note: t(standard.note), confirmed: standard.confirmed },
      edited: Object.fromEntries(Object.entries(mine).map(([k, e]) => [k, seen(e)])),
      reset: !r.confirmed && mine.confirmed?.reset ? history.slice(0, decided < 0 ? undefined : decided) : [],
      history: history.slice(0, HISTORY_SHOWN),
      inputs: r.inputs.map((i) => ({ ...i, name: t(i.name), from: t(i.from) })),
      settings: r.uses.map((k) => settingView(k, r)),
      example: example && { ...example, working: example.working.replace(/ (bars\/|per )m\b/, "/m") },
    };
  };

  return {
    canEdit,
    topics: TOPICS.map((x) => ({
      id: x.id,
      stage: x.stage,
      title: t(x.title),
      summary: t(x.summary),
      rules: book.rules.filter((r) => r.topic === x.id).map(ruleView),
      points: PRINCIPLES.filter((p) => p.topic === x.id).map((p) => ({ title: t(p.title), text: t(p.text) })),
      notation: x.id === "notation" ? NOTATION.map(([note, meaning]) => ({ note, meaning: t(meaning) })) : [],
      questions: x.id === "open" ? OPEN_QUESTIONS.map((q) => ({ question: t(q.question), usedNow: t(q.usedNow) })) : [],
      notIncluded: x.id === "open" ? NOT_INCLUDED.map(t) : [],
    })),
  };
};

/** Every text of the page, to check that each has a translation. */
export const rulebookTexts = (): string[] => [
  ...new Set(
    [
      ...TOPICS.flatMap((x) => [x.title, x.summary]),
      ...RULES.flatMap((r) => [r.title, r.formula, r.note, r.source, ...r.inputs.flatMap((i) => [i.name, i.from]), ...r.uses.flatMap((k) => {
        const s = specOf(k);
        return [s.label, s.question ?? "", ...(s.kind === "choice" ? s.options.map((o) => o.label) : (s.kind === "number" ? [s.field] : s.fields).map((f) => f.label))];
      })]),
      ...PRINCIPLES.flatMap((p) => [p.title, p.text]),
      ...NOTATION.map(([, meaning]) => meaning),
      ...OPEN_QUESTIONS.flatMap((q) => [q.question, q.usedNow]),
      ...NOT_INCLUDED,
    ].filter(Boolean),
  ),
];
