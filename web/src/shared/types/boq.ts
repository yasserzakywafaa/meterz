/**
 * Shared BOQ types (client) — aligned with server and DB.
 * QTO is part of the BOQ process and nested inside boq.
 */

import type { Correction } from "./steel";

export interface BoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
  rate?: number;
  amount?: number;
  /** AI-suggested SMM-compliant description (review & apply). */
  suggestedDescription?: string;
  /** The rate is the public market price of this material. `assumed`: the quantity or the grade of the concrete is an assumption. */
  market?: { material: MarketRate["material"]; assumed?: "quantity" | "grade" };
  /** Optional link to project resource for rate buildup. */
  resourceId?: string;
  /** A line for what the drawings do not fully describe: not in any total. */
  allowance?: true;
}

/** A public price as the source published it, per tonne or m³. */
export interface MarketRate {
  material: "ready_mix_concrete" | "rebar";
  price: number;
  unit: "t" | "m3";
  /** left out: a national price */
  region?: string;
  basis: string;
  note?: string;
  sourceName: string;
  sourceUrl: string;
  publishedOn: string;
  suspect?: boolean;
}

/** The market prices a BOQ was priced with. */
export interface BoqPrices {
  country: string;
  currency: string;
  rates: MarketRate[];
}

export interface QtoSummaryEmbedded {
  concrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2?: number;
  };
  steel: {
    length_m: number;
    weight_tonnes: number;
  };
}

/** Something the quantities leave out, said as a fact (English, for the Excel and PDF files). */
export interface BoqMissing {
  of: "steel" | "concrete" | "always";
  element: string;
  what: string;
}

/** BOQ document: items plus nested QTO summary and metadata. */
export interface BoqDocument {
  items: BoqItem[];
  qtoSummary?: QtoSummaryEmbedded;
  processedAt?: string;
  sourceFiles?: string[];
  currency?: string;
  prices?: BoqPrices;
  /** what the takeoff could not count, and how certain its steel is: for the exports */
  missing?: BoqMissing[];
  basis?: string;
  sections?: { code: string; title: string }[];
  /** PDF takeoff: what was corrected in the review before it was saved */
  corrections?: Correction[];
}

export interface SaveProjectBoqBody {
  boq: BoqDocument;
  tenderInfo?: {
    referenceId?: string;
    submissionDeadline?: string;
    discipline?: string;
  };
}
