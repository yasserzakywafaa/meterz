/**
 * Shared BOQ types for project BOQ persistence and export.
 * QTO (quantity takeoff) is part of the BOQ process and nested inside boq.
 */

import type { Correction } from "../../services/pdfTakeoff/corrections";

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
  /** The rate is the public market price of this material. `assumed`: the quantity (a provisional rate) or the grade of the concrete is an assumption. */
  market?: { material: MarketRate["material"]; assumed?: "quantity" | "grade" };
  /** Optional link to project resource for rate buildup. */
  resourceId?: string;
  /** A rough weight for steel the drawings do not fully describe: shown, never added to a total or priced on its own. */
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
  /** YYYY-MM-DD */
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

/** Something the quantities leave out, said as a fact. */
export interface BoqMissing {
  of: "steel" | "concrete" | "always";
  element: string;
  what: string;
}

/** BOQ document: items plus QTO summary and metadata (all part of the BOQ process). */
export interface BoqDocument {
  items: BoqItem[];
  /** QTO summary nested inside BOQ (quantity takeoff is part of BOQ). */
  qtoSummary?: QtoSummaryEmbedded;
  processedAt?: string;
  sourceFiles?: string[];
  currency?: string;
  prices?: BoqPrices;
  /** what the takeoff could not count, for the exports */
  missing?: BoqMissing[];
  /** how certain the steel is, in one sentence */
  basis?: string;
  sections?: { code: string; title: string }[];
  /** PDF takeoff: what was corrected in the review before it was saved. */
  corrections?: Correction[];
}

export interface TenderInfoEmbedded {
  referenceId?: string;
  submissionDeadline?: string;
  discipline?: string;
}
