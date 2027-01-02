import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BoqItem } from "../../../models/types/boq";
import type { Project } from "../../../models/types/project";
import { createMarketPriceService, type MarketPrice, memoryPriceStore, setMarketPrices, today } from "../../marketPrices/MarketPriceService";
import { withProjectPrices } from "../../BoqPricingService";
import { getFinancialSummary } from "../../FinancialAdvisorService";
import { figuresOf } from "../boqDocument";
import { buildBoqPdf } from "../boqPdf";
import { countryFrom, materialOf, priceBoq, priceText, ratesFrom } from "../marketRates";
import { buildTakeoffWorkbook } from "../takeoffWorkbook";

const ago = (days: number) => today(new Date(Date.now() - days * 86_400_000));
const quote = (material: MarketPrice["material"], price: number, more: Partial<MarketPrice> = {}): MarketPrice => ({
  country: "EG", material, region: "", price, currency: "EGP", unit: material === "rebar" ? "t" : "m3", basis: "factory", sourceName: "Paper", sourceUrl: "https://paper.example/steel",
  publishedOn: ago(3), day: today(), fetchedAt: new Date(), ...more,
});
const line = (description: string, quantity: number, unit: string, more: Partial<BoqItem> = {}): BoqItem => ({ item_no: "1", description, quantity, unit, notes: "", ...more });
const BOQ = [
  line("Excavation for foundations", 178.6, "m³"),
  line("Plain concrete blinding 100 mm under foundations", 12.48, "m³"),
  line("Reinforced concrete in columns", 10, "m³"),
  line("Formwork to columns", 50, "m²"),
  line("Reinforcement steel: beams (partial)", 2, "tonnes"),
  line("Reinforcement in columns — PROVISIONAL", 1, "tonnes"),
  line("Allowance: reinforcement steel the drawings do not fully describe", 0.5, "tonnes", { allowance: true }),
];

beforeAll(async () => {
  const store = memoryPriceStore();
  await store.upsert(quote("rebar", 40000));
  await store.upsert(quote("ready_mix_concrete", 2500, { basis: "delivered", sourceName: "Mixer" }));
  await store.upsert(quote("rebar", 2400, { country: "SA", currency: "SAR", region: "Jeddah" }));
  await store.upsert(quote("rebar", 2500, { country: "SA", currency: "SAR", region: "Riyadh" }));
  await store.upsert(quote("rebar", 700, { country: "GB", currency: "GBP", publishedOn: ago(200) }));
  setMarketPrices(createMarketPriceService(store, async () => ({})));
});
afterAll(() => setMarketPrices(undefined));

describe("market prices in a BOQ", () => {
  it("prices concrete and steel, marks what is assumed and leaves the rest without a rate", async () => {
    const { items, prices } = await priceBoq(BOQ, "EG");
    expect(items.map((i) => [i.rate, i.amount, i.market?.assumed])).toEqual([
      [undefined, undefined, undefined],
      [2500, 31200, "grade"],
      [2500, 25000, undefined],
      [undefined, undefined, undefined],
      [40000, 80000, undefined],
      [40000, 40000, "quantity"],
      [undefined, undefined, undefined],
    ]);
    // only the prices are added
    expect(items.map((i) => i.quantity)).toEqual(BOQ.map((i) => i.quantity));
    expect(prices).toMatchObject({ country: "EG", currency: "EGP", rates: [{ material: "ready_mix_concrete", sourceName: "Mixer", publishedOn: ago(3) }, { material: "rebar", price: 40000 }] });
    expect(items.map(priceText)).toEqual([
      "Not priced: no market price for this work", "Assumed: market price of structural concrete", "Market price", "Not priced: no market price for this work",
      "Market price", "Market price; the quantity is assumed", "Not priced: not a counted quantity",
    ]);
  });

  it("converts imperial units and knows what is not concrete work", () => {
    expect(materialOf({ description: "Reinforced concrete in beams", unit: "CY" })!.perUnit).toBeCloseTo(0.76455, 4);
    expect(materialOf({ description: "Reinforcement steel: beams", unit: "tons" })!.perUnit).toBeCloseTo(0.90718, 4);
    for (const [description, unit] of [["Reinforced concrete: slab on grade, 100 mm thick", "m²"], ["Structural steel columns", "tonnes"], ["Backfill around concrete foundations", "m³"]]) expect(materialOf({ description, unit })).toBeNull();
  });

  it("keeps rates of the user, and does not add up two currencies", async () => {
    const own = line("Reinforcement steel: slabs", 3, "tonnes", { rate: 41000, amount: 123000 });
    const { items } = await priceBoq([own, BOQ[2]], "EG", "EGP");
    expect(items[0]).toEqual(own);
    expect(priceText(items[0])).toBe("Own rate");
    expect(await priceBoq([own, BOQ[2]], "EG", "USD")).toEqual({ items: [own, BOQ[2]], prices: null, otherCurrency: "USD" });
  });

  it("replaces its own earlier rates, and takes them out when a price is gone", async () => {
    const { items } = await priceBoq([line("Reinforcement steel: slabs", 1, "tonnes", { rate: 1, amount: 1, market: { material: "rebar" } })], "SA");
    expect(items[0]).toMatchObject({ rate: 2500, amount: 2500 });
    expect((await priceBoq(items, "GB")).items[0]).not.toHaveProperty("rate");
  });

  it("takes the region listed first, and no price that is old or in another currency", async () => {
    expect((await priceBoq([], "SA")).prices!.rates).toMatchObject([{ region: "Riyadh", price: 2500 }]);
    expect((await priceBoq([], "GB")).prices!.rates).toEqual([]);
    expect(ratesFrom([quote("rebar", 900, { currency: "USD" })], "EG")!.rates).toEqual([]);
    expect((await priceBoq(BOQ, "XX")).prices).toBeNull();
  });

  it("says in both files what is priced, from where and when, and that the amount is partial", async () => {
    const { items, prices } = await priceBoq(BOQ, "EG");
    const paper = { items, prices: prices!, currency: "EGP" };
    expect(figuresOf(paper).at(-1)).toEqual({ money: true, label: "Materials at market prices", value: "176,200.00 EGP", note: "Partial: 2 of 6 lines have no price; 71,200.00 EGP of it is assumed" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildTakeoffWorkbook(paper)) as unknown as ArrayBuffer);
    const rows: string[] = [];
    wb.getWorksheet("BOQ")!.eachRow((r) => rows.push((r.values as unknown[]).map((v) => (v && typeof v === "object" ? JSON.stringify(v) : v)).join("|")));
    const text = rows.join("\n");
    expect(text).toContain("Market price; the quantity is assumed");
    expect(text).toMatch(new RegExp(`Reinforcing steel.*40000.*paper\\.example.*published ${ago(3)}`));
    expect(text).toContain("Labour, plant, waste and overheads are not in them");
    expect((await buildBoqPdf(paper)).subarray(0, 4).toString()).toBe("%PDF");
    // never asked for prices: as before
    expect(figuresOf({ items: BOQ }).some((f) => /Amount|market/.test(f.label))).toBe(false);
  });

  it("prices a saved project by its country, once, and calls its total partial", async () => {
    const project = (more: object = {}) => ({ settings: { location: { country: "Ägypten" }, budget: 1e6 }, boq: { items: BOQ, ...more } }) as unknown as Project;
    const priced = await withProjectPrices(project());
    expect(priced.boq).toMatchObject({ currency: "EGP", prices: { country: "EG" } });
    expect(getFinancialSummary(priced)).toMatchObject({ total: 176200, unpriced: 2 });
    const before = project({ prices: { country: "EG", currency: "EGP", rates: [] } });
    expect(await withProjectPrices(before)).toBe(before);
    expect(["مصر", "Egypt", "egypte", "UK", "Atlantis"].map(countryFrom)).toEqual(["EG", "EG", "EG", "GB", undefined]);
  });
});

it("never says that 0% of the steel rests on rules being verified when some does", async () => {
  const { basisText } = await import("../boqDocument");
  expect(basisText({ total_kg: 47_600, unconfirmed_kg: 15 } as Parameters<typeof basisText>[0])).toMatch(/^Less than 1% of the counted steel/);
});
