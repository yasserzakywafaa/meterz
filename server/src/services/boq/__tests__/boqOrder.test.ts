import { describe, expect, it } from "vitest";
import type { BoqItem } from "../../../models/types/boq";
import { aggregateResults, type FileResult } from "../../QtoService";
import { orderBoq, roundSteelToTotal, roundToTotal } from "../boqOrder";

const item = (description: string, quantity = 1, unit = "m³"): BoqItem => ({ item_no: "", description, quantity, unit, notes: "" });
const order = (...names: string[]) => orderBoq(names.map((n) => item(n))).map((i) => i.description);
const sum = (v: number[]) => Number(v.reduce((a, x) => a + x, 0).toFixed(6));

describe("BOQ order", () => {
  it("goes by element from the ground up, and by trade inside an element", () => {
    const wanted = [
      "Excavation for foundations",
      "Backfill around foundations with excavated material",
      "Plain concrete blinding 100 mm under foundations",
      "Reinforced concrete in foundations",
      "Formwork to foundations (sides)",
      "Reinforcement steel: footings",
      "Plain concrete (blinding) under tie beams",
      "Reinforced concrete: tie beams",
      "Reinforcement steel: tie beams (partial)",
      "Reinforced concrete: slab on grade, 120 mm thick",
      "Reinforced concrete in columns",
      "Formwork to columns",
      "Reinforcement steel: columns (partial)",
      "Reinforced concrete in walls",
      "Reinforced concrete in beams",
      "Formwork to beams (sides and soffits)",
      "Reinforcement steel: beams (partial)",
      "Reinforced concrete in slabs",
      "Formwork to slabs (soffits and edges)",
      "Reinforcement in slabs — PROVISIONAL",
      "Reinforced concrete: stairs",
      "Reinforced concrete: parapet walls",
      "Something else",
    ];
    expect(order(...[...wanted].reverse())).toEqual(wanted);
  });
  it("keeps the order of items that rank the same, and numbers them 1, 2, 3", () => {
    const r = orderBoq([item("Slabs, first floor"), item("Slabs, roof"), item("Columns")]);
    expect(r.map((i) => `${i.item_no} ${i.description}`)).toEqual(["1 Columns", "2 Slabs, first floor", "3 Slabs, roof"]);
  });
});

describe("rounding to a total", () => {
  it("makes the parts add up to the rounded total", () => {
    const values = [4.039, 0.58, 2.705, 8.358, 2.276];
    expect(roundToTotal(values, 17.96)).toEqual([4.04, 0.58, 2.7, 8.36, 2.28]);
    expect(sum(roundToTotal(values, 17.96))).toBe(17.96);
  });
  it("never moves a part by a whole unit", () => {
    for (let n = 1; n < 40; n++) {
      const values = Array.from({ length: n }, (_, i) => ((i * 7919 + n * 104729) % 100003) / 1000);
      const total = Math.round(values.reduce((a, v) => a + v, 0) * 100) / 100;
      const parts = roundToTotal(values, total);
      expect(sum(parts)).toBe(total);
      parts.forEach((p, i) => expect(Math.abs(p - values[i])).toBeLessThan(0.01));
    }
  });
  it("does not hide a real difference", () => expect(roundToTotal([1.004, 2.004], 9)).toEqual([1, 2]));
  it("leaves provisional rates and other units out of the steel total", () => {
    const items = [item("Reinforcement steel: slabs", 1.005, "tonnes"), item("Reinforcement steel: beams", 1.005, "tonnes"), item("Reinforcement in walls — PROVISIONAL", 3.333, "tonnes"), item("Concrete", 5.126)];
    expect(roundSteelToTotal(items, 2.01).map((i) => i.quantity)).toEqual([1.01, 1, 3.33, 5.13]);
  });
});

it("a set of files: the steel lines of the BOQ add up to the steel total", () => {
  const file = (fileName: string, steel: [string, number][]): FileResult => ({
    fileName,
    qtoResult: {
      success: true,
      qto: { summary: { concrete: { volume_m3: 0, weight_tonnes: 0 }, steel: { length_m: 0, weight_tonnes: steel.reduce((a, [, t]) => a + t, 0) } } },
      boq: { items: steel.map(([d, t]) => item(`Reinforcement steel: ${d}`, t, "tonnes")) },
    },
  });
  const r = aggregateResults([file("a", [["tie beams", 4.039], ["footings", 0.58], ["columns", 2.705]]), file("b", [["slabs", 8.358], ["beams", 2.276]]), file("c", [])], {});
  expect(r.totalSteel.weight_tonnes).toBe(17.96);
  expect(sum(r.mergedBoq.items.map((i) => i.quantity!))).toBe(17.96);
  expect(r.mergedBoq.items.map((i) => i.description.split(": ")[1])).toEqual(["footings", "tie beams", "columns", "beams", "slabs"]);
});
