import { describe, expect, it } from "vitest";
import type { BoqItem } from "../../models/types/boq";
import { scheduleCoverage, summaryGaps, type RebarSchedules } from "./rebarSchedule";
import { markPartial, steelGaps } from "./steelGaps";

const line = (type: string, floor: string, concrete_m3: number, steel_kg = 0, tag = "") => ({ type, tag, floor, plain: false, concrete_m3, steel_kg }) as never;
const steel = (group: string, quantity = 1): BoqItem => ({ item_no: "1", description: `Reinforcement steel: ${group}`, quantity, unit: "tonnes", notes: "" });
const listed = (group: string, floor: string, kg = 1000) => ({ group, floor, kg, by_dia: {}, files: [] });

describe("elements without bars", () => {
  it("names elements without any bars, and how much of the others has none", () => {
    const gaps = steelGaps({ lines: [line("raft", "RAFT", 100), line("column", "GF", 30, 900), line("column", "1F", 10), line("slab_on_grade", "GF", 5)], items: [steel("columns")] });
    expect(gaps).toEqual([{ group: "Raft", floors: [] }, { group: "Columns", floors: [], withoutBars: 25 }]);
  });
  it("names the floors no schedule covers, also of slabs that could not be measured", () => {
    const gaps = steelGaps({
      lines: [line("slab", "GROUND SLAB", 50), line("beam", "GROUND SLAB", 5), line("beam", "FIRST SLAB", 5), line("column", "RAFT", 5)],
      unmeasured: [{ floor: "ROOF", note: "outline not readable in this file: not measured" }, { floor: "ROOF", note: "masonry wall" }],
      items: [steel("suspended slabs"), steel("beams"), steel("columns")],
      schedules: { lines: [listed("Suspended slabs", "Ground floor"), listed("Beams", "Ground floor"), listed("Columns", "Basement")], links_only: [{ group: "Columns", floor: "Third floor", max_dia: 8 }] },
      used: new Set(["suspended slabs", "beams", "columns"]),
    });
    expect(gaps).toEqual([
      { group: "Suspended slabs", floors: ["Roof"] }, { group: "Beams", floors: ["First floor"] }, { group: "Columns", floors: ["Third floor"], linksUpTo: 8 },
    ]);
  });
  it("says nothing when the steel is not split by element", () => {
    const all = { ...steel("x"), description: "Reinforcement Steel Bars" };
    expect(steelGaps({ lines: [line("raft", "RAFT", 100)], items: [all] })).toEqual([]);
    expect(steelGaps({ lines: [line("raft", "RAFT", 100)], items: [steel("other")] })).toEqual([]);
  });
  it("marks them in the BOQ", () => {
    const items = markPartial([steel("beams"), steel("raft"), steel("columns")], [{ group: "Beams", floors: ["Roof"] }], ["Columns"]);
    expect(items.map((i) => i.description)).toEqual(["Reinforcement steel: beams (partial)", "Reinforcement steel: raft", "Reinforcement steel: columns (partial)"]);
  });
  it("reports a summary with more steel than its details", () => {
    const check = { summary: "s", group: "Columns", detail_files: [] };
    expect(summaryGaps({ checks: [{ ...check, summary_kg: 1000, detail_kg: 800 }, { ...check, summary_kg: 1000, detail_kg: 980 }, { ...check, summary_kg: 800, detail_kg: 1000 }] })).toHaveLength(1);
  });
});

describe("core walls in the schedules", () => {
  const schedules = (walls: number, core: number) => ({ lines: [...(walls ? [listed("Walls", "", walls)] : []), listed("Core walls", "", core)] }) as unknown as RebarSchedules;
  const concrete: BoqItem = { item_no: "1", description: "Reinforced concrete: core walls", quantity: 9, unit: "m³", notes: "" };
  it("do not count twice when the drawings bill them with the other walls", () => {
    expect([...scheduleCoverage(schedules(0, 2000), [steel("walls", 2)]).replaced].sort()).toEqual(["core walls", "walls"]);
    const partly = { lines: [{ ...listed("Core walls", "Basement", 500) }] } as unknown as RebarSchedules;
    expect(scheduleCoverage(partly, [steel("walls", 2)]).replaced.size).toBe(0);
  });
  it("are an element of their own when the takeoff has them apart", () => {
    expect([...scheduleCoverage(schedules(0, 500), [steel("walls", 2), concrete]).replaced]).toEqual(["core walls"]);
  });
});
