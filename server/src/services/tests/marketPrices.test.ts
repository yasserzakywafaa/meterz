/**
 * Market prices: quote cleaning, storage per day, change and suspect flags, refetch window.
 * Run: yarn test:market-prices (no API key or database needed).
 */
import assert from "assert";
import { countryByCode } from "../marketPrices/catalog";
import {
  QUOTES_SCHEMA,
  createMarketPriceService,
  memoryPriceStore,
  sanitiseQuotes,
  today,
} from "../marketPrices/MarketPriceService";

const eg = countryByCode("EG")!;
const sa = countryByCode("SA")!;
const day = "2026-12-15";

const q = (over: Record<string, unknown> = {}) => ({
  material: "rebar",
  region: "",
  price: 41400,
  low: 39000,
  high: 41500,
  currency: "egp",
  unit: "t",
  basis: "factory",
  note: "Ezz steel",
  source_name: "Al-Ahram Gate",
  source_url: "https://gate.ahram.org.eg/News/1.aspx",
  published_on: "2026-12-14",
  ...over,
});

const run = async () => {
  // Schema: no union-type fields (provider limit is 16)
  assert(!JSON.stringify(QUOTES_SCHEMA).includes('"null"'));

  // Cleaning
  const cleaned = sanitiseQuotes(
    {
      quotes: [
        q(),
        q({ price: 40000, published_on: "2026-12-01" }), // older duplicate: loses
        q({ material: "cement", price: 3900, low: 0, high: 0 }),
        q({ material: "sand", unit: "t" }), // wrong unit
        q({ material: "aggregate", source_url: "" }), // no source
        q({ material: "ready_mix_concrete", unit: "m3", published_on: "2026-03-01" }), // too old
        q({ material: "structural_steel", basis: "index" }), // an index is not a price
        q({ material: "made_up" }),
        q({ material: "sand", unit: "m3", price: -5 }),
      ],
    },
    eg,
    day,
  );
  assert.deepStrictEqual(cleaned.map((c) => c.material).sort(), ["cement", "rebar"]);
  const rebar = cleaned.find((c) => c.material === "rebar")!;
  assert.strictEqual(rebar.price, 41400);
  assert.strictEqual(rebar.currency, "EGP");
  assert.strictEqual(rebar.low, 39000);
  assert.strictEqual(cleaned.find((c) => c.material === "cement")!.low, undefined);

  // Regions: tracked ones kept, others become the national price
  const regional = sanitiseQuotes(
    { quotes: [q({ region: "riyadh", currency: "SAR", price: 2400 }), q({ region: "Tabuk", currency: "SAR", price: 2450 })] },
    sa,
    day,
  );
  assert.deepStrictEqual(regional.map((r) => r.region).sort(), ["", "Riyadh"]);

  // Service: store, change since previous day, suspect jump, refetch window
  const store = memoryPriceStore();
  await store.upsert({ ...rebar, day: "2026-12-10", price: 40000, fetchedAt: new Date("2026-12-10") });
  await store.upsert({ ...rebar, material: "cement", day: "2026-12-10", price: 2000, unit: "t", fetchedAt: new Date("2026-12-10") });
  let calls = 0;
  const svc = createMarketPriceService(store, async () => {
    calls += 1;
    return { quotes: [q({ published_on: today() }), q({ material: "cement", price: 3900, published_on: today() })] };
  });
  const r1 = await svc.refreshCountry("EG");
  assert.strictEqual(r1.status, "fetched");
  assert.strictEqual(r1.quotes, 2);
  const r2 = await svc.refreshCountry("EG");
  assert.strictEqual(r2.status, "skipped");
  assert.strictEqual(calls, 1);
  // forced, but the last run may still be going: skipped
  assert.strictEqual((await svc.refreshCountry("EG", true)).status, "skipped");
  await store.setLastFetch("EG", new Date(Date.now() - 3_600_000));
  await svc.refreshCountry("EG", true);
  assert.strictEqual(calls, 2);

  const latest = await svc.latest("eg");
  const lr = latest.find((p) => p.material === "rebar")!;
  assert.strictEqual(lr.price, 41400);
  assert.strictEqual(lr.changePct, 3.5);
  assert(!lr.suspect);
  const lc = latest.find((p) => p.material === "cement")!;
  assert(lc.suspect, "a 95% jump is marked for checking");

  const hist = await svc.history("EG", "rebar", 3650);
  assert.deepStrictEqual(hist.map((h) => h.price), [40000, 41400]);

  // Two refreshes at once: one model call
  let slow = 0;
  const racing = createMarketPriceService(memoryPriceStore(), async () => {
    slow += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { quotes: [q({ published_on: today() })] };
  });
  const both = await Promise.all([racing.refreshCountry("EG"), racing.refreshCountry("EG", true)]);
  assert.strictEqual(slow, 1);
  assert.deepStrictEqual(both.map((b) => b.status).sort(), ["fetched", "skipped"]);

  // A failing fetch is reported, not thrown
  const bad = createMarketPriceService(memoryPriceStore(), async () => {
    throw new Error("provider down");
  });
  const rf = await bad.refreshCountry("SA");
  assert.strictEqual(rf.status, "failed");
  assert.strictEqual((await bad.refreshCountry("XX")).status, "failed");

  console.log("All market price tests passed");
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
