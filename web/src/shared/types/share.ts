/** A takeoff behind a link. Mirrors server/src/services/takeoffShares.ts, which says what is kept and why. */

import type { BoqItem, BoqPrices } from "./boq";
import type { SteelRuleId } from "./steel";
import type { SteelRule } from "./steelRules";

export interface RuleWeight {
  id: string;
  /** kg in the total */
  counted: number;
  /** kg assumed beside it */
  assumed: number;
  lines: number;
  /** one bar it was used for; only when the person sharing chose so */
  example?: { note: string; working: string; kg: number };
}

export interface SharedResult {
  steelT: number;
  concreteM3: number;
  partial: boolean;
  items: Pick<BoqItem, "item_no" | "description" | "quantity" | "unit" | "allowance" | "rate" | "amount" | "market">[];
  /** the market prices of the day the link was made; put in by the server */
  prices?: BoqPrices;
  by_dia: Record<string, number>;
  steel: {
    total_kg: number;
    unconfirmed_kg: number;
    assumed_kg: number;
    allowance_kg: number | null;
    open: { element: string; what: string; reason: string; count: number; kg: number | null }[];
  } | null;
  concrete: { partial: boolean; missing: string[]; unread: number; low: boolean } | null;
  rules: RuleWeight[];
  files: string[];
}

export type ShareVerdict = "agree" | "change" | "comment";

export interface ShareAnswer {
  rule: SteelRuleId | string | null;
  verdict: ShareVerdict;
  text: string;
  name: string;
  at: string;
}

export interface ShareView {
  label: string;
  createdAt: string;
  expiresAt: string;
  open: boolean;
  result: Omit<SharedResult, "rules">;
  rules: (SteelRule & { weight: RuleWeight | null })[] | null;
  /** made by a visitor of the demo */
  demo?: boolean;
  rulesChanged: boolean;
  answers: ShareAnswer[];
}

export interface ShareRow {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  answers: number;
}
