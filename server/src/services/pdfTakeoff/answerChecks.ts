/**
 * Can the answer of a lighter model be used? Each check compares it with what the software read from
 * the same sheet: nothing here is an opinion. A problem means that the usual model is asked instead
 * (services/ai/escalate.ts).
 */

import type { PdfPageExtraction } from "../../models/types/pdfTakeoff";
import { sanitizeSheetPass } from "./sheetLabeller";

const listOf = (answer: unknown, key: string): unknown[] | null => {
  const list = (answer as Record<string, unknown> | null)?.[key];
  return Array.isArray(list) ? list : null;
};
const plain = (mark: string) => mark.replace(/[\s._-]+/g, "").toUpperCase();

/** Pass 1: every view is there, its scale is one that is printed, and the schedules were read. */
export const sheetReadingProblem = (answer: unknown, page: Pick<PdfPageExtraction, "index" | "views" | "scale_candidates" | "rebar">): string | null => {
  if (!listOf(answer, "views")) return "no list of views";
  const sheet = sanitizeSheetPass(answer, page);
  for (const view of page.views) {
    const read = sheet.views.find((v) => v.viewId === view.id);
    if (!read) return `view ${view.id} is missing`;
    if (!read.measure) continue;
    const own = view.scale_candidates.filter((s) => s.strong);
    const printed = own.length ? own : (page.scale_candidates ?? []).filter((s) => s.strong);
    if (printed.length && !printed.some((s) => read.scale.ratio && Math.abs(read.scale.ratio / s.ratio - 1) < 0.01))
      return `the scale of ${view.id} (${read.scale.ratio ?? "none"}) is not the printed one (${printed.map((s) => s.ratio).join(", ")})`;
  }
  const marks = new Set((page.rebar?.schedules ?? []).flatMap((s) => s.rows.map((r) => plain(r.mark))));
  const read = new Set(sheet.tagDimensions.map((t) => plain(t.tag)));
  const found = [...marks].filter((m) => read.has(m)).length;
  return marks.size && found < marks.size / 2 ? `only ${found} of the ${marks.size} marks in the schedules were read` : null;
};

/** The checking passes: what they flag must exist. */
export const issuesProblem = (answer: unknown, validIds: Set<string>): string | null => {
  const issues = listOf(answer, "issues");
  if (!issues) return "no list of issues";
  const ids = issues.map((i) => (i as Record<string, unknown>)?.polygonId ?? (i as Record<string, unknown>)?.itemId).filter((id): id is string => typeof id === "string" && !!id);
  const unknown = ids.filter((id) => !validIds.has(id));
  return unknown.length ? `it names ${unknown.slice(0, 3).join(", ")}, which the takeoff does not have` : null;
};
