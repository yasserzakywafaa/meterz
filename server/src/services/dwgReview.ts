/**
 * AI review of a DWG/DXF takeoff.
 *
 * The Python parser measures everything (bar sets, counted bars, slab meshes)
 * and, with --review-dir, draws its takeoff over the plan in tiles with an id on
 * every item (S# bar set, C# counted bar, M# mesh region, U# unused or
 * estimated callout) plus a table (review.json) and code checks.
 *
 * Here the vision model looks at those tiles and the table, one call per view,
 * and reports what looks missing, double counted, wrong or out of scope. Its
 * answers are flags for the QS: no quantity is changed. A floor multiplier
 * ("TYPICAL FOR 2ND–5TH FLOORS") is only proposed; the QS applies it.
 */

import fs from "fs";
import CONFIG from "../config";
import { imagePart, textPart } from "../utils/openRouterClient";
import { currentAiRun } from "./ai/run";
import { issuesProblem } from "./pdfTakeoff/answerChecks";
import { asker, PendingAnswerError, str } from "./pdfTakeoff/sheetLabeller";
import type { DwgAiReview, DwgReviewIssue, DwgReviewMultiplier, QsCheck } from "../models/types/qto";

export const DWG_ISSUE_KINDS = ["missing", "double_counted", "wrong_value", "multiplier", "out_of_scope", "other"] as const;

export const DWG_REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["issues", "multiplier"],
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "kind", "severity", "message", "evidence"],
        properties: {
          itemId: { type: ["string", "null"] },
          kind: { type: "string", enum: DWG_ISSUE_KINDS },
          severity: { type: "string", enum: ["error", "warning"] },
          message: { type: "string" },
          evidence: { type: ["string", "null"] },
        },
      },
    },
    multiplier: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["factor", "evidence"],
      properties: {
        factor: { type: "number" },
        evidence: { type: "string" },
      },
    },
  },
} as const;

export const DWG_REVIEW_PROMPT = `You are a senior quantity surveyor checking a reinforcement takeoff that software measured from a CAD plan.

The images are tiles of one plan view (black linework) with the takeoff drawn over it:
- GREEN box + line, id S#: a bar set measured from its tag (e.g. "T12-150", "L =4000") and its spread dimension; the green line is the spread used.
- GREEN box + line, id C#: counted bars (e.g. "3T16T&B") measured along the drawn bar (green line).
- BLUE shading, id M#: a slab mesh (e.g. "T12@150 B") spread over the shaded slab region; the label gives 1-way/2-way and the area.
- GREY fill: an opening deducted from the slab.
- RED box, id U#: a callout the software could not measure (not in the totals) or text that looks like rebar but was not used.
The table lists every id with its numbers, the view totals and the checks the software already raised.

Report only real problems, most important first (max 15):
- missing: reinforcement shown on the drawing that is not measured (slab area not shaded blue, a bar callout without a green/blue box, a red U# that should count, members whose bars are given elsewhere on the sheet);
- double_counted: the same bars measured twice (two ids on one set, a mesh plus bar sets describing the same bars);
- wrong_value: a count, length, spread, face (top/bottom), 1-way/2-way or area that contradicts what is drawn;
- multiplier: a note that this plan repeats on other floors ("TYPICAL", "2ND TO 5TH FLOOR"); also fill "multiplier" with the total number of floors this plan represents and quote the note;
- out_of_scope: something measured that is not reinforcement of this structure (legend, typical detail, existing work);
- other.
itemId = the S#/C#/M#/U# id the issue is about, or null. evidence = the exact text you read on the drawing that supports the issue, or null. severity "error" = the steel total is wrong; "warning" = worth checking. Do not repeat the software's checks. Do not recompute totals. If everything looks right, return an empty list and multiplier null. Return only JSON matching the schema.`;

interface ReviewTable {
  file: string;
  views: Array<{
    id: string;
    title: string;
    measured_kg: number;
    slab_m2: number;
    tiles: Array<{ path: string; preview?: string; ids: string[] }>;
  }>;
  items: Array<Record<string, any>>;
  checks: QsCheck[];
}

const fmt = (v: unknown, d = 2) => (typeof v === "number" && Number.isFinite(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : "");

export const buildViewTable = (table: ReviewTable, viewId: string, maxChars: number): string => {
  const view = table.views.find((v) => v.id === viewId);
  const rows = table.items.filter((i) => i.view === viewId);
  const lines: string[] = [];
  lines.push(`File: ${table.file}`);
  lines.push(`View ${viewId}: ${view?.title || ""}. Measured net steel ${fmt((view?.measured_kg || 0) / 1000)} t over ${fmt(view?.slab_m2, 0)} m2 of slab (before lap/wastage uplift).`);
  lines.push("");
  lines.push("id | status | kind | callout | dia | spacing | count | length m | area m2 | ways | face | kg | note");
  for (const r of rows) {
    lines.push(
      [r.id, r.status, r.kind, r.text, r.dia, r.spacing_mm, r.count, fmt(r.length_m), fmt(r.area_m2, 1), r.directions, r.face, fmt(r.weight_kg, 0), r.note]
        .map((v) => (v == null ? "" : String(v)))
        .join(" | "),
    );
  }
  const checks = table.checks.filter((c) => !c.view || c.view === viewId);
  if (checks.length) {
    lines.push("");
    lines.push("Checks already raised by the software:");
    for (const c of checks) lines.push(`- [${c.severity}] ${c.message}`);
  }
  let text = lines.join("\n");
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}\n… (table truncated)`;
  return text;
};

export const sanitizeDwgReview = (
  raw: unknown,
  validIds: Set<string>,
  viewId: string,
): { issues: DwgReviewIssue[]; multiplier: DwgReviewMultiplier | null } => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const issues: DwgReviewIssue[] = [];
  for (const i of Array.isArray(r.issues) ? r.issues : []) {
    const message = str(i?.message);
    if (!message) continue;
    const id = str(i.itemId);
    issues.push({
      viewId,
      itemId: id && validIds.has(id) ? id : null,
      kind: (DWG_ISSUE_KINDS as readonly string[]).includes(i.kind) ? i.kind : "other",
      severity: i.severity === "error" ? "error" : "warning",
      message,
      evidence: str(i.evidence),
    });
    if (issues.length >= 15) break;
  }
  let multiplier: DwgReviewMultiplier | null = null;
  const m = r.multiplier;
  const factor = typeof m?.factor === "number" ? Math.round(m.factor) : NaN;
  const evidence = str(m?.evidence);
  if (Number.isFinite(factor) && factor >= 2 && factor <= 60 && evidence) {
    multiplier = { factor, evidence, viewId };
  }
  return { issues, multiplier };
};

/** Read the image of a tile as a data URL (the results page shows them). */
const dataUrl = async (p: string): Promise<string | null> => {
  try {
    const b = await fs.promises.readFile(p);
    return `data:image/jpeg;base64,${b.toString("base64")}`;
  } catch {
    return null;
  }
};

export interface DwgReviewPackage {
  dir: string;
  table_path: string;
  tiles: number;
}

/**
 * One AI call per view. A failed view becomes a warning; in replay mode every
 * view's request is written before PendingAnswerError is thrown.
 */
export const reviewDwgViews = async (
  pkg: DwgReviewPackage,
  options: { model?: string; fileKey?: string; withImages?: boolean } = {},
): Promise<DwgAiReview> => {
  const model = options.model || CONFIG.OPENROUTER_VISION_MODEL_NAME;
  const ask = asker(options.model, `dwg-${options.fileKey || ""}`);
  const table = JSON.parse(await fs.promises.readFile(pkg.table_path, "utf8")) as ReviewTable;
  const validIds = new Set<string>(table.items.map((i) => String(i.id)));
  const views = table.views.filter((v) => v.tiles.length > 0);
  const toReview = views.slice(0, CONFIG.DWG_REVIEW.MAX_VIEWS);
  const warnings: string[] = [];
  if (views.length > toReview.length) warnings.push(`${views.length - toReview.length} view(s) not reviewed (limit per file).`);

  currentAiRun()?.atLeastSheets(toReview.length);
  const issues: DwgReviewIssue[] = [];
  let multiplier: DwgReviewMultiplier | null = null;
  let pending: PendingAnswerError | undefined;
  let reviewed = 0;
  for (const view of toReview) {
    try {
      const images = await Promise.all(view.tiles.map((t) => fs.promises.readFile(t.path)));
      const raw = await ask(
        DWG_REVIEW_PROMPT,
        [
          ...images.map((b) => imagePart(b, "image/jpeg", "high")),
          textPart(buildViewTable(table, view.id, CONFIG.DWG_REVIEW.MAX_TABLE_CHARS)),
        ],
        "dwg_takeoff_review",
        DWG_REVIEW_SCHEMA,
        ` review ${view.id}`,
        view.tiles.map((t) => t.path),
        (answer) => issuesProblem(answer, validIds),
      );
      const res = sanitizeDwgReview(raw, validIds, view.id);
      issues.push(...res.issues);
      multiplier = multiplier ?? res.multiplier;
      reviewed++;
    } catch (err) {
      if (err instanceof PendingAnswerError) {
        pending = pending ?? err;
        continue;
      }
      warnings.push(`AI could not review ${view.title || view.id}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }
  if (pending) throw pending;

  const images = options.withImages === false
    ? []
    : (
        await Promise.all(
          views.flatMap((v) =>
            v.tiles.map(async (t, k) => ({
              viewId: v.id,
              title: `${v.title} — tile ${k + 1}`,
              src: await dataUrl(t.preview || t.path),
            })),
          ),
        )
      ).filter((i): i is { viewId: string; title: string; src: string } => !!i.src);

  return { model, viewsReviewed: reviewed, issues, multiplier, warnings, images };
};
