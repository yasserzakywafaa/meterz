import { describe, expect, it } from "vitest";
import { copiedTables, missingSchedules, readCopied, scheduleProblem, scheduleSheets } from "../scheduleReading";

const text = (t: string) => ({ text: t, bbox: [0, 0, 1, 1], size: 8, region: "sheet" });
const view = (marks: Record<string, unknown[]>, beams: unknown[] = []) => ({ marks: { slab: [], column: [], footing: [], ...marks }, beams });
const page = (texts: string[], views: unknown[] = [], schedules: unknown[] = []) => ({ texts: texts.map(text), rebar: { schedules, views } }) as never;
const schedule = ["COLUMN SCHEDULE", "C1", "C2", "300x600", "8T16", "10T20", "T10@150", "13T16"];
const copied = { tables: [{ kind: "column", rows: [["MARK", "SIZE", "MAIN BARS", "LINKS"], ["C1", "300x600", "8T16", "T10@150"], ["C2", "300x600", "10T20", "T10@150"]] }] };

describe("schedules the software did not recognise", () => {
  const marks = [{ mark: "C1" }, { mark: "C1" }, { mark: "C2" }];

  it("asks only for marks that no schedule explains", () => {
    expect(missingSchedules([page([], [view({ column: marks })])])).toEqual(["column"]);
    expect(missingSchedules([page([], [view({ column: marks })]), page([], [], [{ kind: "column", rows: [{ mark: "C1" }] }])])).toEqual([]);
    expect(missingSchedules([page([], [view({ column: marks.slice(0, 1) })])])).toEqual([]); // one word that looks like a mark
    expect(missingSchedules([page([], [view({}, [1, 2, 3].map(() => ({ tie: true })))])])).toEqual(["tie_beam"]);
  });

  it("looks only on sheets with the word and bars, at most three", () => {
    const one = page(schedule);
    expect(scheduleSheets([page(["COLUMN SCHEDULE"]), page(["8T16", "8T16", "8T16", "8T16"]), one])).toEqual([one]);
    expect(scheduleSheets([1, 2, 3, 4, 5].map(() => page(schedule)))).toHaveLength(3);
  });

  it("leaves out every cell that is not printed on the sheet", () => {
    const wrong = { tables: [{ kind: "column", rows: [["MARK", "MAIN BARS"], ["C1", "3T16"], ["C2", "10T20 + 8T16"]] }, { kind: "beam", rows: [["B1"], ["B2"]] }] };
    const r = copiedTables(wrong, page(schedule), ["column"]);
    expect(r).toEqual({ tables: [{ kind: "column", rows: [["MARK", "MAIN BARS"], ["C1", ""], ["C2", "10T20 + 8T16"]] }], refused: 1 }); // 3T16 is not 13T16
    expect(scheduleProblem(wrong, page(schedule), ["column"])).toContain("not printed");
    expect(scheduleProblem(copied, page(schedule), ["column"])).toBeNull();
    for (const bad of [null, {}, { tables: "x" }, { tables: [null, { kind: "column", rows: [3, 4] }] }]) expect(scheduleProblem(bad, page(schedule), ["column"])).toBe("no schedule was copied");
  });

  it("reads the bars with the code of every other schedule", async () => {
    const [s] = await readCopied(copiedTables(copied, page(schedule), ["column"]).tables);
    expect(s).toMatchObject({ kind: "column", rows: [{ mark: "C1", copied: true }, { mark: "C2", copied: true }] });
    const bars = JSON.stringify(s.rows[1]);
    expect(bars).toContain('"count": 10'.replace(" ", ""));
    expect(bars).toContain('"dia":20');
  });
});
