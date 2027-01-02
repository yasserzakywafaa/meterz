import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { BoqItem } from "../../../models/types/boq";
import type { SteelAllowance, SteelAssumedItem } from "../../steelTakeoff";
import { compareBoq } from "../../BoqCompareService";
import { isAllowance, withAllowance } from "../allowanceLine";
import { buildTakeoffWorkbook } from "../takeoffWorkbook";

const steel: BoqItem = { item_no: "1", description: "Reinforcement steel: columns (partial)", quantity: 2.7, unit: "tonnes", notes: "" };
const open = (count: number, what: string, kg: number | null) => ({ rule: "C1", element: "column", what, reason: "r", count, ids: [], kg }) as unknown as SteelAllowance["items"][number];
const allowance: SteelAllowance = { kg: 1233, items: [open(37, "links", 500), open(29, "stepped links", 733), open(11, "sections", null)] };

describe("the allowance in a BOQ", () => {
  it("is the last line, rounded, with how many kinds it covers", () => {
    const [first, line, ...rest] = withAllowance([steel], allowance);
    expect(first).toEqual(steel);
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ item_no: "2", quantity: 1.2, unit: "tonnes", allowance: true });
    expect(line.notes).toMatch(/^Rough weight of 2 kinds of bars; 1 more without a weight$/);
    expect(line.rate).toBeUndefined();
    expect(withAllowance([first, line], allowance)).toHaveLength(2);
  });
  it("comes after the assumed steel, which is a line of its own and never part of the counted steel", () => {
    const assumed = [{ rule: "STEP-LINK", element: "beam", kg: 408, count: 12, ids: [] }, { rule: "STEP-SIDE", element: "beam", kg: 563, count: 9, ids: [] }] as unknown as SteelAssumedItem[];
    const items = withAllowance([steel], allowance, assumed);
    expect(items.map((i) => [i.item_no, i.quantity, !!i.allowance])).toEqual([["1", 2.7, false], ["2", 0.97, true], ["3", 1.2, true]]);
    expect(items[1].description).toMatch(/^Assumed: .*not in the steel total/);
    expect(items[1].notes).toBe("2 rules fill what the drawings leave out");
    expect(items.slice(1).every(isAllowance)).toBe(true);
    expect(withAllowance(items, allowance, assumed)).toHaveLength(3);
  });
  it("follows the units of the BOQ and is left out without a weight", () => {
    expect(withAllowance([{ ...steel, unit: "tons" }], allowance)[1]).toMatchObject({ unit: "tons", quantity: 1.4 });
    expect(withAllowance([steel], { kg: null, items: [open(1, "x", null)] })).toEqual([steel]);
    expect(withAllowance([steel], null)).toEqual([steel]);
  });
  it("is not compared with the client's steel", () => {
    const client = { items: [], groups: [], rows: [] } as never;
    const sum = (items: BoqItem[]) => {
      try {
        return JSON.stringify(compareBoq(items, client));
      } catch (e) {
        return String(e);
      }
    };
    expect(sum(withAllowance([steel], allowance))).toBe(sum([steel]));
  });
  it("is known by its words when the mark is gone", () => {
    expect(isAllowance({ description: "Allowance: reinforcement steel" })).toBe(true);
    expect(isAllowance(steel)).toBe(false);
  });
  it("stands apart in the Excel file", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildTakeoffWorkbook({ items: withAllowance([steel], allowance), notes: ["a", "a"] })) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("BOQ")!;
    const column = ws.getColumn(4).values;
    expect(column).toContain(2.7);
    expect(column).toContain(1.2);
    expect(column).not.toContain(3.9);
    expect(wb.getWorksheet("Notes")!.rowCount).toBe(2);
  });
});
