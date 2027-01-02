/**
 * AI labelling of drawing sheets, in two passes per sheet:
 *
 *  1. Sheet pass — one call with a sheet preview, the views the extractor
 *     found, all text grouped by region and the parsed tables. Returns what
 *     each view is (plan/section/detail/...), whether it should be measured,
 *     its scale, bar schedules and tag dimensions (W1 = 200 thk, C1 h = 3000).
 *  2. View pass — one call per measurable plan view with that view's tiles
 *     (rendered at ~2 px/pt with numbered outlines), its text and its shapes.
 *     Returns which numbered shape is which element, written thicknesses or
 *     heights, mesh callouts and a scale check.
 *
 * The model never measures or calculates. Output is JSON-schema constrained and
 * sanitised (unknown ids dropped, absurd values rejected).
 */

import fs from "fs";
import path from "path";
import { jsonrepair } from "jsonrepair";
import CONFIG from "../../config";
import {
  ChatMessage,
  ContentPart,
  handleOpenRouterAIRequest,
  imagePart,
  textPart,
} from "../../utils/openRouterClient";
import {
  ConfidenceLevel,
  PDF_ELEMENT_TYPES,
  PDF_VIEW_KINDS,
  PdfElementType,
  PdfPageExtraction,
  PdfPlacement,
  PdfProjectData,
  PdfReviewIssue,
  PdfScaleCheck,
  PdfSetContext,
  PdfSheetLabels,
  PdfSheetType,
  PdfTagDimension,
  PdfViewExtraction,
  PdfViewKind,
  PdfViewLabels,
} from "../../models/types/pdfTakeoff";
import { answerKey, storeAnswer, storedAnswer } from "../ai/answers";
import { withEscalation, type AnswerCheck } from "../ai/escalate";
import { createAiRouter, type AiPass, type AiRoute } from "../ai/router";
import { currentAiRun, recordAiCall } from "../ai/run";
import { STEEL_LINK_SCHEMA, steelLinkPrompt } from "../steelTakeoff/links";
import type { ReadSchedule } from "../steelTakeoff/facts";
import { SCHEDULE_SCHEMA, schedulePrompt, scheduleProblem } from "./scheduleReading";
import { issuesProblem, sheetReadingProblem } from "./answerChecks";
import { PT_TO_MM } from "./PdfQuantityCalculator";
import { parseScales, usBarDiameterMm } from "./units";

const SHEET_TYPES: PdfSheetType[] = ["plan", "section", "elevation", "schedule", "detail", "title", "other"];
const CONFIDENCES: ConfidenceLevel[] = ["high", "medium", "low"];

const nullable = (type: string) => ({ type: [type, "null"] });
/**
 * The provider caps strict json_schema at 16 union-type ("x or null") fields. Sheet-pass fields
 * that may be absent are plain types instead: 0 = not written, "" = none (the sanitisers map both
 * to null).
 */
const optNum = { type: "number", description: "0 when not written" } as const;
const optStr = { type: "string", description: "empty string when none" } as const;

/** Number of union-type fields in a JSON schema (strict-mode limit: 16). */
export const countUnionFields = (schema: unknown): number => {
  if (!schema || typeof schema !== "object") return 0;
  const o = schema as Record<string, unknown>;
  let n = Array.isArray(o.type) && o.type.length > 1 ? 1 : 0;
  if (Array.isArray(o.anyOf)) n += 1;
  for (const v of Object.values(o)) {
    if (v && typeof v === "object") n += Array.isArray(v) ? v.reduce((s: number, x) => s + countUnionFields(x), 0) : countUnionFields(v);
  }
  return n;
};

const SCALE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ratio", "sourceText", "confidence"],
  properties: {
    ratio: nullable("number"),
    sourceText: nullable("string"),
    confidence: { type: "string", enum: CONFIDENCES },
  },
};

const REBAR_ROW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["barMark", "diameterMm", "numberOfBars", "lengthMm", "member", "elementType"],
  properties: {
    barMark: optStr,
    diameterMm: { type: "number" },
    numberOfBars: { type: "number" },
    lengthMm: { type: "number" },
    member: optStr,
    elementType: optStr,
  },
};

const TAG_DIM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tag", "elementType", "thicknessMm", "depthMm", "widthMm", "lengthMm", "heightMm", "count", "evidence"],
  properties: {
    tag: { type: "string" },
    elementType: optStr,
    thicknessMm: optNum,
    depthMm: optNum,
    widthMm: optNum,
    lengthMm: optNum,
    heightMm: optNum,
    count: optNum,
    evidence: optStr,
  },
};

const PROJECT_DATA_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["levels", "storeyHeights", "generalNotes"],
  properties: {
    levels: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "elevationMm", "evidence"],
        properties: { name: { type: "string" }, elevationMm: { type: "number" }, evidence: optStr },
      },
    },
    storeyHeights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["appliesTo", "fromLevel", "toLevel", "heightMm", "evidence"],
        properties: {
          appliesTo: { type: "string", enum: ["column", "wall", "all"] },
          fromLevel: optStr,
          toLevel: optStr,
          heightMm: { type: "number" },
          evidence: optStr,
        },
      },
    },
    generalNotes: {
      type: "object",
      additionalProperties: false,
      required: ["slabThicknessMm", "footingDepthMm", "foundingDepthMm", "blindingMm", "concreteGrade", "coverMm", "evidence"],
      properties: {
        slabThicknessMm: optNum,
        footingDepthMm: optNum,
        foundingDepthMm: optNum,
        blindingMm: optNum,
        concreteGrade: optStr,
        coverMm: optNum,
        evidence: optStr,
      },
    },
  },
};

/** Sheet pass output. */
export const SHEET_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sheetType", "title", "views", "rebarSchedule", "tagDimensions", "projectData", "warnings"],
  properties: {
    sheetType: { type: "string", enum: SHEET_TYPES },
    title: nullable("string"),
    views: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["viewId", "kind", "title", "measure", "repeat", "scale"],
        properties: {
          viewId: { type: "string" },
          kind: { type: "string", enum: PDF_VIEW_KINDS },
          title: nullable("string"),
          measure: { type: "boolean" },
          repeat: { type: "number" },
          scale: SCALE_SCHEMA,
        },
      },
    },
    rebarSchedule: { type: "array", items: REBAR_ROW_SCHEMA },
    tagDimensions: { type: "array", items: TAG_DIM_SCHEMA },
    projectData: PROJECT_DATA_SCHEMA,
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

/** View pass output. */
export const VIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scaleChecks", "storeyHeight", "elements", "meshReinforcement", "missedElements", "warnings"],
  properties: {
    scaleChecks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["polygonId", "edge", "dimensionMm", "evidence"],
        properties: {
          polygonId: { type: "string" },
          edge: { type: "string", enum: ["width", "height", "length"] },
          dimensionMm: { type: "number" },
          evidence: nullable("string"),
        },
      },
    },
    // null heightMm = not known
    storeyHeight: {
      type: "object",
      additionalProperties: false,
      required: ["heightMm", "evidence"],
      properties: { heightMm: nullable("number"), evidence: nullable("string") },
    },
    elements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["polygonIds", "elementType", "tag", "thicknessMm", "heightMm", "widthMm", "confidence", "evidence"],
        properties: {
          polygonIds: { type: "array", items: { type: "string" } },
          elementType: { type: "string", enum: PDF_ELEMENT_TYPES },
          tag: nullable("string"),
          thicknessMm: nullable("number"),
          heightMm: nullable("number"),
          widthMm: nullable("number"),
          confidence: { type: "string", enum: CONFIDENCES },
          evidence: nullable("string"),
        },
      },
    },
    meshReinforcement: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["polygonId", "diameterMm", "spacingMm", "layers", "directions", "evidence"],
        properties: {
          polygonId: { type: "string" },
          diameterMm: { type: "number" },
          spacingMm: { type: "number" },
          layers: { type: "number" },
          directions: { type: "number" },
          evidence: nullable("string"),
        },
      },
    },
    missedElements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["elementType", "tag", "shape", "tile", "points", "count", "widthMm", "lengthMm", "thicknessMm", "evidence"],
        properties: {
          elementType: { type: "string", enum: PDF_ELEMENT_TYPES },
          tag: nullable("string"),
          shape: { type: "string", enum: ["point", "line", "box"] },
          tile: nullable("number"),
          points: { type: "array", items: { type: "array", items: { type: "number" } } },
          count: { type: "number" },
          widthMm: nullable("number"),
          lengthMm: nullable("number"),
          thicknessMm: nullable("number"),
          evidence: nullable("string"),
        },
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

const UNITS_NOTE = `Drawings may be metric or imperial (US). All dimensions you return are in millimetres: convert feet and inches (8" = 203.2 mm, 1'-6" = 457.2 mm, 12" = 304.8 mm). US bar sizes: #3 = 9.525 mm, #4 = 12.7, #5 = 15.875, #6 = 19.05, #7 = 22.225, #8 = 25.4, #9 = 28.65, #10 = 32.26, #11 = 35.81 diameter. For scales copy the scale text exactly as written into sourceText (software parses it); ratio examples: 1/8" = 1'-0" -> 96, 1/4" = 1'-0" -> 48, 3/16" = 1'-0" -> 64, 1" = 20' -> 240.`;

export const SHEET_PROMPT = `You are an experienced quantity surveyor reading one sheet of a structural/architectural drawing set exported to PDF. Real sheets are dense: several drawing views, notes, schedules and a title block.

You receive a preview of the whole sheet, the drawing views that software found (id, position, nearby title/scale text, number of shapes), all text grouped by region, and tables parsed from the sheet.

Your job is to READ and CLASSIFY, never to measure or calculate.
- sheetType: what the sheet mainly is.
- views: one entry per view id given. kind: plan / section / elevation / detail / schedule / notes / other. measure = true ONLY for structural plan views whose concrete elements should be taken off (slab plans, GA plans, foundation plans). Sections, elevations and details are false: measuring them would double count. title: the view title as written.
  scale: the scale written for THAT view (e.g. "SCALE 1:50" under "SECTION A-A" -> 50). Views can have different scales. If the title block says "AS SHOWN", use each view's own scale. If a sheet-wide scale is the only one, use it for its views. Otherwise null.
  repeat: how many identical floors the plan stands for, only when written ("TYPICAL FLOOR PLAN LEVELS 2-5" -> 4); otherwise 1.
- rebarSchedule: rows of bar bending schedules only: diameter, number of bars, length of ONE bar in mm. Do not compute weights.
- tagDimensions: element dimensions from schedules or notes, by tag, e.g. wall schedule "W1 RC WALL 200 3000" -> tag W1, elementType wall, thicknessMm 200, heightMm 3000; "ALL SLABS S1 200mm THICK" -> tag S1, slab, thicknessMm 200; beam "B1 300x500" -> depthMm 500, widthMm 300; pad footing schedule "PF1 1200 x 1800 x 450 DEEP  No. 12" -> widthMm 1200, lengthMm 1800 (plan size), thicknessMm 450, count 12 (count only when a quantity is written; depthMm is for beams). Only values written on the sheet. evidence = short quote.
- projectData (values that apply to the whole project, from sections, elevations, level tables and general notes; empty lists, 0 or "" when not on this sheet):
  levels: named levels with elevations ("GROUND FLOOR RL 10.500" -> elevationMm 10500; "T.O. SLAB EL. 100'-0"" -> 30480).
  storeyHeights: floor-to-floor or wall/column heights written or dimensioned on sections ("3000 FLOOR TO FLOOR", "12'-0" T.O. FTG TO T.O. SLAB"); appliesTo all/column/wall; fromLevel/toLevel names.
  generalNotes: default slab thickness, footing depth, founding depth below ground ("FOOTINGS TO BE FOUNDED 1000 BELOW NGL"), blinding thickness ("50 BLINDING"), concrete grade ("N32", "4000 PSI"), cover. evidence = short quote.
- warnings: anything a QS must check (unclear or conflicting scales, revision notes, "do not scale" notes, missing information).
${UNITS_NOTE}
In rebarSchedule, tagDimensions and projectData, a number that is not written is 0 and a text that is absent is "" (never guess a value). Only scale fields use null.
Return only JSON matching the schema.`;

export const VIEW_PROMPT = `You are an experienced quantity surveyor labelling ONE plan view of a structural drawing.

You receive image tile(s) of the view: closed shapes outlined in red with red number labels, and dashed lines traced in blue with blue labels L1, L2... You also get the list of shapes and lines (id, label, paper size/length, flags), the text in and around the view, and context from the rest of the sheet (notes, schedules, tag dimensions).

Your job is to LABEL and READ, never to measure or calculate. Software computes all areas and volumes from the vector geometry.
- elements: only shapes that are structural concrete in this plan: slab, wall, beam, column, foundation, footing, raft, pile, plus "opening" for voids/holes/shafts/stair voids inside them. Ignore grid bubbles, symbols, text boxes, dimension marks, furniture, doors swings, rooms and anything outside the structure. Hatched or filled thin shapes are usually walls; small filled squares/rectangles at grid intersections are usually columns. Use polygon ids exactly as given; never invent ids. Do not label the same physical element twice. Keep the answer short: shapes that share type, tag, sizes and confidence are ONE entry with all their ids in polygonIds (all columns C1 together); only shapes that differ in one of these get their own entry. Every structural shape must be in exactly one entry.
- Linear elements drawn as dashed or hidden lines (downstand/edge beams under a slab, strip footings and ground beams under walls, grade beams) are measured along a blue line: label ONE line per run (for a beam drawn as two parallel dashed lines pick one of them), with its width and depth. Ignore lines that are grid lines, outlines of shapes you already labelled, setting-out or hidden edges of other things.
- tag: the element's tag if written next to it (S1, W1, C1, B1, PF1, SF1).
- thicknessMm (slab/raft/footing/foundation thickness, or beam depth), heightMm (wall/column/pile height) and widthMm (width of a beam/strip footing/wall labelled on a line): ONLY if written on the drawing or in the sheet context for that element (e.g. "450 D x 500 W" -> thicknessMm 450, widthMm 500; footing schedule "PF1 600 x 600 x 450 deep" -> thicknessMm 450). Otherwise null - software looks the tag up in schedules or applies a flagged default.
- evidence: quote the short text you relied on, at most 8 words. confidence: high = tag/legend/note identifies it; medium = clear from drawing conventions; low = a guess.
- meshReinforcement: bar callouts over an element area, e.g. "T12@200 B1 & T1 BOTH WAYS" -> diameter 12, spacing 200, layers 2, directions 2, linked to the element's polygon id. A general note applying to all slabs applies to each slab element.
- scaleChecks: up to 3 written dimensions (e.g. "20000", "24'-0"") that clearly span the full width or height of one shape, or the full length of one blue line: polygon id, edge ("width" = horizontal, "height" = vertical, "length" = along a line) and the dimension in mm, evidence = the dimension text. Prefer long dimensions on different shapes. Empty if none is certain - they verify the scale.
- storeyHeight: the height of the columns/walls in this plan when it can be read from the context (levels, section heights, schedules) - e.g. ground floor plan with levels GF RL 0.000 and L1 RL 3.600 -> 3600. evidence = how you got it. null when unknown; never guess.
- missedElements: structural elements you can see in the image that have NO red outline or blue line to label (pad footings that share an outline with a column, strip footings drawn solid, piers, thickened slab edges). Give ONE entry per element with its position so software can draw it: shape "point" (centre of a pad/pier/column), "line" (two points: start and end of a strip footing/beam centreline) or "box" (two opposite corners); points as [x%, y%] of the image (0-100, origin top-left); tile = index (0-based) of the image the points refer to, when several tiles are given. tag, and widthMm/lengthMm/thicknessMm only if written (else null: software uses the schedule). count = 1. Only if there are too many to place, use one entry with count = how many and no points. evidence = what you saw.
- warnings: anything a QS must check in this view.
${UNITS_NOTE}
Return only JSON matching the schema.`;

// ---------------------------------------------------------------------------
// Context builders
// ---------------------------------------------------------------------------

const pct = (v: number, total: number) => Math.round((v / Math.max(total, 1)) * 100);

const takeText = (lines: string[], budget: number): string[] => {
  const out: string[] = [];
  let left = budget;
  for (const l of lines) {
    if (l.length + 1 > left) break;
    out.push(l);
    left -= l.length + 1;
  }
  return out;
};

const regionTexts = (page: PdfPageExtraction, region: string): string[] =>
  page.texts
    .filter((t) => (t.region || "sheet") === region)
    .map((t) => `[${pct(t.bbox[0], page.width_pt)},${pct(t.bbox[1], page.height_pt)}] ${t.text}`);

/**
 * A view's text as rows: lines on one baseline joined left to right with " | ", top to bottom,
 * so a schedule the extractor did not parse as a table still reads as one (mark | size | bars).
 */
export const regionRows = (page: PdfPageExtraction, region: string): string[] => {
  const ts = page.texts.filter((t) => (t.region || "sheet") === region);
  if (!ts.length) return [];
  const hs = ts.map((t) => t.bbox[3] - t.bbox[1]).filter((h) => h > 0).sort((a, b) => a - b);
  const tol = 0.6 * (hs[Math.floor(hs.length / 2)] || 1);
  const cy = (t: (typeof ts)[number]) => (t.bbox[1] + t.bbox[3]) / 2;
  const rows: Array<{ y: number; cells: typeof ts }> = [];
  for (const t of [...ts].sort((a, b) => cy(a) - cy(b))) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(cy(t) - last.y) <= tol) last.cells.push(t);
    else rows.push({ y: cy(t), cells: [t] });
  }
  return rows.map((r) => {
    const cells = r.cells.sort((a, b) => a.bbox[0] - b.bbox[0]);
    return `[${pct(cells[0].bbox[0], page.width_pt)},${pct(cells[0].bbox[1], page.height_pt)}] ${cells.map((c) => c.text).join(" | ")}`;
  });
};

const tableText = (page: PdfPageExtraction, maxChars: number): string => {
  const parts = page.tables.map(
    (t) => `Table ${t.id}${t.truncated ? " (truncated)" : ""}:\n${t.rows.map((r) => r.join(" | ")).join("\n")}`,
  );
  return takeText(parts, maxChars).join("\n\n");
};

/** Sheet pass context: views, text by region, tables. */
export const buildSheetContext = (page: PdfPageExtraction, maxTextChars: number): string => {
  const mm = (pt: number) => Math.round(pt * PT_TO_MM);
  const views = page.views.map((v) => ({
    viewId: v.id,
    pos_pct: `${pct(v.bbox[0], page.width_pt)},${pct(v.bbox[1], page.height_pt)}-${pct(v.bbox[2], page.width_pt)},${pct(v.bbox[3], page.height_pt)}`,
    title_found: v.title,
    scale_text_near: v.scale_candidates.map((c) => c.text),
    kind_hint: v.kind_hint,
    shapes: v.polygon_count,
    dashed_lines: v.line_count || 0,
  }));
  const budget = Math.max(2000, maxTextChars);
  const head = [
    `Sheet ${page.page_number}: ${mm(page.width_pt)}x${mm(page.height_pt)} mm paper${page.paper_size ? ` (${page.paper_size})` : ""}.`,
    page.print_scale_factor
      ? `Note: the title block states another paper size; software corrects lengths by x${page.print_scale_factor}.`
      : "",
    `Views found (pos_pct = x0,y0-x1,y1 as % of sheet):\n${JSON.stringify(views)}`,
    page.title_block ? `Title block text:\n${takeText(regionTexts(page, "title_block"), budget * 0.1).join("\n")}` : "",
    `Sheet notes and other text:\n${takeText(regionTexts(page, "sheet"), budget * 0.35).join("\n")}`,
    page.tables.length ? `Tables:\n${tableText(page, budget * 0.35)}` : "",
  ];
  // view text gets what the rest left (at least a fifth), shared in proportion to each view's
  // text with at least 400 characters each, so a busy plan does not crowd out a schedule
  const used = head.reduce((n, h) => n + h.length + 2, 0);
  const viewShare = Math.max(0.2 * budget, budget - used);
  const rowsBy = page.views.map((v) => regionRows(page, v.id));
  const chars = rowsBy.map((rs) => rs.reduce((n, r) => n + r.length + 1, 0));
  const total = chars.reduce((a, b) => a + b, 0) || 1;
  const fits = total <= viewShare;
  const viewText = page.views.flatMap((v, i) => [
    `-- text in/near ${v.id} --`,
    ...(fits ? rowsBy[i] : takeText(rowsBy[i], Math.max(400, (viewShare * chars[i]) / total))),
  ]);
  return [
    ...head,
    `View text (rows, cells left to right separated by |${fits ? "" : "; first rows per view"}):\n${viewText.join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
};

/** View pass context: the view's shapes and text plus sheet-level context. */
export const buildViewContext = (
  page: PdfPageExtraction,
  view: PdfViewExtraction,
  sheet: PdfSheetLabels,
  maxTextChars: number,
  set?: PdfSetContext,
): string => {
  const mm = (pt: number) => Math.round(pt * PT_TO_MM);
  const vw = view.bbox[2] - view.bbox[0];
  const vh = view.bbox[3] - view.bbox[1];
  const inView = page.polygons.filter((p) => p.view_id === view.id);
  const lines = inView
    .filter((p) => p.kind === "line")
    .map((p) => ({
      id: p.id,
      label: p.label,
      paper_length_mm: mm(p.length_pt ?? p.perimeter_pt),
      from_pct: `${pct(p.points[0][0] - view.bbox[0], vw)},${pct(p.points[0][1] - view.bbox[1], vh)}`,
      to_pct: `${pct(p.points[1][0] - view.bbox[0], vw)},${pct(p.points[1][1] - view.bbox[1], vh)}`,
      grid_like: p.grid_like || undefined,
    }));
  const polygons = inView
    .filter((p) => p.kind !== "line")
    .map((p) => ({
      id: p.id,
      label: p.label,
      paper_mm: `${mm(p.bbox[2] - p.bbox[0])}x${mm(p.bbox[3] - p.bbox[1])}`,
      pos_pct: `${pct(p.centroid[0] - view.bbox[0], vw)},${pct(p.centroid[1] - view.bbox[1], vh)}`,
      layer: p.layer || undefined,
      filled: p.filled || undefined,
      hatched: p.hatched || undefined,
    }));
  const vl = sheet.views.find((v) => v.viewId === view.id);
  const budget = Math.max(2000, maxTextChars);
  const viewText = page.texts
    .filter((t) => t.region === view.id)
    .map((t) => `[${pct(t.bbox[0] - view.bbox[0], vw)},${pct(t.bbox[1] - view.bbox[1], vh)}] ${t.text}`);
  return [
    `View ${view.id}${vl?.title ? ` "${vl.title}"` : view.title ? ` "${view.title}"` : ""}, scale ${
      vl?.scale.ratio ? `1:${vl.scale.ratio}` : "unknown"
    }. ${view.tiles.length > 1 ? `Shown as ${view.tiles.length} overlapping tiles (left-to-right, top-to-bottom).` : ""}`,
    `Shapes in this view (pos_pct = x%,y% within the view):\n${JSON.stringify(polygons)}`,
    lines.length ? `Dashed lines in this view (blue L labels):\n${JSON.stringify(lines)}` : "",
    page.tables.length ? `Tables on this sheet:\n${tableText(page, budget * 0.2)}` : "",
    `Text in and around this view (x%,y% within the view):\n${takeText(viewText, budget * 0.5).join("\n")}`,
    sheet.tagDimensions.length
      ? `Tag dimensions from schedules/notes on this sheet:\n${JSON.stringify(sheet.tagDimensions)}`
      : "",
    setContextText(set, sheet, budget * 0.15),
    `Sheet notes:\n${takeText(regionTexts(page, "sheet"), budget * 0.25).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
};

/** What the rest of the drawing set says (other sheets/files): schedules, levels, heights, notes. */
export const setContextText = (set: PdfSetContext | undefined, sheet: Pick<PdfSheetLabels, "tagDimensions">, maxChars: number): string => {
  if (!set) return "";
  const own = new Set(sheet.tagDimensions.map((t) => t.tag.toUpperCase().replace(/\s+/g, "")));
  const otherTags = set.tagDimensions.filter((t) => !own.has(t.tag.toUpperCase().replace(/\s+/g, "")));
  const pd = set.projectData;
  const notes = Object.fromEntries(Object.entries(pd.generalNotes).filter(([, v]) => v != null));
  const parts = [
    otherTags.length ? `Tag dimensions from other sheets of the set:\n${JSON.stringify(otherTags)}` : "",
    pd.levels.length ? `Levels from sections/elevations:\n${JSON.stringify(pd.levels)}` : "",
    pd.storeyHeights.length ? `Heights from sections/notes:\n${JSON.stringify(pd.storeyHeights)}` : "",
    Object.keys(notes).length ? `General notes (whole project):\n${JSON.stringify(notes)}` : "",
  ].filter(Boolean);
  if (!parts.length) return "";
  const text = parts.join("\n");
  return text.length > maxChars ? `${text.slice(0, Math.max(0, maxChars - 1))}…` : text;
};

// ---------------------------------------------------------------------------
// Sanitising the model output (never trust it blindly)
// ---------------------------------------------------------------------------

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const inRange = (v: number | null, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);

/**
 * The AI copies the scale text; software turns it into the ratio (1/8" = 1'-0"
 * -> 96). The AI's own ratio is used only when the text can't be parsed.
 */
export const sanitizeScale = (raw: any) => {
  const sourceText = str(raw?.sourceText);
  const aiRatio = num(raw?.ratio);
  const parsed = parseScales(sourceText);
  const pick = parsed.find((p) => p.system === "imperial") || parsed[0];
  if (pick) {
    return {
      ratio: pick.ratio,
      sourceText,
      confidence: oneOf<ConfidenceLevel>(raw?.confidence, CONFIDENCES, "low"),
      system: pick.system,
    };
  }
  return {
    ratio: aiRatio && aiRatio <= 20000 ? aiRatio : null,
    sourceText,
    confidence: oneOf<ConfidenceLevel>(raw?.confidence, CONFIDENCES, "low"),
    system: null,
  };
};

export const sanitizeSheetPass = (
  raw: unknown,
  page: Pick<PdfPageExtraction, "index" | "views">,
): Omit<PdfSheetLabels, "elements" | "meshReinforcement"> => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const warnings: string[] = Array.isArray(r.warnings) ? (r.warnings.map(str).filter(Boolean) as string[]) : [];
  const validViews = new Set(page.views.map((v) => v.id));

  const views: PdfViewLabels[] = [];
  for (const v of Array.isArray(r.views) ? r.views : []) {
    const id = str(v?.viewId);
    if (!id || !validViews.has(id) || views.some((x) => x.viewId === id)) continue;
    const kind = oneOf<PdfViewKind>(v.kind, PDF_VIEW_KINDS, "other");
    views.push({
      viewId: id,
      kind,
      title: str(v.title),
      measure: v.measure === true && kind === "plan",
      scale: sanitizeScale(v.scale),
      scaleCheck: null,
      repeat: Math.max(1, Math.min(100, Math.round(num(v.repeat) || 1))),
    });
  }

  const rebarSchedule: PdfSheetLabels["rebarSchedule"] = [];
  for (const b of Array.isArray(r.rebarSchedule) ? r.rebarSchedule : []) {
    // US bar sizes may come back as "#5"
    const d = typeof b?.diameterMm === "string" && b.diameterMm.trim().startsWith("#")
      ? usBarDiameterMm(b.diameterMm.trim())
      : num(b?.diameterMm);
    const n = num(b?.numberOfBars);
    const l = num(b?.lengthMm);
    if (!d || !n || !l || d > 50 || l > 30000) continue;
    rebarSchedule.push({
      barMark: str(b.barMark),
      diameterMm: d,
      numberOfBars: Math.round(n),
      lengthMm: l,
      member: str(b.member),
      elementType: b.elementType ? oneOf<PdfElementType>(b.elementType, PDF_ELEMENT_TYPES, "other") : null,
    });
  }

  const tagDimensions: PdfTagDimension[] = [];
  for (const t of Array.isArray(r.tagDimensions) ? r.tagDimensions : []) {
    const tag = str(t?.tag);
    if (!tag) continue;
    const entry: PdfTagDimension = {
      tag: tag.slice(0, 20),
      elementType: t.elementType ? oneOf<PdfElementType>(t.elementType, PDF_ELEMENT_TYPES, "other") : null,
      thicknessMm: inRange(num(t.thicknessMm), 50, 5000),
      depthMm: inRange(num(t.depthMm), 50, 5000),
      widthMm: inRange(num(t.widthMm), 50, 20000),
      lengthMm: inRange(num(t.lengthMm), 50, 20000),
      heightMm: inRange(num(t.heightMm), 300, 30000),
      count: inRange(num(t.count), 1, 10000),
      evidence: str(t.evidence),
    };
    if (entry.thicknessMm || entry.depthMm || entry.widthMm || entry.heightMm) tagDimensions.push(entry);
  }

  return {
    pageIndex: page.index,
    sheetType: oneOf<PdfSheetType>(r.sheetType, SHEET_TYPES, "other"),
    title: str(r.title),
    views,
    rebarSchedule,
    tagDimensions,
    projectData: sanitizeProjectData(r.projectData),
    warnings,
  };
};

export const emptyProjectData = (): PdfProjectData => ({
  levels: [],
  storeyHeights: [],
  generalNotes: {
    slabThicknessMm: null,
    footingDepthMm: null,
    foundingDepthMm: null,
    blindingMm: null,
    concreteGrade: null,
    coverMm: null,
    evidence: null,
  },
});

export const sanitizeProjectData = (raw: any): PdfProjectData => {
  const out = emptyProjectData();
  if (!raw || typeof raw !== "object") return out;
  for (const l of Array.isArray(raw.levels) ? raw.levels : []) {
    const name = str(l?.name);
    const el = typeof l?.elevationMm === "number" && Number.isFinite(l.elevationMm) ? l.elevationMm : null;
    if (name && el != null && Math.abs(el) < 1e6) out.levels.push({ name: name.slice(0, 60), elevationMm: el, evidence: str(l.evidence) });
  }
  for (const h of Array.isArray(raw.storeyHeights) ? raw.storeyHeights : []) {
    const heightMm = inRange(num(h?.heightMm), 1000, 30000);
    if (!heightMm) continue;
    out.storeyHeights.push({
      appliesTo: oneOf(h.appliesTo, ["column", "wall", "all"] as const, "all"),
      fromLevel: str(h.fromLevel),
      toLevel: str(h.toLevel),
      heightMm,
      evidence: str(h.evidence),
    });
  }
  const g = raw.generalNotes || {};
  out.generalNotes = {
    slabThicknessMm: inRange(num(g.slabThicknessMm), 75, 1500),
    footingDepthMm: inRange(num(g.footingDepthMm), 150, 5000),
    foundingDepthMm: inRange(num(g.foundingDepthMm), 200, 20000),
    blindingMm: inRange(num(g.blindingMm), 25, 300),
    concreteGrade: str(g.concreteGrade)?.slice(0, 40) ?? null,
    coverMm: inRange(num(g.coverMm), 10, 150),
    evidence: str(g.evidence),
  };
  return out;
};

export const sanitizeViewPass = (
  raw: unknown,
  page: Pick<PdfPageExtraction, "polygons">,
  viewId: string,
): {
  elements: PdfSheetLabels["elements"];
  meshReinforcement: PdfSheetLabels["meshReinforcement"];
  scaleCheck: PdfViewLabels["scaleCheck"];
  scaleChecks: PdfScaleCheck[];
  storeyHeight: PdfViewLabels["storeyHeight"];
  placements: PdfPlacement[];
  warnings: string[];
} => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const validIds = new Set(page.polygons.filter((p) => (p.view_id ?? viewId) === viewId).map((p) => p.id));
  const warnings: string[] = Array.isArray(r.warnings) ? (r.warnings.map(str).filter(Boolean) as string[]) : [];

  const seen = new Set<string>();
  const elements: PdfSheetLabels["elements"] = [];
  // one entry may stand for several shapes that are the same (polygonIds)
  const entries = (Array.isArray(r.elements) ? r.elements : []).flatMap((e: any) =>
    Array.isArray(e?.polygonIds) ? e.polygonIds.map((polygonId: unknown) => ({ ...e, polygonId })) : [e],
  );
  for (const e of entries) {
    const id = str(e?.polygonId);
    if (!id || !validIds.has(id)) {
      if (id) warnings.push(`AI referenced unknown shape ${id}; ignored.`);
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    elements.push({
      polygonId: id,
      viewId,
      elementType: oneOf<PdfElementType>(e.elementType, PDF_ELEMENT_TYPES, "other"),
      tag: str(e.tag),
      thicknessMm: inRange(num(e.thicknessMm), 50, 5000),
      heightMm: inRange(num(e.heightMm), 300, 30000),
      widthMm: inRange(num(e.widthMm), 50, 10000),
      confidence: oneOf<ConfidenceLevel>(e.confidence, CONFIDENCES, "low"),
      evidence: str(e.evidence),
    });
  }
  const placements: PdfPlacement[] = [];
  for (const m of Array.isArray(r.missedElements) ? r.missedElements : []) {
    if (typeof m === "string") {
      // older answer format: a description only
      const text = str(m);
      if (text) warnings.push(`Not outlined, add by hand if needed: ${text}`);
      continue;
    }
    if (!m || typeof m !== "object") continue;
    const elementType = oneOf<PdfElementType>(m.elementType, PDF_ELEMENT_TYPES, "other");
    if (elementType === "other") continue;
    const shape = oneOf(m.shape, ["point", "line", "box"] as const, "point");
    // an opening needs an area: a box, or a point with its size
    if (elementType === "opening" && (shape === "line" || (shape === "point" && !(num(m.widthMm) && num(m.lengthMm))))) {
      warnings.push(`Opening not deducted (no outline or size given): ${str(m.evidence) || str(m.tag) || "void"}`);
      continue;
    }
    const points = (Array.isArray(m.points) ? m.points : [])
      .filter((p: unknown) => Array.isArray(p) && p.length >= 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)))
      .map((p: number[]) => [Math.max(0, Math.min(100, p[0])), Math.max(0, Math.min(100, p[1]))])
      .slice(0, 2);
    const count = Math.max(1, Math.min(500, Math.round(num(m.count) || 1)));
    const evidence = str(m.evidence);
    const tile = typeof m.tile === "number" && Number.isInteger(m.tile) && m.tile >= 0 ? m.tile : null;
    const needed = shape === "point" ? 1 : 2;
    if (points.length < needed) {
      warnings.push(
        `Not outlined, add by hand if needed: ${count > 1 ? `${count} x ` : ""}${elementType}${m.tag ? ` ${str(m.tag)}` : ""}${evidence ? ` (${evidence})` : ""}`,
      );
      continue;
    }
    placements.push({
      elementType,
      tag: str(m.tag)?.slice(0, 20) ?? null,
      shape,
      tile,
      points: points.slice(0, needed),
      count: 1,
      widthMm: inRange(num(m.widthMm), 50, 20000),
      lengthMm: inRange(num(m.lengthMm), 50, 20000),
      thicknessMm: inRange(num(m.thicknessMm), 50, 5000),
      evidence,
    });
  }
  if (placements.length > 300) placements.length = 300;

  const meshReinforcement: PdfSheetLabels["meshReinforcement"] = [];
  for (const m of Array.isArray(r.meshReinforcement) ? r.meshReinforcement : []) {
    const id = str(m?.polygonId);
    const d = num(m?.diameterMm);
    const s = num(m?.spacingMm);
    if (!id || !validIds.has(id) || !d || !s || d > 50 || s < 50 || s > 1000) continue;
    meshReinforcement.push({
      polygonId: id,
      diameterMm: d,
      spacingMm: s,
      layers: num(m.layers) === 2 ? 2 : 1,
      directions: num(m.directions) === 2 ? 2 : 1,
      evidence: str(m.evidence),
    });
  }

  const scaleChecks: PdfScaleCheck[] = [];
  const rawChecks = [...(Array.isArray(r.scaleChecks) ? r.scaleChecks : []), ...(r.scaleCheck ? [r.scaleCheck] : [])];
  for (const sc of rawChecks) {
    if (!sc || !sc.polygonId || !validIds.has(sc.polygonId) || !num(sc.dimensionMm)) continue;
    if (scaleChecks.some((c) => c.polygonId === sc.polygonId && c.edge === sc.edge)) continue;
    scaleChecks.push({
      polygonId: sc.polygonId,
      edge: oneOf(sc.edge, ["width", "height", "length"] as const, "width"),
      dimensionMm: num(sc.dimensionMm)!,
      evidence: str(sc.evidence),
    });
    if (scaleChecks.length >= 3) break;
  }
  const sh = r.storeyHeight;
  const shMm = inRange(num(sh?.heightMm), 1000, 30000);
  const storeyHeight = shMm ? { heightMm: shMm, evidence: str(sh.evidence) } : null;
  return { elements, meshReinforcement, scaleCheck: scaleChecks[0] ?? null, scaleChecks, storeyHeight, placements, warnings };
};

/** Combine the sheet pass and the view passes into one PdfSheetLabels. */
export const combineLabels = (
  sheet: Omit<PdfSheetLabels, "elements" | "meshReinforcement">,
  viewResults: Array<{ viewId: string } & ReturnType<typeof sanitizeViewPass>>,
): PdfSheetLabels => {
  const views = sheet.views.map((v) => {
    const vr = viewResults.find((x) => x.viewId === v.viewId);
    return vr
      ? { ...v, scaleCheck: vr.scaleCheck, scaleChecks: vr.scaleChecks ?? [], storeyHeight: vr.storeyHeight ?? null }
      : v;
  });
  return {
    ...sheet,
    views,
    elements: viewResults.flatMap((v) => v.elements),
    meshReinforcement: viewResults.flatMap((v) => v.meshReinforcement),
    placements: viewResults.flatMap((v) => (v.placements ?? []).map((p) => ({ ...p, viewId: v.viewId }))),
    warnings: [...sheet.warnings, ...viewResults.flatMap((v) => v.warnings)],
  };
};

// ---------------------------------------------------------------------------
// Model calls
// ---------------------------------------------------------------------------

const parseModelJson = (text: string): unknown => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    return JSON.parse(jsonrepair(cleaned));
  }
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thrown in replay mode when a request has been written but not answered yet. */
export class PendingAnswerError extends Error {}

/**
 * Replay mode (testing without an API key): with PDF_TAKEOFF_REPLAY_DIR set,
 * each model call is written to <dir>/requests/<key>.json (prompt, schema,
 * context text, image paths) and answered from <dir>/answers/<key>.json, which
 * a person or another model writes. Nothing is sent to OpenRouter.
 */
const replayCall = async (
  dir: string,
  key: string,
  system: string,
  content: ContentPart[],
  schema: unknown,
  imagePaths: string[],
): Promise<unknown> => {
  const safe = key.replace(/[^A-Za-z0-9_.-]+/g, "_");
  const answer = path.join(dir, "answers", `${safe}.json`);
  if (fs.existsSync(answer)) return parseModelJson(await fs.promises.readFile(answer, "utf8"));
  await fs.promises.mkdir(path.join(dir, "requests"), { recursive: true });
  const text = content
    .filter((c: any) => c.type === "text")
    .map((c: any) => c.text)
    .join("\n\n");
  await fs.promises.writeFile(
    path.join(dir, "requests", `${safe}.json`),
    JSON.stringify({ key: safe, system, images: imagePaths, text, schema }, null, 2),
  );
  throw new PendingAnswerError(`answer pending (${safe})`);
};

/** Schemas the provider rejected in strict json_schema mode (for this process). */
const STRICT_SCHEMA_REJECTED = new Set<string>();

/** OpenRouter puts the provider's own error text in error.metadata.raw; the message only says "Provider returned error". */
export const providerErrorDetail = (err: unknown): string => {
  const e = (err as { error?: any })?.error;
  const raw = e?.metadata?.raw ?? e?.metadata?.reason;
  const provider = e?.metadata?.provider_name;
  const text = typeof raw === "string" ? raw : raw ? JSON.stringify(raw) : "";
  return [provider, text].filter(Boolean).join(": ").slice(0, 600);
};

/** Model and thinking of every pass (services/ai/router.ts). */
export const routeFor = createAiRouter(CONFIG.OPENROUTER_VISION_MODEL_NAME, process.env);

/**
 * Call the vision model with a JSON schema. Retries transient failures and
 * invalid JSON; if the provider rejects strict json_schema, retries with
 * json_object and the schema in the prompt. An earlier answer to the same
 * question is used again; a call the run has no money for is not made.
 */
const callModelJson = async (
  route: AiRoute,
  system: string,
  content: ContentPart[],
  schema: unknown,
  logLabel: string,
  attempts = 3,
): Promise<unknown> => {
  const { pass, model, effort } = route;
  const key = CONFIG.AI.STORE_ANSWERS ? answerKey({ model, effort, system, content, schema }) : null;
  if (key) {
    const started = Date.now();
    const answer = await storedAnswer(key);
    if (answer !== undefined) {
      recordAiCall({ pass, model, tokensIn: 0, tokensOut: 0, tokensThinking: 0, usd: 0, ms: Date.now() - started, stored: true, ok: true });
      return answer;
    }
  }
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content },
  ];
  let lastError: unknown;
  let useSchema = !STRICT_SCHEMA_REJECTED.has(pass);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const ended = currentAiRun()?.begin(route);
    try {
      const response: any = await handleOpenRouterAIRequest(
        model,
        useSchema
          ? messages
          : [
              ...messages,
              { role: "user", content: `Respond with a single JSON object matching this JSON schema:\n${JSON.stringify(schema)}` },
            ],
        {
          pass,
          max_tokens: CONFIG.AI_MAX_TOKENS.PDF_TAKEOFF,
          ...(effort ? { reasoning: { effort } } : {}),
          response_format: useSchema
            ? { type: "json_schema", json_schema: { name: pass, strict: true, schema: schema as Record<string, unknown> } }
            : { type: "json_object" },
        },
      );
      const choice = response?.choices?.[0];
      const c = choice?.message?.content;
      const text = Array.isArray(c) ? c.map((x: any) => x?.text || "").join("") : String(c || "");
      if (!text.trim()) throw new Error("Empty response from model");
      const usage = response?.usage;
      if (usage) {
        console.log(`[PDF takeoff] ${logLabel}: ${usage.prompt_tokens} in / ${usage.completion_tokens} out tokens (${model})`);
      }
      const answer = parseModelJson(text);
      // an answer that was cut off is used for what it has, but not kept
      if (key && choice?.finish_reason === "stop") await storeAnswer(key, answer);
      return answer;
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : String(err);
      const detail = providerErrorDetail(err);
      console.warn(`[PDF takeoff] ${logLabel} failed (attempt ${attempt}): ${message}${detail ? ` | ${detail}` : ""}`);
      if (useSchema && (status === 400 || /response_format|json_schema|schema/i.test(message))) {
        // the provider rejected strict mode for this schema: use json_object from now on, retry at once
        useSchema = false;
        STRICT_SCHEMA_REJECTED.add(pass);
        continue;
      }
      if (attempt < attempts) await sleep(1000 * Math.pow(2, attempt - 1));
    } finally {
      ended?.();
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI labelling failed");
};

/** One question of a pass. `check` says whether the answer of a lighter model can be used (services/ai/escalate.ts). */
export type Ask = (system: string, content: ContentPart[], pass: AiPass, schema: unknown, label: string, images: string[], check?: AnswerCheck) => Promise<unknown>;

/** `model` only to override the router, e.g. to compare two models. */
export const asker = (model: string | undefined, fileKey: string): Ask => {
  const replayDir = process.env.PDF_TAKEOFF_REPLAY_DIR;
  return (system, content, pass, schema, label, images, check) =>
    replayDir
      ? replayCall(replayDir, `${fileKey}${label}`, system, content, schema, images)
      : withEscalation(routeFor(pass, model), (route) => callModelJson(route, system, content, schema, label), check);
};

export type SheetReading = Omit<PdfSheetLabels, "elements" | "meshReinforcement">;

/** Pass 1: read one sheet (views, scales, schedules, levels, notes). Throws if the call fails. */
export const readSheet = async (
  page: PdfPageExtraction,
  model?: string,
  fileKey = "",
): Promise<SheetReading> => {
  const ask = asker(model, fileKey);
  const preview = await fs.promises.readFile(page.preview_path);
  const raw = await ask(
    SHEET_PROMPT,
    [imagePart(preview, "image/jpeg", "high"), textPart(buildSheetContext(page, CONFIG.PDF_TAKEOFF.MAX_TEXT_CHARS))],
    "sheet_reading",
    SHEET_SCHEMA,
    `sheet ${page.page_number}`,
    [page.preview_path],
    (answer) => sheetReadingProblem(answer, page),
  );
  return sanitizeSheetPass(raw, page);
};

/**
 * Pass 2: label each measurable plan view of a sheet, with the context of the
 * whole drawing set. A failed view becomes a warning.
 */
export const labelViews = async (
  page: PdfPageExtraction,
  sheet: SheetReading,
  set: PdfSetContext | undefined,
  model?: string,
  fileKey = "",
): Promise<PdfSheetLabels> => {
  const ask = asker(model, fileKey);
  const maxText = CONFIG.PDF_TAKEOFF.MAX_TEXT_CHARS;
  const warnings = [...sheet.warnings];
  const measurable = page.views.filter(
    (v) => v.polygon_count + (v.line_count || 0) > 0 && sheet.views.find((x) => x.viewId === v.id)?.measure,
  );
  const toLabel = measurable.slice(0, CONFIG.PDF_TAKEOFF.MAX_VIEWS_PER_SHEET);
  const skipped = measurable.length - toLabel.length;
  if (skipped > 0) warnings.push(`${skipped} more plan view(s) were not labelled (limit per sheet).`);

  const viewResults: Array<{ viewId: string } & ReturnType<typeof sanitizeViewPass>> = [];
  let pending: PendingAnswerError | undefined;
  for (const view of toLabel) {
    try {
      const tiles = await Promise.all(view.tiles.map((t) => fs.promises.readFile(t.path)));
      const raw = await ask(
        VIEW_PROMPT,
        [
          ...tiles.map((b) => imagePart(b, "image/png", "high")),
          textPart(buildViewContext(page, view, { ...sheet, elements: [], meshReinforcement: [] }, maxText, set)),
        ],
        "view_labels",
        VIEW_SCHEMA,
        `sheet ${page.page_number} ${view.id}`,
        view.tiles.map((t) => t.path),
      );
      viewResults.push({ viewId: view.id, ...sanitizeViewPass(raw, page, view.id) });
    } catch (err) {
      // replay mode: write every view's request before stopping
      if (err instanceof PendingAnswerError) {
        pending = pending ?? err;
        continue;
      }
      warnings.push(`AI could not label view ${view.title || view.id}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }
  if (pending) throw pending;
  return combineLabels({ ...sheet, warnings }, viewResults);
};

/** Both passes for one sheet on its own (no other sheets as context). */
export const labelSheet = async (
  page: PdfPageExtraction,
  model?: string,
  fileKey = "",
): Promise<PdfSheetLabels> => {
  const sheet = await readSheet(page, model, fileKey);
  return labelViews(page, sheet, undefined, model, fileKey);
};

// ---------------------------------------------------------------------------
// Review pass: the AI checks the finished takeoff drawn over the sheet
// ---------------------------------------------------------------------------

export const REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["issues"],
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["polygonId", "severity", "message"],
        properties: {
          polygonId: nullable("string"),
          severity: { type: "string", enum: ["error", "warning"] },
          message: { type: "string" },
        },
      },
    },
  },
} as const;

export const REVIEW_PROMPT = `You are a senior quantity surveyor checking a junior's concrete takeoff of one drawing sheet.

The image shows the sheet with every measured element drawn over it: filled outlines and lines coloured by element type, each with its id label. The table lists each measured element: id, type, tag, plan area or length, thickness/depth/height used and where that value came from, and the volume. Warnings already raised are listed too.

Report only real problems a QS must fix, most important first (max 15):
- an element measured as the wrong type, or something measured that is not structural concrete (text boxes, hatching, symbols, grid bubbles, landscaping);
- the same physical element counted twice (a slab and an overlapping raft, both edge lines of one beam);
- a thickness/height that contradicts the drawing, a schedule or a note;
- structural elements visible in the drawing that are not measured and not already listed in the warnings;
- quantities that look implausible for what is drawn.
polygonId = the element id, or null for a general issue. severity "error" = the quantity is wrong; "warning" = worth checking. Do not repeat the existing warnings. If everything looks right, return an empty list. Return only JSON matching the schema.`;

/** Steel: ask which printed texts, schedule rows and zones belong together. The answer is checked in steelTakeoff/links.ts. */
export const askSteelLinks = async (imagePath: string, context: string, label: string, model?: string, fileKey = "", check?: AnswerCheck): Promise<unknown> =>
  asker(model, fileKey)(
    steelLinkPrompt(),
    [imagePart(await fs.promises.readFile(imagePath), "image/jpeg", "high"), textPart(context)],
    "steel_links",
    STEEL_LINK_SCHEMA,
    `steel ${label}`,
    [imagePath],
    check,
  );

/** Copy the schedules the software did not recognise, cell by cell. Checked and read in pdfTakeoff/scheduleReading.ts. */
export const copySchedules = async (page: PdfPageExtraction, kinds: ReadSchedule["kind"][], model?: string, fileKey = ""): Promise<unknown> => {
  const image = await fs.promises.readFile(page.preview_path);
  return asker(model, fileKey)(
    schedulePrompt(kinds),
    [imagePart(image, "image/jpeg", "high"), textPart(buildSheetContext(page, CONFIG.PDF_TAKEOFF.MAX_TEXT_CHARS))],
    "schedule_copy",
    SCHEDULE_SCHEMA,
    `schedules ${page.page_number}`,
    [page.preview_path],
    (answer) => scheduleProblem(answer, page, kinds),
  );
};

/** Pass 3: review the computed takeoff of one sheet. */
export const reviewSheet = async (
  imagePath: string,
  tableText: string,
  pageNumber: number,
  validIds: Set<string>,
  model?: string,
  fileKey = "",
): Promise<PdfReviewIssue[]> => {
  const ask = asker(model, fileKey);
  const image = await fs.promises.readFile(imagePath);
  const raw = await ask(
    REVIEW_PROMPT,
    [imagePart(image, "image/jpeg", "high"), textPart(tableText)],
    "takeoff_review",
    REVIEW_SCHEMA,
    `review ${pageNumber}`,
    [imagePath],
    (answer) => issuesProblem(answer, validIds),
  );
  return sanitizeReview(raw, validIds);
};

export const sanitizeReview = (raw: unknown, validIds: Set<string>): PdfReviewIssue[] => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const out: PdfReviewIssue[] = [];
  for (const i of Array.isArray(r.issues) ? r.issues : []) {
    const message = str(i?.message);
    if (!message) continue;
    const id = str(i.polygonId);
    out.push({
      polygonId: id && validIds.has(id) ? id : null,
      severity: i.severity === "error" ? "error" : "warning",
      message,
    });
    if (out.length >= 15) break;
  }
  return out;
};
