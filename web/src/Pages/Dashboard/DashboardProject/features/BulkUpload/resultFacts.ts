/** What a result needs said about it so that nobody misreads it. Pure functions, no React. */

import type { AggregatedBoqResult, FileResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import type { PdfElementType, PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import type { BoqItem, BoqMissing } from "src/shared/types/boq";
import type { SteelTakeoff, SteelTable } from "src/shared/types/steel";
import { roundToTotal } from "src/shared/utils/roundToTotal";

// ---- steel ----------------------------------------------------------------------------------------

/** A rough weight must not look exact: two figures. As on the server (boq/allowanceLine.ts). */
export const roughly = (v: number): number => Number(v.toPrecision(2));
/** Decimals a rough weight needs to show its two figures. */
export const roughDigits = (v: number): number => (roughly(v) >= 10 ? 0 : roughly(v) >= 1 ? 1 : 2);

const TONNES: Record<string, number> = { t: 1, tonnes: 1, tons: 0.90718474 };

/**
 * The steel lines of the BOQ, in tonnes. The counted ones add up to the steel total. A provisional rate
 * stands in the BOQ but not in the total (share null); the allowance is no steel line at all.
 */
export const steelRows = ({ mergedBoq, totalSteel }: Pick<AggregatedBoqResult, "mergedBoq" | "totalSteel">): { item: BoqItem; t: number; share: number | null }[] => {
  const rows = (mergedBoq?.items ?? [])
    .filter((i) => !i.allowance && i.quantity > 0 && TONNES[(i.unit ?? "").toLowerCase()])
    .map((item) => ({ item, t: item.quantity * TONNES[item.unit.toLowerCase()], counted: !/provisional/i.test(item.description) }));
  const counted = rows.filter((r) => r.counted);
  const total = totalSteel.weight_tonnes;
  const t = roundToTotal(counted.map((r) => r.t), total);
  const share = roundToTotal(counted.map((r) => (total ? (r.t / total) * 100 : 0)), 100, 0);
  return rows.map((r) => {
    const i = counted.indexOf(r);
    return { item: r.item, t: i < 0 ? r.t : t[i], share: i < 0 ? null : share[i] };
  });
};

/** The counted steel to the hundredth of a kilogram, where it was calculated bar by bar. Null where only the rounded tonnes are known. */
export const countedKg = ({ totalSteel, steel, rebarSchedules }: Pick<AggregatedBoqResult, "totalSteel" | "steel" | "rebarSchedules">): number | null =>
  // the total may also hold steel from elsewhere: then neither is the whole of it
  [steel?.total_kg, rebarSchedules?.total_kg].find((kg) => !!kg && Math.abs(kg / 1000 - totalSteel.weight_tonnes) < 0.006) ?? null;

/** A schedule's own file: rows of other elements in it are listed as "file.xlsx › Core walls". */
export const scheduleFile = (name: string) => name.split(" › ")[0];

/** Files of a takeoff that were read: drawings and models, and the bar schedules beside them. */
export const filesRead = ({ fileResults, metadata, rebarSchedules }: Pick<AggregatedBoqResult, "fileResults" | "metadata" | "rebarSchedules">) =>
  (fileResults.filter((f) => f.qtoResult.success).length || metadata.filesProcessed) + new Set((rebarSchedules?.schedules ?? []).map((s) => scheduleFile(s.file))).size;

/** Summary schedules that say clearly more than the detailed ones: bars are missing from the total. As on the server (rebarSchedule.ts). */
export const summaryGaps = ({ rebarSchedules }: Pick<AggregatedBoqResult, "rebarSchedules">) =>
  (rebarSchedules?.checks ?? []).filter((c) => c.summary_kg - c.detail_kg > Math.max(50, 0.01 * c.summary_kg));

/** Whether steel is known to be missing from the total: open or assumed bars of a PDF, or elements without bars in a model or DWG. */
export const steelPartial = (result: Pick<AggregatedBoqResult, "steel" | "steelGaps" | "rebarSchedules">): boolean =>
  !!result.steel?.partial || !!result.steelGaps?.length || summaryGaps(result).length > 0;

/** Parts of the drawings the AI did not read because one takeoff has a limit. */
export const notRead = ({ limited, hybrid }: Pick<AggregatedBoqResult, "limited" | "hybrid">): number =>
  (limited ? limited.sheets + limited.plans : 0) + (hybrid?.viewsSkipped ?? 0);

/** The pages they are on: "plans.pdf 4, 7"; the name only when there are several files. */
export const notReadWhere = ({ limited, fileResults }: Pick<AggregatedBoqResult, "limited" | "fileResults">): string =>
  [...new Set((limited?.where ?? []).map((w) => w.fileName))]
    .map((name) => `${fileResults.length > 1 ? `${name}: ` : ""}${limited!.where!.filter((w) => w.fileName === name).map((w) => w.page).join(", ")}`)
    .join("; ");

/** Steel the BOQ carries at a rate per m³ because its bars were not read, in tonnes. Never in the counted steel. */
export const provisionalT = (result: Pick<AggregatedBoqResult, "mergedBoq" | "totalSteel">): number => steelRows(result).reduce((a, r) => a + (r.share === null ? r.t : 0), 0);

// ---- files ----------------------------------------------------------------------------------------

/** "tables": no quantities of its own, but schedules or sections the other sheets are read with. */
export type FileRole =
  | { role: "quantities" | "nothing" | "failed" }
  | { role: "tables"; schedules: SteelTable[]; sections: number };

export const fileRole = (file: FileResult, steel?: Pick<SteelTakeoff, "sheets"> | null): FileRole => {
  if (!file.qtoResult.success) return { role: "failed" };
  const { concrete, steel: bars } = file.qtoResult.qto.summary;
  if (concrete.volume_m3 > 0 || bars.weight_tonnes > 0) return { role: "quantities" };
  const gives = steel?.sheets.find((s) => s.fileName === file.fileName);
  return gives?.schedules?.length || gives?.sections ? { role: "tables", schedules: gives.schedules ?? [], sections: gives.sections ?? 0 } : { role: "nothing" };
};

// ---- shapes on top of each other --------------------------------------------------------------------

export interface OverlapSheet {
  fileName: string;
  page: number;
  view: string | null;
  count: number;
  /** pairs of marks as printed, each once with how often */
  marks: { text: string; count: number }[];
  /** places where a shape has no mark */
  unmarked: number;
}
export interface OverlapGroup {
  types: [PdfElementType, PdfElementType];
  count: number;
  sheets: OverlapSheet[];
}

/** By the two elements, then by plan; the most places first. */
export const groupOverlaps = (files: { fileName: string; meta: QtoConfidenceMeta }[]): OverlapGroup[] => {
  const groups = new Map<string, OverlapGroup>();
  for (const { fileName, meta } of files)
    for (const o of meta.overlaps ?? []) {
      const key = o.types.join();
      const g = groups.get(key) ?? { types: o.types, count: 0, sheets: [] };
      groups.set(key, g);
      g.count++;
      let s = g.sheets.find((x) => x.fileName === fileName && x.page === o.page && x.view === o.view);
      if (!s) g.sheets.push((s = { fileName, page: o.page, view: o.view, count: 0, marks: [], unmarked: 0 }));
      s.count++;
      const [a, b] = o.marks;
      if (!a || !b) {
        s.unmarked++;
        continue;
      }
      const text = `${a} / ${b}`;
      const known = s.marks.find((m) => m.text === text);
      if (known) known.count++;
      else s.marks.push({ text, count: 1 });
    }
  const most = <T extends { count: number }>(list: T[]) => list.sort((a, b) => b.count - a.count);
  return most([...groups.values()].map((g) => ({ ...g, sheets: most(g.sheets) })));
};

// ---- concrete -------------------------------------------------------------------------------------

export type ConcreteElement = "Slabs" | "Beams" | "Columns" | "Walls" | "Foundations" | "Stairs";
export interface ConcreteState {
  /** something of it is known to be missing from the figure */
  partial: boolean;
  /** elements that are missing, or some of them */
  missing: ConcreteElement[];
  /** shapes the AI saw but could not outline, and things not found in the drawings */
  unread: number;
  /** the confidence level of the takeoff is low */
  low: boolean;
}

const GROUP: Partial<Record<PdfElementType, ConcreteElement>> = {
  slab: "Slabs", beam: "Beams", column: "Columns", wall: "Walls", foundation: "Foundations", footing: "Foundations", raft: "Foundations", pile: "Foundations",
};
const ORDER: ConcreteElement[] = ["Foundations", "Columns", "Walls", "Beams", "Slabs", "Stairs"];
/** Steel was read for it, so there is concrete too. Tie beams are left out: they may be drawn as beams or as foundations. */
const STEEL_GROUP: Record<string, ConcreteElement | undefined> = { slab: "Slabs", beam: "Beams", column: "Columns", wall: "Walls", footing: "Foundations", stair: "Stairs" };

/** What the concrete figure leaves out, from what the takeoff already knows; `low`: its confidence level is low. Null for a figure nothing is known against. */
export const concreteState = (result: Pick<AggregatedBoqResult, "hybrid" | "steel" | "limited" | "bim">, block?: PdfTakeoffBlock | null, low = false): ConcreteState | null => {
  const missing = new Set<ConcreteElement>();
  let unread = (result.hybrid?.missing.length ?? 0) + notRead(result);
  if (block) {
    const volume = new Map<ConcreteElement, number>();
    for (const f of block.files) {
      const ticked = new Set(f.draft.pages.flatMap((p) => p.elements.filter((e) => e.include).map((e) => `${p.pageIndex}#${e.polygonId}`)));
      for (const e of f.elements) {
        const group = GROUP[e.elementType];
        if (!group) continue;
        if (e.needs && ticked.has(`${e.pageIndex}#${e.polygonId}`)) missing.add(group);
        else if (e.included) volume.set(group, (volume.get(group) ?? 0) + e.volumeM3);
      }
      unread += f.draft.pages.reduce((n, p) => n + p.warnings.filter((w) => /^Not outlined, add by hand/i.test(w)).length, 0);
    }
    for (const { element } of result.steel?.lines ?? []) {
      const group = STEEL_GROUP[element];
      if (group && !volume.get(group)) missing.add(group);
    }
  }
  for (const { element } of result.steel?.concreteMissing ?? []) {
    const group = element === "tie_beam" ? "Foundations" : STEEL_GROUP[element];
    if (group) missing.add(group);
  }
  // slabs of a model whose outline its file does not give: not in the figure
  if (!result.hybrid && result.bim?.some((m) => m.excluded.some((e) => /outline not readable/.test(e.note)))) missing.add("Slabs");
  const partial = missing.size > 0 || unread > 0;
  return partial || low ? { partial, missing: ORDER.filter((g) => missing.has(g)), unread, low } : null;
};

/** All that the quantities leave out, for the Excel and PDF files and for a saved BOQ. In English, as these files are. */
export const missingOf = (result: AggregatedBoqResult, block?: PdfTakeoffBlock | null): BoqMissing[] => {
  const known = result.missing ?? [];
  const state = concreteState(result, block);
  const named = new Set(known.filter((m) => m.of === "concrete").map((m) => m.element));
  const concrete = (state?.missing ?? [])
    .filter((g) => !named.has(g) && !(g === "Foundations" && named.has("Footings")))
    .map((element): BoqMissing => ({ of: "concrete", element, what: "Missing or incomplete in the figure" }));
  const unread = state && state.unread > (result.hybrid?.missing.length ?? 0) ? [{ of: "concrete" as const, element: "Parts of the drawings", what: `${state.unread} not read` }] : [];
  const always = known.filter((m) => m.of === "always");
  return [...known.filter((m) => m.of !== "always"), ...concrete, ...unread, ...always];
};

// ---- what the total rests on ----------------------------------------------------------------------

/** The total in the parts it rests on, which add up to it; empty parts are left out. Null for a result without them. */
export const basisRows = ({ basis_kg: b }: Pick<SteelTakeoff, "basis_kg">) =>
  b
    ? (["printed", "measured", "printed_unconfirmed", "measured_unconfirmed"] as const).filter((k) => b[k] > 0).map((key) => ({ key, kg: b[key] }))
    : null;

/** How many of the counted elements the software measured from the plans and schedules, without AI. */
export const byCode = (block: PdfTakeoffBlock): { code: number; all: number } => {
  const counted = block.files.flatMap((f) => f.elements.filter((e) => e.included && e.volumeM3 > 0));
  const n = (rows: typeof counted) => rows.reduce((a, e) => a + (e.count ?? 1), 0);
  return { code: n(counted.filter((e) => e.byCode)), all: n(counted) };
};
