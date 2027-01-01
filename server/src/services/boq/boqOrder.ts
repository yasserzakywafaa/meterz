/**
 * The BOQ as a QS reads it: by element from the ground up, and inside an element blinding, concrete,
 * formwork, steel. Only the order, the numbers and the rounding of a BOQ are decided here.
 */

import type { BoqItem } from "../../models/types/boq";

/** First match wins: "backfill with excavated material" is backfill, "blinding under tie beams" a tie beam. */
const PLACES: [number, RegExp][] = [
  [1, /backfill/i],
  [0, /excavat/i],
  [4, /tie beam|ground beam|grade beam/i],
  [5, /on grade|ground slab/i],
  [10, /stair/i],
  [11, /parapet/i],
  [6, /column|\bpiers?\b/i],
  [7, /wall/i],
  [2, /\bpiles?\b/i],
  [3, /foundation|footing|\braft\b/i],
  [8, /beam/i],
  [9, /slab|drop panel/i],
];
const LAST = 12;

/** Work inside one element, in the order it is done on site. */
const TRADES: [number, RegExp][] = [
  [0, /blinding|plain concrete/i],
  [2, /formwork|shutter/i],
  [3, /reinforcement|rebar|steel bars/i],
];
const CONCRETE = 1;

const rank = (description: string): number => {
  const place = PLACES.find(([, re]) => re.test(description))?.[0] ?? LAST;
  // "reinforced concrete" is concrete, "reinforcement steel" is steel
  const trade = TRADES.find(([, re]) => re.test(description))?.[0] ?? CONCRETE;
  return place * 10 + trade;
};

/** In element order and numbered 1, 2, 3; items that rank the same stay as they were. */
export const orderBoq = (items: BoqItem[]): BoqItem[] =>
  items
    .map((item, at) => ({ item, at, rank: rank(item.description) }))
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .map(({ item }, i) => ({ ...item, item_no: String(i + 1) }));

/**
 * Values rounded so that they add up to the rounded total (largest remainder): each is its own value
 * rounded down or up, never further away.
 */
export const roundToTotal = (values: number[], total: number, digits = 2): number[] => {
  const unit = 10 ** digits;
  const cents = values.map((v) => Math.floor(v * unit + 1e-6));
  const left = Math.round(total * unit + 1e-6) - cents.reduce((a, c) => a + c, 0);
  // not the parts of this total: plain rounding, so that a real difference stays visible
  if (left < 0 || left > values.length) return values.map((v) => Math.round(v * unit) / unit);
  const up = values
    .map((v, i) => ({ i, rest: v * unit - cents[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
    .slice(0, left);
  for (const { i } of up) cents[i] += 1;
  return cents.map((c) => c / unit);
};

const isSteel = (i: BoqItem) => /^t(onnes)?$/i.test(i.unit || "");
/** A provisional rate is a line of the BOQ but not part of the steel total. */
const isProvisional = (i: BoqItem) => /provisional/i.test(i.description);

/** The steel lines of a BOQ, rounded so that they add up to the steel total shown above them. */
export const roundSteelToTotal = (items: BoqItem[], totalT: number): BoqItem[] => {
  const steel = items.filter((i) => isSteel(i) && !isProvisional(i));
  const rounded = new Map(roundToTotal(steel.map((i) => i.quantity ?? 0), totalT).map((q, i) => [steel[i], q]));
  return items.map((i) => ({ ...i, quantity: rounded.get(i) ?? Math.round((i.quantity ?? 0) * 100) / 100 }));
};
