/**
 * What a bill of quantities says on paper, the same for Excel and PDF and for a fresh takeoff and a saved
 * project: the lines in sections, the totals with how complete they are, and what is not in them.
 */

import type { BoqItem, BoqMissing, BoqPrices } from "../../models/types/boq";
import type { SteelTakeoff } from "../steelTakeoff";
import type { SteelGap } from "../bimTakeoff/steelGaps";
import { isAllowance } from "./allowanceLine";

export interface BoqPaper {
  /** the name of the project; left out for a takeoff without one */
  project?: string;
  reference?: string;
  currency?: string;
  /** the market prices in it; left out: nobody asked for them */
  prices?: BoqPrices;
  /** the drawings or models it was measured from */
  files?: string[];
  items: BoqItem[];
  missing?: BoqMissing[];
  /** how certain the steel is, in one sentence */
  basis?: string;
  date?: Date;
}

const SECTIONS: [string, RegExp][] = [
  ["Earthworks", /backfill|excavat/i],
  ["Tie beams", /tie beam|ground beam|grade beam/i],
  ["Ground slab", /on grade|ground slab/i],
  ["Stairs", /stair/i],
  ["Parapets", /parapet/i],
  ["Columns", /column|\bpiers?\b/i],
  ["Walls", /wall/i],
  ["Foundations", /\bpiles?\b|foundation|footing|\braft\b/i],
  ["Beams", /beam/i],
  ["Slabs", /slab|drop panel/i],
];
const sectionOf = (description: string): string => SECTIONS.find(([, re]) => re.test(description))?.[0] ?? "Other work";

/** The counted lines by element. A BOQ that somebody put in another order is one list, without headings. */
export const sectionsOf = (items: BoqItem[]): { title: string; items: BoqItem[] }[] => {
  const out: { title: string; items: BoqItem[] }[] = [];
  for (const i of items.filter((x) => !isAllowance(x))) {
    const title = sectionOf(i.description ?? "");
    if (out[out.length - 1]?.title !== title) out.push({ title, items: [] });
    out[out.length - 1].items.push(i);
  }
  const whole = new Set(out.map((s) => s.title)).size === out.length && out.length > 1;
  return whole ? out : out.length ? [{ title: "", items: out.flatMap((s) => s.items) }] : [];
};

export const notCounted = (items: BoqItem[]): BoqItem[] => items.filter(isAllowance);

export const amountOf = (i: BoqItem): number | null => i.amount ?? (i.rate != null && i.quantity != null ? i.quantity * i.rate : null);

export interface BoqFigure {
  label: string;
  value: string;
  note?: string;
  money?: true;
}

const isWeight = (i: BoqItem) => /^t(onnes?|ons)?$/i.test(i.unit ?? "");
const isVolume = (i: BoqItem) => /^(m³|m3|cy|yd³)$/i.test(i.unit ?? "");
const sum = (items: BoqItem[]) => items.reduce((a, i) => a + (i.quantity || 0), 0);
export const number = (v: number, digits = 2): string => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** The figures at the top: counted steel, what is beside it, concrete and, once priced, the amount. */
export const figuresOf = ({ items, currency, prices, missing = [] }: BoqPaper): BoqFigure[] => {
  const counted = items.filter((i) => !isAllowance(i));
  const steel = counted.filter((i) => isWeight(i) && /steel|reinforc|rebar|\bbars?\b/i.test(i.description) && !/provisional/i.test(i.description));
  const concrete = counted.filter((i) => isVolume(i) && /concrete/i.test(i.description) && !/plain|blinding/i.test(i.description));
  const partial = steel.some((i) => /\(partial\)/i.test(i.description)) || missing.some((m) => m.of === "steel");
  const out: BoqFigure[] = [];
  if (steel.length) out.push({ label: "Reinforcement steel, counted", value: `${number(sum(steel))} ${steel[0].unit}`, note: partial ? "Partial, see what is missing" : undefined });
  for (const i of notCounted(items)) out.push({ label: /^assumed/i.test(i.description) ? "Steel, assumed" : "Steel, rough allowance", value: `${number(i.quantity)} ${i.unit}`, note: "Not in the counted steel" });
  if (concrete.length) out.push({ label: "Reinforced concrete", value: `${number(sum(concrete))} ${concrete[0].unit}`, note: missing.some((m) => m.of === "concrete") ? "Partial, see what is missing" : undefined });
  const amounts = counted.map(amountOf);
  if (amounts.some((a) => a)) {
    const open = amounts.filter((a) => a === null).length;
    const assumed = counted.reduce((a, i) => a + (i.market?.assumed ? amountOf(i) ?? 0 : 0), 0);
    const money = (v: number) => `${number(v)}${currency ? ` ${currency}` : ""}`;
    const note = [open ? `Partial: ${open} of ${counted.length} lines have no price` : "", assumed ? `${money(assumed)} of it is assumed` : ""].filter(Boolean).join("; ");
    out.push({ label: prices && counted.every((i) => i.market || amountOf(i) === null) ? "Materials at market prices" : "Amount", value: money(amounts.reduce<number>((a, x) => a + (x ?? 0), 0)), note: note || undefined, money: true });
  }
  return out;
};

const ELEMENT: Record<string, string> = { slab: "Slabs", beam: "Beams", tie_beam: "Tie beams", column: "Columns", wall: "Walls", footing: "Footings", stair: "Stairs", other: "Sections" };
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Said wherever the steel stands on paper. */
export const basisText = ({ unconfirmed_kg, total_kg }: { unconfirmed_kg: number; total_kg: number }): string | undefined =>
  total_kg > 0 && unconfirmed_kg > 0 ? `${unconfirmed_kg / total_kg < 0.005 ? "Less than 1" : Math.round((100 * unconfirmed_kg) / total_kg)}% of the counted steel (${number(unconfirmed_kg / 1000)} t) follows Meterz rules that are still being verified.` : undefined;

export const missingSteel = (open: { element: string; reason: string }[]): BoqMissing[] =>
  open.map((o) => ({ of: "steel", element: ELEMENT[o.element] ?? o.element, what: sentence(o.reason.replace(/; compare them with the plans$/, "")) }));

/** What the quantities leave out, as plain statements: nothing here asks the reader for anything. */
export const missingFrom = ({ steel, steelGaps = [] }: { steel?: SteelTakeoff & { concreteMissing?: { element: string; count: number; of: number; reason: string }[] } | null; steelGaps?: SteelGap[] }): BoqMissing[] => [
  ...missingSteel(steel?.open ?? []),
  ...steelGaps.map((g): BoqMissing => ({
    of: "steel",
    element: g.group,
    what: [
      g.linksUpTo ? `Only links up to Ø${g.linksUpTo} are in the files, no main bars` : g.withoutBars ? `No bars found for ${g.withoutBars}% of the concrete` : "No bars found in the files",
      g.floors.length ? `: ${g.floors.join(", ")}` : "",
    ].join(""),
  })),
  ...(steel?.concreteMissing ?? []).map((m): BoqMissing => ({ of: "concrete", element: ELEMENT[m.element] ?? m.element, what: `${m.count} of ${m.of} could not be measured: ${m.reason}` })),
  ...(steel?.notIncluded.length ? [{ of: "always" as const, element: "Never included", what: sentence(`${steel.notIncluded.join(", ")}`) }] : []),
];

/** Sent back by the web app with a BOQ that has no drafts; anything else in it is dropped. */
export const readMissing = (raw: unknown): BoqMissing[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((m) => m && typeof m.element === "string" && typeof m.what === "string" && ["steel", "concrete", "always"].includes(m.of))
    .slice(0, 100)
    .map((m) => ({ of: m.of, element: m.element.slice(0, 200), what: m.what.slice(0, 1000) }));
