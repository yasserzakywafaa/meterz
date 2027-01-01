import { describe, expect, it } from "vitest";
import type { PdfDraftPage } from "../../../models/types/pdfTakeoff";
import type { PdfComputation } from "../PdfQuantityCalculator";
import { reviewReasons } from "../reviewChoice";

const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
const page = (change: (i: number) => object = () => ({})) =>
  ({ pageIndex: 0, pageNumber: 1, elements: ids.map((polygonId, i) => ({ polygonId, source: "ai", confidence: "high", ...change(i) })) }) as unknown as PdfDraftPage;
const result = (x: { scale?: string; warnings?: string[]; overlaps?: object[]; included?: boolean } = {}) =>
  ({
    elements: ids.map((polygonId) => ({ pageIndex: 0, viewId: "v1", polygonId, included: x.included ?? true })),
    pageScales: [{ pageIndex: 0, viewId: "v1", status: x.scale ?? "stated" }],
    warnings: x.warnings ?? [],
    qtoResult: { metadata: { overlaps: x.overlaps ?? [] } },
  }) as unknown as PdfComputation;

describe("which sheets the AI checks again", () => {
  it("leaves a clean sheet alone, and one without quantities", () => {
    expect(reviewReasons(page(), result())).toEqual([]);
    expect(reviewReasons(page(), result({ included: false, scale: "mismatch" }))).toEqual([]);
  });
  it.each([
    ["scale", page(), result({ scale: "mismatch" })],
    ["overlap", page(), result({ overlaps: [{ page: 1 }] })],
    ["count", page(), result({ warnings: ["plan.pdf p.1 GROUND: C1 written 6 times on the plan but 2 measured — check for missing elements."] })],
    ["unsure", page((i) => (i < 2 ? { confidence: "low" } : {})), result()],
    ["placed", page((i) => (i < 3 ? { source: "ai-placed" } : {})), result()],
  ])("sends a sheet with a sign of trouble: %s", (reason, p, r) => expect(reviewReasons(p, r)).toEqual([reason]));
  it("does not mix up page 1 with page 11 or with another file's name", () => {
    const say = (where: string) => result({ warnings: [`${where}: C1 written 6 times on the plan but 2 measured — check for missing elements.`] });
    expect(reviewReasons(page(), say("plan.pdf p.11 ROOF"))).toEqual([]);
  });
});
