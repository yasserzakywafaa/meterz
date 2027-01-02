/**
 * The steel that is not in the counted total, as the last lines of a BOQ: first what rules awaiting
 * confirmation give (assumed), then the allowance for what the drawings do not fully describe. Both
 * are marked as `allowance`, so nothing prices them, compares them or adds them to a total.
 */

import type { BoqItem } from "../../models/types/boq";
import type { SteelAllowance, SteelAssumedItem } from "../steelTakeoff";

/** Marked in the data, and in the words for a BOQ that was typed over or came back from a file. */
export const isAllowance = (i: Pick<BoqItem, "description" | "allowance">): boolean => !!i.allowance || /^(allowance|assumed)\b/i.test(i.description ?? "");

/** An allowance must not look exact: two figures. */
export const roughly = (v: number): number => Number(v.toPrecision(2));

const KG_PER_SHORT_TON = 907.18474;

export const withAllowance = (items: BoqItem[], allowance: SteelAllowance | null | undefined, assumed: SteelAssumedItem[] = []): BoqItem[] => {
  const counted = items.filter((i) => !i.allowance);
  const tons = counted.some((i) => i.unit === "tons");
  const weight = (kg: number) => kg / (tons ? KG_PER_SHORT_TON : 1000);
  const unit = tons ? "tons" : "tonnes";
  const lines: Omit<BoqItem, "item_no">[] = [];
  const assumedKg = assumed.reduce((a, i) => a + i.kg, 0);
  if (assumedKg > 0) {
    const rules = new Set(assumed.map((i) => i.rule)).size;
    lines.push({
      description: "Assumed: reinforcement steel by Meterz rules still being verified (not in the steel total)",
      quantity: Math.round(weight(assumedKg) * 100) / 100,
      unit,
      notes: `${rules} rule${rules === 1 ? " fills" : "s fill"} what the drawings leave out`,
      allowance: true,
    });
  }
  lines.push(...allowanceLine(allowance, weight, unit));
  return [...counted, ...lines.map((l, i) => ({ item_no: String(counted.length + 1 + i), ...l }))];
};

const allowanceLine = (allowance: SteelAllowance | null | undefined, weight: (kg: number) => number, unit: string): Omit<BoqItem, "item_no">[] => {
  if (!allowance?.kg) return [];
  const known = allowance.items.filter((i) => i.kg !== null);
  const without = allowance.items.length - known.length;
  return [
    {
      description: "Allowance: reinforcement steel the drawings do not fully describe (not in the steel total)",
      quantity: roughly(weight(allowance.kg)),
      unit,
      notes: `Rough weight of ${known.length} kind${known.length === 1 ? "" : "s"} of bars${without ? `; ${without} more without a weight` : ""}`,
      allowance: true,
    },
  ];
};
