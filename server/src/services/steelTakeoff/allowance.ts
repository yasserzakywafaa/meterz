/**
 * The allowance: a rough weight for the bars that are on the drawings but not fully described there.
 * It stands beside the counted steel, on a line of its own, and is never part of a total. Every kind
 * of bars that is still open is in the list, also the ones that have no weight yet.
 */

import type { SteelDecision } from "./decisions";
import { LEFT_OUT } from "./edits";
import type { SteelOpenItem } from "./calculator";

export interface SteelAllowance {
  /** of all kinds that have a weight together; null when none has */
  kg: number | null;
  /** the heaviest first, then the ones without a weight */
  items: (SteelOpenItem & { kg: number | null })[];
}

export const allowanceOf = (decisions: SteelDecision[]): SteelAllowance => {
  // what a person took out of the total is not missing
  const items = decisions.flatMap((d) => (d.item && d.item.reason !== LEFT_OUT ? [{ ...d.item, kg: d.kg }] : []));
  const known = items.filter((i) => i.kg !== null);
  return { kg: known.length ? known.reduce((a, i) => a + i.kg!, 0) : null, items };
};
