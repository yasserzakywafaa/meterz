/** The allowance for steel the drawings do not fully describe, as the last line of a BOQ. */

import type { BoqItem } from "../../models/types/boq";
import type { SteelAllowance } from "../steelTakeoff";

/** Marked in the data, and in the words for a BOQ that was typed over or came back from a file. */
export const isAllowance = (i: Pick<BoqItem, "description" | "allowance">): boolean => !!i.allowance || /^allowance\b/i.test(i.description ?? "");

/** An allowance must not look exact: two figures. */
export const roughly = (v: number): number => Number(v.toPrecision(2));

const KG_PER_SHORT_TON = 907.18474;

export const withAllowance = (items: BoqItem[], allowance: SteelAllowance | null | undefined): BoqItem[] => {
  const counted = items.filter((i) => !i.allowance);
  if (!allowance?.kg) return counted;
  const tons = counted.some((i) => i.unit === "tons");
  const known = allowance.items.filter((i) => i.kg !== null);
  const without = allowance.items.length - known.length;
  const what = known.slice(0, 4).map((i) => `${i.count} × ${i.element.replace("_", " ")}, ${i.what}`).join("; ");
  return [
    ...counted,
    {
      item_no: String(counted.length + 1),
      description: "Allowance: reinforcement steel the drawings do not fully describe (not in the steel total)",
      quantity: roughly(allowance.kg / (tons ? KG_PER_SHORT_TON : 1000)),
      unit: tons ? "tons" : "tonnes",
      notes: `Rough weight from similar bars, not counted: ${what}${known.length > 4 ? "; and more" : ""}${without ? `. ${without} more kind${without === 1 ? " has" : "s have"} no weight yet` : ""}`,
      allowance: true,
    },
  ];
};
