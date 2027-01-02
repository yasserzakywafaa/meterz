/** As server/src/services/marketPrices sends them. */
export interface Material {
  id: string;
  name: string;
  spec: string;
  unit: "t" | "m3";
}
export interface Country {
  code: string;
  name: string;
  currency: string;
  regions: string[];
  sources: { name: string; url: string }[];
}
export interface Price {
  country: string;
  material: string;
  region: string;
  price: number;
  low?: number;
  high?: number;
  currency: string;
  unit: "t" | "m3";
  basis: string;
  note?: string;
  sourceName: string;
  sourceUrl: string;
  publishedOn: string;
  day: string;
  suspect?: boolean;
  changePct?: number;
  previous?: { price: number; day: string };
}
export interface ListResponse {
  countries: Country[];
  materials: Material[];
  country: string;
  lastFetch: string | null;
  lastFetchFailed?: boolean;
  prices: Price[];
}
