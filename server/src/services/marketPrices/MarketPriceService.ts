/**
 * Public construction material prices per country, fetched once a day.
 *
 * One web-browsing model call per country returns dated quotes for every material with the page
 * each one was read from. Quotes are cleaned here (unit, currency, date, source), stored one per
 * country / material / region / day in `marketPrices`, and served as "latest + change since the
 * previous quote" plus a history for the chart.
 */
import CONFIG from "../../config";
import { handleOpenRouterAIRequest } from "../../utils/openRouterClient";
import { COUNTRIES, Country, MATERIALS, MaterialId, countryByCode } from "./catalog";

export type PriceBasis = "factory" | "wholesale" | "retail" | "delivered" | "index" | "other";

export interface MarketPrice {
  country: string;
  material: MaterialId;
  /** "" = national price. */
  region: string;
  price: number;
  low?: number;
  high?: number;
  currency: string;
  unit: "t" | "m3";
  basis: PriceBasis;
  /** Brand or grade the quote is for, e.g. "Ezz steel". */
  note?: string;
  sourceName: string;
  sourceUrl: string;
  /** Date the source published the price (YYYY-MM-DD). */
  publishedOn: string;
  /** Day the price was fetched (YYYY-MM-DD); one quote per country/material/region/day. */
  day: string;
  fetchedAt: Date;
  /** Moved more than 40% from the previous quote: shown, but marked for checking. */
  suspect?: boolean;
}

export interface LastFetch {
  at: Date | null;
  failed: boolean;
}

export interface PriceStore {
  upsert(p: MarketPrice): Promise<void>;
  /** Most recent quotes first. */
  find(q: { country?: string; material?: string; region?: string; sinceDay?: string }): Promise<MarketPrice[]>;
  /** When prices were last fetched, and whether the latest attempt since then failed. */
  lastFetch(country: string): Promise<LastFetch>;
  /**
   * Atomically claim a country's fetch, so overlapping refreshes (a user and the scheduled job)
   * never run the model twice. True when the last run finished before `doneBefore`, or failed (or
   * was cut off by a restart) and started before `failedBefore`.
   */
  claim(country: string, doneBefore: Date, failedBefore: Date): Promise<boolean>;
  setLastFetch(country: string, at: Date, error?: string): Promise<void>;
}

/** Quotes older than this when fetched are not current prices and are dropped. */
export const MAX_AGE_DAYS = 120;
/** A user cannot have a country fetched again within this window. */
const REFETCH_HOURS = 20;
/** A forced fetch, or a retry of a failed one, waits for a run that may still be going (it takes a minute or two). */
const RUNNING_MINUTES = 10;
/** Stored as the run's error until it ends: a run cut off by a restart is then retried like a failed one. */
const RUNNING = "running";

export const today = (d = new Date()): string => d.toISOString().slice(0, 10);

const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// ── Model call ──────────────────────────────────────────────────────────────

const optNum = { type: "number", description: "0 when the source gives no range" } as const;

export const QUOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["quotes"],
  properties: {
    quotes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "material", "region", "price", "low", "high", "currency", "unit",
          "basis", "note", "source_name", "source_url", "published_on",
        ],
        properties: {
          material: { type: "string", enum: MATERIALS.map((m) => m.id) },
          region: { type: "string", description: "city or region the price is for; empty string for a national price" },
          price: { type: "number", description: "price per unit, in the currency given; average when a range is given" },
          low: optNum,
          high: optNum,
          currency: { type: "string", description: "ISO 4217 code" },
          unit: { type: "string", enum: ["t", "m3"], description: "t = metric tonne, m3 = cubic metre (convert before answering)" },
          basis: { type: "string", enum: ["factory", "wholesale", "retail", "delivered", "index", "other"] },
          note: { type: "string", description: "brand, grade or terms, e.g. 'Ezz steel, ex-factory'; empty when none" },
          source_name: { type: "string" },
          source_url: { type: "string", description: "the exact page the price was read from" },
          published_on: { type: "string", description: "date the source published the price, YYYY-MM-DD" },
        },
      },
    },
  },
} as const;

export const buildPrompt = (country: Country, day: string): string => {
  const materials = MATERIALS.map((m) => `- ${m.id}: ${m.spec} (unit ${m.unit})`).join("\n");
  const sources = country.sources.length
    ? country.sources.map((s) => `- ${s.name}: ${s.url}`).join("\n")
    : "- (none listed: use national statistics offices, trade press and large suppliers)";
  return `Today is ${day}. Find the latest published market prices of these construction materials in ${country.name}:
${materials}

Prefer these public sources, which publish dated prices regularly:
${sources}
${country.language ? `Search in ${country.language} as well as English.` : ""}
${country.regions.length ? `Where sources quote them separately, give prices for: ${country.regions.join(", ")} (one quote per region). Otherwise give one national price with region "".` : `Give national prices (region "").`}

Rules:
- Only prices actually published on a page you opened, with the page URL and its publication date. No estimates, no prices you remember.
- Only prices published in the last ${MAX_AGE_DAYS} days. Skip a material rather than guess.
- Convert to the unit asked: per metric tonne (t) or per cubic metre (m3). Keep the local currency (${country.currency}) when the source uses it.
- A price index (no money value) is not a price: skip it.
- When the source gives several brands, return the most common one and put the brand in note; give low/high when it shows a range.`;
};

type RawQuote = Record<string, unknown>;

/** Clean the model's quotes; drops anything that is not a dated, sourced price in the right unit. */
export const sanitiseQuotes = (raw: unknown, country: Country, day: string): MarketPrice[] => {
  const list: RawQuote[] = Array.isArray((raw as any)?.quotes) ? (raw as any).quotes : [];
  const regions = new Map(country.regions.map((r) => [r.toLowerCase(), r]));
  const out = new Map<string, MarketPrice>();
  for (const q of list) {
    const material = MATERIALS.find((m) => m.id === q.material);
    if (!material) continue;
    const price = Number(q.price);
    if (!Number.isFinite(price) || price <= 0) continue;
    if (q.unit !== material.unit) continue;
    const sourceUrl = String(q.source_url || "").trim();
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(sourceUrl)) continue;
    const publishedOn = String(q.published_on || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedOn) || Number.isNaN(Date.parse(publishedOn))) continue;
    const age = daysBetween(publishedOn, day);
    if (age < -1 || age > MAX_AGE_DAYS) continue;
    const currency = String(q.currency || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) continue;
    const rawRegion = String(q.region || "").trim();
    // A region we don't track is kept only as the national price
    const region = regions.get(rawRegion.toLowerCase()) ?? "";
    const low = Number(q.low) > 0 ? Number(q.low) : undefined;
    const high = Number(q.high) > 0 ? Number(q.high) : undefined;
    const basis = (["factory", "wholesale", "retail", "delivered", "index", "other"] as const).includes(q.basis as any)
      ? (q.basis as PriceBasis)
      : "other";
    if (basis === "index") continue;
    const p: MarketPrice = {
      country: country.code,
      material: material.id,
      region,
      price: Math.round(price * 100) / 100,
      ...(low && high && low <= price && price <= high ? { low, high } : {}),
      currency,
      unit: material.unit,
      basis,
      ...(String(q.note || "").trim() ? { note: String(q.note).trim().slice(0, 160) } : {}),
      sourceName: String(q.source_name || "").trim().slice(0, 120) || new URL(sourceUrl).hostname,
      sourceUrl,
      publishedOn,
      day,
      fetchedAt: new Date(),
    };
    // One quote per material and region: the most recently published wins
    const key = `${p.material}|${p.region}`;
    const prev = out.get(key);
    if (!prev || prev.publishedOn < p.publishedOn) out.set(key, p);
  }
  return [...out.values()];
};

export type QuoteFetcher = (country: Country, day: string) => Promise<unknown>;

/** Ask the web-browsing model for one country's quotes. */
export const fetchQuotesWithModel: QuoteFetcher = async (country, day) => {
  const response = await handleOpenRouterAIRequest(
    CONFIG.MARKET_PRICES_MODEL,
    [
      {
        role: "system",
        content:
          "You research public construction material prices on the web and answer with JSON only. Every price must come from a page you opened, with its URL and publication date.",
      },
      { role: "user", content: buildPrompt(country, day) },
    ],
    {
      // Includes the model's reasoning and search steps; too low cuts the answer off
      max_tokens: 16000,
      response_format: {
        type: "json_schema",
        json_schema: { name: "market_prices", strict: true, schema: QUOTES_SCHEMA as unknown as Record<string, unknown> },
      },
    },
  );
  const c = response?.choices?.[0]?.message?.content;
  const text = Array.isArray(c) ? c.map((x: any) => x?.text || "").join("") : String(c || "");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  // "No answer" is a failure to retry, not "no prices today"
  if (!json) throw new Error(`Empty answer from the model (${response?.choices?.[0]?.finish_reason ?? "no choices"})`);
  return JSON.parse(json);
};

// ── Service ────────────────────────────────────────────────────────────────

export interface RefreshResult {
  country: string;
  status: "fetched" | "skipped" | "failed";
  quotes: number;
  error?: string;
}

/** Who asks: the daily job, a signed-in user, or an admin who wants a new fetch now. */
export type RefreshMode = "scheduled" | "manual" | "forced";

/**
 * When a country may be fetched again (see `PriceStore.claim`).
 * - scheduled: once per UTC day; a failed country again on the job's next run. A calendar day, not a
 *   rolling window: after a late retry the country is back at 03:00 the next day.
 * - manual: once per REFETCH_HOURS, also after a failure, so users can't repeat paid calls.
 * - forced: as soon as no run is going.
 */
export const claimWindow = (mode: RefreshMode, now = new Date()): { doneBefore: Date; failedBefore: Date } => {
  const notRunning = new Date(now.getTime() - RUNNING_MINUTES * 60_000);
  if (mode === "forced") return { doneBefore: notRunning, failedBefore: notRunning };
  if (mode === "manual") {
    const cutoff = new Date(now.getTime() - REFETCH_HOURS * 3_600_000);
    return { doneBefore: cutoff, failedBefore: cutoff };
  }
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { doneBefore: new Date(Math.min(dayStart, notRunning.getTime())), failedBefore: notRunning };
};

export const createMarketPriceService = (store: PriceStore, fetcher: QuoteFetcher = fetchQuotesWithModel) => {
  const refreshCountry = async (code: string, mode: RefreshMode = "manual"): Promise<RefreshResult> => {
    const country = countryByCode(code);
    if (!country) return { country: code, status: "failed", quotes: 0, error: "Unknown country" };
    const { doneBefore, failedBefore } = claimWindow(mode);
    if (!(await store.claim(country.code, doneBefore, failedBefore))) {
      return { country: country.code, status: "skipped", quotes: 0 };
    }
    const day = today();
    try {
      const quotes = sanitiseQuotes(await fetcher(country, day), country, day);
      for (const q of quotes) {
        const [prev] = (await store.find({ country: q.country, material: q.material, region: q.region }))
          .filter((p) => p.day < day);
        // Same currency only: a source switching EGP→USD is not a 40% move
        if (prev && prev.currency === q.currency && Math.abs(q.price - prev.price) / prev.price > 0.4) q.suspect = true;
        await store.upsert(q);
      }
      await store.setLastFetch(country.code, new Date());
      return { country: country.code, status: "fetched", quotes: quotes.length };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await store.setLastFetch(country.code, new Date(), error);
      return { country: country.code, status: "failed", quotes: 0, error };
    }
  };

  /** The daily job: every country, two at a time (each call browses several pages). */
  const refreshAll = async (): Promise<RefreshResult[]> => {
    const results: RefreshResult[] = [];
    const queue = [...COUNTRIES];
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) results.push(await refreshCountry(c.code, "scheduled"));
    };
    await Promise.all([worker(), worker()]);
    return results;
  };

  /** Latest quote per material and region for a country, with the change since the previous one. */
  const latest = async (code: string) => {
    const all = await store.find({ country: code.toUpperCase() });
    const byKey = new Map<string, MarketPrice[]>();
    for (const p of all) {
      const key = `${p.material}|${p.region}`;
      byKey.set(key, [...(byKey.get(key) || []), p]);
    }
    return [...byKey.values()].map(([cur, ...rest]) => {
      const prev = rest.find((p) => p.currency === cur.currency && p.price !== cur.price);
      return {
        ...cur,
        previous: prev ? { price: prev.price, day: prev.day } : undefined,
        changePct: prev ? Math.round(((cur.price - prev.price) / prev.price) * 1000) / 10 : undefined,
      };
    });
  };

  const history = async (code: string, material: string, days = 365) => {
    const since = today(new Date(Date.now() - days * 86_400_000));
    return (await store.find({ country: code.toUpperCase(), material, sinceDay: since })).reverse();
  };

  return { refreshCountry, refreshAll, latest, history, lastFetch: store.lastFetch };
};

// ── Stores ─────────────────────────────────────────────────────────────────

const toLastFetch = (run?: { at?: Date; okAt?: Date; error?: string | null } | null): LastFetch => ({
  // Runs stored before `okAt` existed: `at` is the last success unless they carry an error
  at: run?.okAt ?? (run?.error ? null : run?.at) ?? null,
  failed: Boolean(run?.error) && run?.error !== RUNNING,
});

export const memoryPriceStore = (): PriceStore => {
  const rows: MarketPrice[] = [];
  const runs = new Map<string, { at: Date; okAt?: Date; error?: string }>();
  return {
    async upsert(p) {
      const i = rows.findIndex(
        (r) => r.country === p.country && r.material === p.material && r.region === p.region && r.day === p.day,
      );
      if (i >= 0) rows[i] = p;
      else rows.push(p);
    },
    async find(q) {
      return rows
        .filter(
          (r) =>
            (!q.country || r.country === q.country) &&
            (!q.material || r.material === q.material) &&
            (q.region === undefined || r.region === q.region) &&
            (!q.sinceDay || r.day >= q.sinceDay),
        )
        .sort((a, b) => (a.day === b.day ? b.fetchedAt.getTime() - a.fetchedAt.getTime() : a.day < b.day ? 1 : -1));
    },
    async lastFetch(c) {
      return toLastFetch(runs.get(c));
    },
    async setLastFetch(c, at, error) {
      runs.set(c, { ...runs.get(c), at, error, ...(error ? {} : { okAt: at }) });
    },
    async claim(c, doneBefore, failedBefore) {
      const last = runs.get(c);
      if (last && last.at > doneBefore && !(last.error && last.at <= failedBefore)) return false;
      runs.set(c, { ...last, at: new Date(), error: RUNNING });
      return true;
    },
  };
};

export const mongoPriceStore = (): PriceStore => {
  // Lazy import so the tests run without a database
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { database, DBCollectionsEnum } = require("../../models/mongoDb");
  const prices = () => database.collection(DBCollectionsEnum.marketPrices);
  const runs = () => database.collection(DBCollectionsEnum.marketPriceRuns);
  return {
    async upsert(p) {
      await prices().updateOne(
        { country: p.country, material: p.material, region: p.region, day: p.day },
        { $set: p },
        { upsert: true },
      );
    },
    async find(q) {
      const filter: Record<string, unknown> = {};
      if (q.country) filter.country = q.country;
      if (q.material) filter.material = q.material;
      if (q.region !== undefined) filter.region = q.region;
      if (q.sinceDay) filter.day = { $gte: q.sinceDay };
      const docs = await prices()
        .find(filter, { projection: { _id: 0 } })
        .sort({ day: -1, fetchedAt: -1 })
        .limit(5000)
        .toArray();
      return docs as unknown as MarketPrice[];
    },
    async lastFetch(c) {
      return toLastFetch(await runs().findOne({ _id: c }));
    },
    async setLastFetch(c, at, error) {
      await runs().updateOne(
        { _id: c },
        { $set: { at, error: error || null, ...(error ? {} : { okAt: at }) } },
        { upsert: true },
      );
    },
    async claim(c, doneBefore, failedBefore) {
      try {
        // matches only a stale (or missing) run; a recent one makes the upsert hit the unique _id
        await runs().updateOne(
          {
            _id: c,
            $or: [
              { at: { $exists: false } },
              { at: { $lte: doneBefore } },
              { at: { $lte: failedBefore }, error: { $ne: null } },
            ],
          },
          { $set: { at: new Date(), error: RUNNING } },
          { upsert: true },
        );
        return true;
      } catch (err: any) {
        if (err?.code === 11000) return false;
        throw err;
      }
    },
  };
};

export const createMarketPriceIndexes = async (): Promise<void> => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { database, DBCollectionsEnum } = require("../../models/mongoDb");
  await database
    .collection(DBCollectionsEnum.marketPrices)
    .createIndex({ country: 1, material: 1, region: 1, day: 1 }, { unique: true });
  await database.collection(DBCollectionsEnum.marketPrices).createIndex({ country: 1, day: -1 });
};

let service: ReturnType<typeof createMarketPriceService> | undefined;
/** Tests swap the prices. */
export const setMarketPrices = (s: typeof service) => {
  service = s;
};
export const marketPrices = () => (service ??= createMarketPriceService(mongoPriceStore()));
