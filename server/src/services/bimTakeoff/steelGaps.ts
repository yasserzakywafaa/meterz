/**
 * Elements of a DWG or BIM takeoff that have concrete but no bars, whole or on some floors: a model says
 * little about its reinforcement and bar schedules are often exported for some floors only. The steel total
 * is then partial, and the page says which elements are missing. Nothing is estimated here.
 */

import type { BoqItem } from "../../models/types/boq";
import { beamTagsOf, boqGroup, type HybridLine } from "../dwgHybrid/calculator";
import { floorOf, steelGroupOf, type RebarSchedules } from "./rebarSchedule";

export interface SteelGap {
  /** as in the BOQ: "Beams", "Suspended slabs" */
  group: string;
  /** the floors without bars; empty when the whole element has none */
  floors: string[];
  /** per cent of the element's concrete whose members have no bars (bars read from the drawings or the model) */
  withoutBars?: number;
  /** the bars that are there are links only, up to this size */
  linksUpTo?: number;
}

/** Listed by the floor their level is called after. A column or wall stands on one level and is listed under the next. */
const ON_ITS_LEVEL = ["suspended slabs", "beams", "stairs"];

export const steelGaps = ({ lines, unmeasured = [], items, schedules, used }: {
  lines: Pick<HybridLine, "type" | "tag" | "floor" | "plain" | "concrete_m3" | "steel_kg">[];
  /** slabs of a model without a readable outline: they exist, so they need bars */
  unmeasured?: { floor: string; note: string }[];
  items: BoqItem[];
  schedules?: Pick<RebarSchedules, "lines" | "links_only">;
  /** element groups (lower case) whose steel comes from the schedules */
  used?: Set<string>;
}): SteelGap[] => {
  const groups = items.map(steelGroupOf);
  // one line for all steel, or bars without an element: nobody can tell what is missing
  if (items.some((i, n) => /^t(onnes)?$/i.test(i.unit || "") && groups[n] === null) || groups.includes("other")) return [];
  const withSteel = new Set(groups);
  if (!withSteel.size) return [];

  const tags = beamTagsOf(lines as HybridLine[]);
  const concrete = new Map<string, { floors: Set<string>; m3: number; bare: number }>();
  const at = (group: string, floor: string, m3 = 0, hasBars = false) => {
    const g = concrete.get(group) ?? { floors: new Set<string>(), m3: 0, bare: 0 };
    concrete.set(group, g);
    g.floors.add(floorOf(floor));
    g.m3 += m3;
    if (!hasBars) g.bare += m3;
  };
  for (const l of lines) if (!l.plain && l.concrete_m3 > 0 && l.type !== "slab_on_grade") at(boqGroup(l, tags), l.floor, l.concrete_m3, l.steel_kg > 0);
  for (const u of unmeasured) if (/outline not readable/.test(u.note) && floorOf(u.floor)) at("Suspended slabs", u.floor);

  const gaps: SteelGap[] = [];
  for (const [group, c] of concrete) {
    const key = group.toLowerCase();
    if (!withSteel.has(key)) gaps.push({ group, floors: [] });
    else if (used?.has(key)) {
      const listed = (schedules?.lines ?? []).filter((l) => l.group.toLowerCase() === key && l.kg > 0).map((l) => l.floor);
      if (!ON_ITS_LEVEL.includes(key) || listed.includes("")) continue;
      const missing = [...c.floors].filter((x) => x && !listed.includes(x));
      if (missing.length) gaps.push({ group, floors: missing });
    } else {
      const share = Math.round((100 * c.bare) / c.m3);
      if (share >= 1) gaps.push({ group, floors: [], withoutBars: share });
    }
  }
  for (const l of schedules?.links_only ?? [])
    if (used?.has(l.group.toLowerCase())) gaps.push({ group: l.group, floors: l.floor ? [l.floor] : [], linksUpTo: l.max_dia });
  return gaps;
};

/** The BOQ says it too: an element with a gap is "(partial)", on screen, in Excel and when saved. */
export const markPartial = (items: BoqItem[], gaps: SteelGap[], summaryGroups: string[] = []): BoqItem[] => {
  const partial = new Set([...gaps.map((g) => g.group), ...summaryGroups].map((g) => g.toLowerCase()));
  return items.map((i) => (partial.has(steelGroupOf(i) ?? "") ? { ...i, description: `${i.description} (partial)` } : i));
};
