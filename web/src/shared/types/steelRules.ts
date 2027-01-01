/** The steel rules page as the server sends it (server: steelTakeoff/rulebookView.ts), in the reader's language. */

export type SteelTopicId =
  | "notation" | "ai_links" | "mesh" | "additional" | "beams" | "columns" | "footings" | "tie_beams" | "totals" | "open";

export interface SteelRuleChange {
  at: string;
  by?: string;
}

export interface SteelNumberField {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  whole?: boolean;
  oneOf?: number[];
}

export type SteelDefaultValue = string | number | Record<string, number>;

export interface SteelDefault {
  key: string;
  label: string;
  question: string;
  kind: "choice" | "number" | "group";
  options?: { value: string; label: string }[];
  fields?: SteelNumberField[];
  value: SteelDefaultValue;
  /** the rulebook's own value */
  standard: SteelDefaultValue;
  alsoUsedBy: string[];
  edited: SteelRuleChange | null;
}

/** What happened to a rule's confirmation, or to one of its defaults. */
export type SteelRuleEvent = SteelRuleChange & ({ kind: "confirmed" | "undone" } | { kind: "default"; key: string; from: SteelDefaultValue; to: SteelDefaultValue });

export interface SteelRule {
  id: string;
  title: string;
  formula: string;
  note: string;
  source: string;
  confirmed: boolean;
  /** until it is confirmed, its steel stands beside the total as assumed */
  fillsGap?: boolean;
  standard: { title: string; note: string; confirmed: boolean };
  edited: Partial<Record<"title" | "note" | "confirmed", SteelRuleChange>>;
  /** The changed defaults that took its confirmation back. */
  reset: SteelRuleEvent[];
  /** The newest first. */
  history: SteelRuleEvent[];
  inputs: { key: string; name: string; unit: string; from: string }[];
  settings: SteelDefault[];
  example: { bar: string; values: Record<string, number>; working: string; kg: number | null } | null;
}

export interface SteelTopic {
  id: SteelTopicId;
  stage: "read" | "element" | "result";
  title: string;
  summary: string;
  rules: SteelRule[];
  points: { title: string; text: string }[];
  notation: { note: string; meaning: string }[];
  questions: { question: string; usedNow: string }[];
  notIncluded: string[];
}

export interface SteelRulebook {
  canEdit: boolean;
  topics: SteelTopic[];
}

/** null takes a value back to the rulebook's own. */
export interface SteelRuleUpdate {
  title?: string | null;
  note?: string | null;
  confirmed?: boolean;
  /** With a confirmation: the defaults its reader saw. The server refuses it when they changed meanwhile. */
  covers?: Record<string, SteelDefaultValue>;
  settings?: Record<string, SteelDefaultValue | null>;
}
