/**
 * Which sheets are worth a second look by the AI: those where the calculation itself shows that
 * something may be wrong. A sheet without any of these signs is not sent, because the check only
 * raises flags and never changes a quantity.
 */

import type { PdfDraftPage } from "../../models/types/pdfTakeoff";
import type { PdfComputation, PdfOverlap } from "./PdfQuantityCalculator";

const MANY_UNSURE = 0.15;
const MANY_PLACED = 3;

export const reviewReasons = (page: PdfDraftPage, c: PdfComputation): string[] => {
  const counted = c.elements.filter((e) => e.pageIndex === page.pageIndex && e.included);
  if (!counted.length) return [];
  const out: string[] = [];
  const views = new Set(counted.map((e) => e.viewId));
  if (c.pageScales.some((s) => s.pageIndex === page.pageIndex && views.has(s.viewId) && s.status === "mismatch")) out.push("scale");
  const overlaps = (c.qtoResult.metadata as { overlaps?: PdfOverlap[] } | undefined)?.overlaps ?? [];
  if (overlaps.some((o) => o.page === page.pageNumber)) out.push("overlap");
  if (c.warnings.some((w) => /* "<file> p.3 <view>: …" */ new RegExp(` p\\.${page.pageNumber}\\b`).test(w) && /check for missing elements/.test(w))) out.push("count");
  const drawn = new Map(page.elements.map((e) => [e.polygonId, e]));
  const mine = counted.flatMap((e) => drawn.get(e.polygonId) ?? []);
  if (mine.filter((e) => e.source === "ai" && e.confidence === "low").length > MANY_UNSURE * counted.length) out.push("unsure");
  if (mine.filter((e) => e.source === "ai-placed").length >= MANY_PLACED) out.push("placed");
  return out;
};
