import { describe, expect, it } from "vitest";
import type { PdfPageExtraction } from "../../../models/types/pdfTakeoff";
import { issuesProblem, sheetReadingProblem } from "../answerChecks";

const scale = (ratio: number) => ({ text: `1:${ratio}`, ratio, stated_paper: null, has_scale_word: true, strong: true });
const page = {
  index: 0,
  views: [{ id: "v1", scale_candidates: [scale(100)] }, { id: "v2", scale_candidates: [] }],
  scale_candidates: [scale(100), scale(50)],
  rebar: { schedules: [{ kind: "column", rows: [{ mark: "C1" }, { mark: "C2" }, { mark: "C 3" }] }] },
} as unknown as PdfPageExtraction;
const view = (viewId: string, text = "1:100") => ({ viewId, kind: "plan", title: "", measure: true, scale: { ratio: 0, sourceText: text, confidence: "high" }, repeat: 1 });
const tag = (t: string) => ({ tag: t, elementType: "column", widthMm: 200, lengthMm: 600 });
const good = { sheetType: "plan", views: [view("v1"), view("v2", "1:50")], tagDimensions: [tag("C1"), tag("c3")], rebarSchedule: [], warnings: [] };

describe("a sheet read by the light model", () => {
  const problem = (change: object) => sheetReadingProblem({ ...good, ...change }, page);
  it("is used when it agrees with what the software read", () => expect(problem({})).toBeNull());
  it("is not used without one of the views", () => expect(problem({ views: [view("v1")] })).toMatch(/v2 is missing/));
  it("is not used with a scale that is not printed", () => {
    expect(problem({ views: [view("v1", "1:50"), view("v2")] })).toMatch(/v1 \(50\)/);
    expect(problem({ views: [view("v1", ""), view("v2")] })).toMatch(/none/);
  });
  it("needs no scale for a view that is not measured", () => expect(problem({ views: [{ ...view("v1", ""), kind: "section" }, view("v2")] })).toBeNull());
  it("is not used when most of a schedule was not read", () => expect(problem({ tagDimensions: [tag("C1")] })).toMatch(/only 1 of the 3/));
  it("is not used when it is no reading at all", () => {
    for (const nothing of [null, "text", {}, []]) expect(sheetReadingProblem(nothing, page)).toMatch(/no list/);
  });
});

describe("flags of the light model", () => {
  const ids = new Set(["p1", "S1"]);
  it("are used when they point at something", () => {
    expect(issuesProblem({ issues: [] }, ids)).toBeNull();
    expect(issuesProblem({ issues: [{ polygonId: "p1" }, { polygonId: null }, { itemId: "S1" }] }, ids)).toBeNull();
  });
  it("are not used when they name what is not there", () => {
    expect(issuesProblem({ issues: [{ polygonId: "p1" }, { polygonId: "p9" }] }, ids)).toMatch(/p9/);
    expect(issuesProblem({}, ids)).toMatch(/no list/);
  });
});
