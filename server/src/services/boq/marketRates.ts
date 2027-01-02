/**
 * Market prices in a BOQ. The public prices of the market prices page (one source, refreshed daily) become
 * the rates of the lines they fit: ready-mix concrete and reinforcing steel. Every other line stays without
 * a rate and says so, and a line whose quantity or grade is an assumption is marked as one.
 *
 * They are prices of the material as published: no labour, plant, waste or overheads. A rate somebody typed
 * or a project resource gave is never replaced.
 */
import type { BoqItem, BoqPrices, MarketRate } from "../../models/types/boq";
import { COUNTRIES, countryByCode } from "../marketPrices/catalog";
import { marketPrices, MAX_AGE_DAYS, type MarketPrice } from "../marketPrices/MarketPriceService";
import { isAllowance } from "./allowanceLine";

const VOLUME: Record<string, number> = { "m³": 1, m3: 1, cy: 0.764554857984, "yd³": 0.764554857984 };
const WEIGHT: Record<string, number> = { t: 1, tonne: 1, tonnes: 1, ton: 0.90718474, tons: 0.90718474, kg: 0.001 };

/** The priced material of a line, and how much of it one unit of the line is. */
export const materialOf = ({ description = "", unit = "" }: Pick<BoqItem, "description" | "unit">): (NonNullable<BoqItem["market"]> & { perUnit: number }) | null => {
  const u = unit.trim().toLowerCase();
  if (VOLUME[u] && /concrete/i.test(description) && !/excavat|backfill|formwork|precast|demoli/i.test(description)) {
    // the published price is for structural concrete; no public price is kept for lean mixes
    return { material: "ready_mix_concrete", perUnit: VOLUME[u], ...(/plain|blinding|lean/i.test(description) ? { assumed: "grade" as const } : {}) };
  }
  if (WEIGHT[u] && /reinforc|rebar|steel bars/i.test(description)) {
    return { material: "rebar", perUnit: WEIGHT[u], ...(/provisional/i.test(description) ? { assumed: "quantity" as const } : {}) };
  }
  return null;
};

const cents = (v: number) => Math.round(v * 100) / 100;
/** With a price of its own: typed in, or from a resource of the project. */
export const hasOwnRate = (i: BoqItem) => !i.market && (i.rate != null || i.amount != null);

/** The lines with the market rates they fit; rates from earlier market prices are replaced. */
export const withMarketRates = (items: BoqItem[], { rates }: BoqPrices): BoqItem[] =>
  items.map((item) => {
    if (isAllowance(item) || hasOwnRate(item)) return item;
    const { market: _market, rate: _rate, amount: _amount, ...bare } = item;
    const fits = materialOf(item);
    const price = fits && rates.find((r) => r.material === fits.material);
    if (!fits || !price) return bare;
    const rate = cents(price.price * fits.perUnit);
    return { ...bare, rate, amount: cents((item.quantity ?? 0) * rate), market: { material: fits.material, ...(fits.assumed ? { assumed: fits.assumed } : {}) } };
  });

const DAY_MS = 86_400_000;
/** One price per material: the national one, else of the region listed first. Only in the money of the country, and only while current. */
export const ratesFrom = (quotes: MarketPrice[], code: string, now = Date.now()): BoqPrices | null => {
  const country = countryByCode(code);
  if (!country) return null;
  const place = (p: MarketPrice) => (p.region ? country.regions.indexOf(p.region) + 1 : 0);
  const rates = (["ready_mix_concrete", "rebar"] as const).flatMap((material): MarketRate[] => {
    const [p] = quotes
      .filter((q) => q.material === material && q.currency === country.currency && now - Date.parse(q.publishedOn) <= (MAX_AGE_DAYS + 1) * DAY_MS)
      .sort((a, b) => place(a) - place(b));
    if (!p) return [];
    const { price, unit, region, basis, note, sourceName, sourceUrl, publishedOn, suspect } = p;
    return [{ material, price, unit, basis, sourceName, sourceUrl, publishedOn, ...(region ? { region } : {}), ...(note ? { note } : {}), ...(suspect ? { suspect } : {}) }];
  });
  return { country: country.code, currency: country.currency, rates };
};

export interface PricedBoq {
  items: BoqItem[];
  /** null: no prices can be given now */
  prices: BoqPrices | null;
  /** the BOQ has rates in another currency: two currencies are not added up */
  otherCurrency?: string;
}

/** A BOQ at today's market prices of a country (its code, or its name as typed in a project). Prices are an addition: when they cannot be read the BOQ stays as it is. */
export const priceBoq = async (items: BoqItem[], code: string, ownCurrency?: string): Promise<PricedBoq> => {
  const country = countryByCode(countryFrom(code) ?? code);
  if (!country) return { items, prices: null };
  if (ownCurrency && ownCurrency.toUpperCase() !== country.currency && items.some((i) => hasOwnRate(i) && !isAllowance(i))) return { items, prices: null, otherCurrency: ownCurrency };
  try {
    const prices = ratesFrom(await marketPrices().latest(country.code), country.code)!;
    return { items: withMarketRates(items, prices), prices };
  } catch (e) {
    console.warn("[BOQ] no market prices:", e instanceof Error ? e.message : e);
    return { items, prices: null };
  }
};

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const NAMES = new Map(
  COUNTRIES.flatMap((c) => [c.code, c.name, ...["en", "ar", "de", "fr"].map((l) => new Intl.DisplayNames(l, { type: "region" }).of(c.code) ?? c.name)].map((n) => [plain(n), c.code])),
);
for (const [name, code] of [["uk", "GB"], ["england", "GB"], ["uae", "AE"], ["ksa", "SA"], ["usa", "US"]]) NAMES.set(name, code);
/** The country of a project, which is typed in freely. */
export const countryFrom = (text: string | undefined): string | undefined => (text ? NAMES.get(plain(text)) : undefined);

// ---- what is said about the prices, in the files ---------------------------------------------------

export const MATERIAL_TEXT: Record<MarketRate["material"], string> = { ready_mix_concrete: "Ready-mix concrete", rebar: "Reinforcing steel" };
const BASIS_TEXT: Record<string, string> = { factory: "factory price", wholesale: "wholesale price", retail: "retail price", delivered: "delivered" };

/** Where the rate of a line comes from, or that it has none. */
export const priceText = (i: BoqItem): string => {
  if (isAllowance(i)) return "Not priced: not a counted quantity";
  if (i.market?.assumed === "quantity") return "Market price; the quantity is assumed";
  if (i.market?.assumed === "grade") return "Assumed: market price of structural concrete";
  if (i.market) return "Market price";
  return hasOwnRate(i) ? "Own rate" : "Not priced: no market price for this work";
};

export const rateText = (r: MarketRate, currency: string): string =>
  [
    `${r.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}/${r.unit === "m3" ? "m³" : "t"}`,
    r.region,
    BASIS_TEXT[r.basis],
    r.note,
    `published ${r.publishedOn}`,
    r.suspect ? "moved by more than 40%, check it" : undefined,
  ].filter(Boolean).join(", ");

export const pricesIntro = ({ country, rates }: BoqPrices): string => {
  const name = countryByCode(country)?.name ?? country;
  return rates.length
    ? `Public market prices of the materials in ${name}, as published. Labour, plant, waste and overheads are not in them.`
    : `No current public market prices were found for ${name}.`;
};
