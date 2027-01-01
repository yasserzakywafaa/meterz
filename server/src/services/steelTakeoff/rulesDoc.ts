/** The rulebook as text: the chapter the Claude skill reads, and the lines the AI prompts quote. */

import { DEFAULT_SETTINGS, NOTATION, NOT_INCLUDED, OPEN_QUESTIONS, PRINCIPLES, RULES, SETTING_SPECS, type NumberField, type SettingKey, type SteelSettings } from "./rulebook";

/** A default in words: "2T10"-like groups become "Bars 2, Diameter 10 mm". */
export const settingText = (key: SettingKey, settings: Readonly<SteelSettings>): string => {
  const spec = SETTING_SPECS.find((s) => s.key === key)!;
  const value = settings[key];
  const one = (f: NumberField, v: number) => [f.label, v, f.unit].filter((x) => x !== "").join(" ");
  if (spec.kind === "choice") return spec.options.find((o) => o.value === value)?.label ?? String(value);
  if (spec.kind === "number") return one(spec.field, value as number);
  return spec.fields.map((f) => one(f, (value as Record<string, number>)[f.key])).join(", ");
};

export const renderRulesDoc = (): string => {
  return [
    "# Steel rules",
    "",
    "<!-- Generated from server/src/services/steelTakeoff/rulebook.ts by `yarn steel:rules`. Do not edit here. -->",
    "",
    "A note on the drawing always comes before a rule or default here.",
    "",
    "## Notation",
    "",
    "| On the drawing | Meaning |",
    "|---|---|",
    ...NOTATION.map(([a, b]) => `| \`${a}\` | ${b} |`),
    "",
    "Weight per metre = d² / 162.2 (d in mm), to three figures as in the engineer's tables: Ø8 0.395, Ø10 0.617, Ø12 0.888, Ø16 1.58, Ø18 2.00.",
    "",
    "## Rules",
    "",
    "| ID | Item | Formula | Notes | Confirmed by the engineer |",
    "|---|---|---|---|---|",
    ...RULES.map((r) => `| ${r.id} | ${r.title} | ${r.formula} | ${r.note} | ${r.confirmed ? "yes" : "**not yet**"} |`),
    "",
    "## Status of a line and of a total",
    "",
    ...PRINCIPLES.filter((x) => x.topic === "open").map((x) => `- **${x.title}**: ${x.text}`),
    "",
    "## What the AI may do",
    "",
    ...PRINCIPLES.filter((x) => x.topic === "ai_links").map((x) => `- **${x.title}**: ${x.text}`),
    "",
    "## Defaults",
    "",
    "Used when the drawing does not say. A default with a question waits for the engineer's answer.",
    "",
    "| Default | Used now | Rules | Question for the engineer |",
    "|---|---|---|---|",
    ...SETTING_SPECS.map((x) => `| ${x.label} | ${settingText(x.key, DEFAULT_SETTINGS)} | ${RULES.filter((r) => r.uses.includes(x.key)).map((r) => r.id).join(", ")} | ${x.question ?? ""} |`),
    "",
    "Other questions for the engineer:",
    "",
    ...OPEN_QUESTIONS.map((q) => `- ${q.question} Now: ${q.usedNow}.`),
    "",
    `Never included until there is a rule: ${NOT_INCLUDED.join(", ")}.`,
    "",
  ].join("\n");
};

/** Short form for prompts. */
export const promptRules = (): string =>
  [
    "Bar notes:",
    ...NOTATION.map(([a, b]) => `- ${a}: ${b}`),
    "You never return a weight, an area or a total. Code calculates them.",
  ].join("\n");
