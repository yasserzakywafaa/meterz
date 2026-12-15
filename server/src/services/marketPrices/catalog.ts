/**
 * What the market-prices page tracks: materials (one canonical unit each, so countries compare)
 * and countries (currency, regions, preferred public sources).
 *
 * Sources are hints for the web-browsing model, not scrapers: it searches the web itself and
 * must return the page each price was read from. Preferred sources go first because they publish
 * dated prices regularly; a price from any other public page is accepted when it is dated.
 */

export type MaterialId =
  | "rebar"
  | "structural_steel"
  | "cement"
  | "ready_mix_concrete"
  | "sand"
  | "aggregate";

export interface Material {
  id: MaterialId;
  name: string;
  /** What exactly is priced, so the model returns comparable figures. */
  spec: string;
  /** Canonical unit every price is converted to. */
  unit: "t" | "m3";
}

export const MATERIALS: Material[] = [
  { id: "rebar", name: "Reinforcing steel (rebar)", spec: "deformed high-yield rebar, 10-32 mm, per tonne", unit: "t" },
  { id: "structural_steel", name: "Structural steel", spec: "hot-rolled sections or beams (I/H), per tonne", unit: "t" },
  { id: "cement", name: "Cement", spec: "ordinary Portland cement (CEM I 42.5 or local equivalent), per tonne", unit: "t" },
  {
    id: "ready_mix_concrete",
    name: "Ready-mix concrete",
    spec: "ready-mixed concrete about C25/30 to C30/37 (or 4000 psi), delivered, per cubic metre",
    unit: "m3",
  },
  { id: "sand", name: "Sand", spec: "building or concreting sand, per cubic metre", unit: "m3" },
  { id: "aggregate", name: "Aggregate", spec: "crushed stone / gravel 10-20 mm for concrete, per cubic metre", unit: "m3" },
];

export interface PriceSource {
  name: string;
  url: string;
}

export interface Country {
  code: string;
  name: string;
  currency: string;
  /** Regions priced separately when sources quote them (empty: national price only). */
  regions: string[];
  /** Language to search in besides English. */
  language?: string;
  sources: PriceSource[];
}

const GULF_STEEL: PriceSource[] = [
  { name: "SteelOrbis (Middle East longs)", url: "https://www.steelorbis.com/steel-prices/steel-prices-market-analyses/longs-and-billet/middle-east" },
  { name: "SMM metal news", url: "https://news.metal.com/" },
  { name: "Mysteel", url: "https://www.mysteel.net/" },
];

export const COUNTRIES: Country[] = [
  {
    code: "EG",
    name: "Egypt",
    currency: "EGP",
    regions: [],
    language: "Arabic",
    sources: [
      { name: "Al-Ahram Gate (daily building materials prices)", url: "https://gate.ahram.org.eg/" },
      { name: "Sada El Balad", url: "https://www.elbalad.news/" },
    ],
  },
  {
    code: "SA",
    name: "Saudi Arabia",
    currency: "SAR",
    regions: ["Riyadh", "Jeddah", "Dammam"],
    language: "Arabic",
    sources: [
      { name: "GASTAT building materials prices", url: "https://www.stats.gov.sa/en" },
      ...GULF_STEEL,
    ],
  },
  { code: "AE", name: "United Arab Emirates", currency: "AED", regions: ["Dubai", "Abu Dhabi"], language: "Arabic", sources: GULF_STEEL },
  { code: "QA", name: "Qatar", currency: "QAR", regions: [], language: "Arabic", sources: GULF_STEEL },
  { code: "KW", name: "Kuwait", currency: "KWD", regions: [], language: "Arabic", sources: GULF_STEEL },
  { code: "OM", name: "Oman", currency: "OMR", regions: [], language: "Arabic", sources: GULF_STEEL },
  { code: "BH", name: "Bahrain", currency: "BHD", regions: [], language: "Arabic", sources: GULF_STEEL },
  { code: "JO", name: "Jordan", currency: "JOD", regions: [], language: "Arabic", sources: [] },
  {
    code: "GB",
    name: "United Kingdom",
    currency: "GBP",
    regions: [],
    sources: [
      {
        name: "DBT building materials and components statistics",
        url: "https://www.gov.uk/government/collections/building-materials-and-components-monthly-statistics-2012",
      },
    ],
  },
  { code: "DE", name: "Germany", currency: "EUR", regions: [], language: "German", sources: [{ name: "Destatis", url: "https://www.destatis.de/" }] },
  { code: "FR", name: "France", currency: "EUR", regions: [], language: "French", sources: [{ name: "INSEE", url: "https://www.insee.fr/" }] },
  { code: "US", name: "United States", currency: "USD", regions: [], sources: [{ name: "BLS producer price indexes", url: "https://www.bls.gov/ppi/" }] },
];

export const countryByCode = (code: string): Country | undefined =>
  COUNTRIES.find((c) => c.code === code.toUpperCase());
