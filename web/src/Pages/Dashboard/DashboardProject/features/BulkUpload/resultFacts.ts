/** What a result needs said about it so that nobody misreads it. Pure functions, no React. */

import type { AggregatedBoqResult, FileResult, QtoConfidenceMeta } from "src/shared/types/bulkUpload";
import type { PdfElementType, PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import type { SteelTakeoff, SteelTable } from "src/shared/types/steel";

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
const STEEL_GROUP: Record<string, ConcreteElement | undefined> = { slab: "Slabs", beam: "Beams", column: "Columns", footing: "Foundations", stair: "Stairs" };

/** What the concrete figure leaves out, from what the takeoff already knows; `low`: its confidence level is low. Null for a figure nothing is known against. */
export const concreteState = (result: Pick<AggregatedBoqResult, "hybrid" | "steel">, block?: PdfTakeoffBlock | null, low = false): ConcreteState | null => {
  const missing = new Set<ConcreteElement>();
  let unread = result.hybrid?.missing.length ?? 0;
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
  const partial = missing.size > 0 || unread > 0;
  return partial || low ? { partial, missing: ORDER.filter((g) => missing.has(g)), unread, low } : null;
};

// ---- decisions --------------------------------------------------------------------------------------

/** The decisions by kind. bars + sections are the kinds in the "partial" label; the rules are in the total. */
export const decisionCounts = (steel: Pick<SteelTakeoff, "decisions">) => {
  const of = (kind: string) => steel.decisions.filter((d) => d.kind === kind).length;
  return { all: steel.decisions.length, bars: of("open"), sections: of("sections"), rules: of("rule") };
};

/** The total in the parts it rests on, which add up to it; empty parts are left out. Null for a result without them. */
export const basisRows = ({ basis_kg: b }: Pick<SteelTakeoff, "basis_kg">) =>
  b
    ? (["printed", "measured", "printed_unconfirmed", "measured_unconfirmed"] as const).filter((k) => b[k] > 0).map((key) => ({ key, kg: b[key] }))
    : null;
