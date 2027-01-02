import type { BoqItem, BoqPrices } from "src/shared/types/boq";

/** What can be said about the price of a line. Every line says one of these: an assumed or missing price never looks like a market price. */
export type PriceKind = "market" | "grade" | "quantity" | "own" | "none" | "allowance";

export const priceKind = (item: BoqItem): PriceKind =>
  item.allowance ? "allowance" : item.market ? (item.market.assumed ?? "market") : item.rate != null || item.amount != null ? "own" : "none";

/** How much of a BOQ has a price, and how much of that rests on an assumption. Allowances are no lines of the work. */
export const priceFacts = (items: BoqItem[]) => {
  const lines = items.filter((i) => !i.allowance);
  const priced = lines.filter((i) => i.amount != null);
  const sum = (of: BoqItem[]) => of.reduce((a, i) => a + (i.amount ?? 0), 0);
  return {
    lines: lines.length,
    priced: priced.length,
    total: sum(priced),
    assumed: sum(priced.filter((i) => i.market?.assumed)),
    /** rates somebody typed in, or from the resources of the project */
    own: priced.some((i) => !i.market),
  };
};

/** The server's answer to a BOQ and a country. */
export interface PricedBoq {
  items: BoqItem[];
  prices: BoqPrices | null;
  /** the own rates are in this currency, which is not the one of the country */
  otherCurrency?: string;
  countries: string[];
}
