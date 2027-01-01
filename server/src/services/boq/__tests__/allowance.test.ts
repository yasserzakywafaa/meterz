import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { BoqItem } from "../../../models/types/boq";
import type { SteelAllowance } from "../../steelTakeoff";
import { compareBoq } from "../../BoqCompareService";
import { isAllowance, withAllowance } from "../allowanceLine";
import { buildTakeoffWorkbook } from "../takeoffWorkbook";

const steel: BoqItem = { item_no: "1", description: "Reinforcement steel: columns (partial)", quantity: 2.7, unit: "tonnes", notes: "" };
const open = (count: number, what: string, kg: number | null) => ({ rule: "C1", element: "column", what, reason: "r", count, ids: [], kg }) as unknown as SteelAllowance["items"][number];
const allowance: SteelAllowance = { kg: 1233, items: [open(37, "links", 500), open(29, "stepped links", 733), open(11, "sections", null)] };

describe("the allowance in a BOQ", () => {
  it("is the last line, rounded, with what it covers and what has no weight", () => {
    const [first, line, ...rest] = withAllowance([steel], allowance);
    expect(first).toEqual(steel);
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ item_no: "2", quantity: 1.2, unit: "tonnes", allowance: true });
    expect(line.notes).toMatch(/37 × column, links; 29 × column, stepped links\. 1 more kind has no weight yet/);
    expect(line.rate).toBeUndefined();
    expect(withAllowance([first, line], allowance)).toHaveLength(2);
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
    expect([2, 3, 4].map((n) => ws.getRow(n).getCell(3).value)).toEqual([2.7, null, 1.2]);
    expect(wb.getWorksheet("Notes")!.rowCount).toBe(2);
  });
});
