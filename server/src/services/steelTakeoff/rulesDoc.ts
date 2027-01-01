/** The rulebook as text: the chapter the Claude skill reads, and the lines the AI prompts quote. */

import { DEFAULT_SETTINGS, NOTATION, NOT_INCLUDED, OPEN_QUESTIONS, RULES } from "./rulebook";

export const renderRulesDoc = (): string => {
  const d = DEFAULT_SETTINGS;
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
    "## Status of a line",
    "",
    "- **Read**: every number is printed on the drawing.",
    "- **Estimated**: uses a default or a length or area measured on the drawing.",
    "- **Open**: something is missing. It is never in the total, and the total is then called partial.",
    "",
    "## Defaults until the engineer answers",
    "",
    "| Question | Used now |",
    "|---|---|",
    ...OPEN_QUESTIONS.map((q) => `| ${q.question} | ${q.usedNow} |`),
    "",
    `Hangers when none are given: ${d.hangerDefault.count}T${d.hangerDefault.dia_mm}. Top bar extension: ${d.topExtension_m} m at each end.`,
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
