/**
 * What a person has to decide before a steel total can be relied on, the largest first. The weight
 * of a line that is still open is not known, so it is only ever an indication that puts the list in
 * order: it is marked as one and is never added to a total.
 */

import { computeLine, gapRuleOf, isCounted, rulesOfLine, type SteelLine, type SteelOpenItem } from "./calculator";
import { ruleOf, type RuleId, type SteelRule, type SteelSettings } from "./rulebook";

export interface SteelDecision {
  /** rule: confirm a rule. sections: compare the sections with the plans. open: fill in what is missing. */
  kind: "rule" | "sections" | "open";
  rule: RuleId;
  /** for an open line: as in the list of open items */
  item: SteelOpenItem | null;
  ids: string[];
  /** null: not known yet */
  kg: number | null;
  /** counted: in the total now. assumed: beside it until the rule is confirmed. own: from the line's own values. similar: as heavy as the counted bars of the same kind, for its diameter. */
  basis: "counted" | "assumed" | "own" | "similar" | null;
}

/** An indication must not look exact. */
const rough = (kg: number) => Number(kg.toPrecision(2));

const openKg = (ids: string[], byId: Map<string, SteelLine>, counted: SteelLine[], settings: SteelSettings): Pick<SteelDecision, "kg" | "basis"> => {
  let kg = 0;
  let basis: SteelDecision["basis"] = "own";
  for (const id of ids) {
    const l = byId.get(id)!;
    // taken out in the review: its own numbers are complete
    const own = l.measure && computeLine({ ...l, status: "estimated" }, settings);
    if (own && own.status !== "open") {
      kg += own.kg;
      continue;
    }
    // floors differ too much in size: another floor's mesh says nothing about this one
    if (l.rule === "MESH") return { kg: null, basis: null };
    // the counted bars of the same rule and role, of the same element when there are any, as if they had this diameter
    const kind = counted.filter((x) => x.rule === l.rule && x.role === l.role);
    const mine = kind.filter((x) => x.element === l.element);
    const same = mine.length ? mine : kind;
    if (!same.length) return { kg: null, basis: null };
    const one = same.reduce((a, x) => a + (x.kg / x.times) * (l.dia_mm ? (l.dia_mm / x.dia_mm) ** 2 : 1), 0) / same.length;
    kg += one * (l.times > 0 ? l.times : 1);
    basis = "similar";
  }
  return { kg: rough(kg), basis };
};

export const decisionsOf = (lines: SteelLine[], open: SteelOpenItem[], rules: readonly SteelRule[], settings: SteelSettings): SteelDecision[] => {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const counted = lines.filter(isCounted);
  const assumed = lines.filter((l) => l.status === "assumed");
  const unconfirmed = [...new Set(counted.flatMap(rulesOfLine))].filter((id) => !ruleOf(id, rules).confirmed);
  const out: SteelDecision[] = [
    ...unconfirmed.map((rule): SteelDecision => {
      const mine = counted.filter((l) => rulesOfLine(l).includes(rule));
      return { kind: "rule", rule, item: null, ids: mine.map((l) => l.id), kg: mine.reduce((a, l) => a + l.kg, 0), basis: "counted" };
    }),
    ...[...new Set(assumed.map((l) => gapRuleOf(l, rules) ?? l.rule))].map((rule): SteelDecision => {
      const mine = assumed.filter((l) => (gapRuleOf(l, rules) ?? l.rule) === rule);
      return { kind: "rule", rule, item: null, ids: mine.map((l) => l.id), kg: mine.reduce((a, l) => a + l.kg, 0), basis: "assumed" };
    }),
    ...open.map((item): SteelDecision =>
      item.check === "sections"
        ? { kind: "sections", rule: item.rule, item, ids: item.ids, kg: null, basis: null }
        : { kind: "open", rule: item.rule, item, ids: item.ids, ...openKg(item.ids, byId, counted, settings) }),
  ];
  // largest first; what has no weight yet comes after, the sections before the rest because nothing says how much is in them
  return out.sort((a, b) => (b.kg ?? -1) - (a.kg ?? -1) || Number(b.kind === "sections") - Number(a.kind === "sections") || (b.item?.count ?? 0) - (a.item?.count ?? 0));
};
