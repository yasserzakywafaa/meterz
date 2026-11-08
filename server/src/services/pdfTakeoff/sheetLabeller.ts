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
import { jsonrepair } from "jsonrepair";
import CONFIG from "../../config";
import {
  ChatMessage,
  ContentPart,
  handleOpenRouterVisionRequest,
  imagePart,
  textPart,
} from "../../utils/openRouterClient";
import {
  ConfidenceLevel,
  PDF_ELEMENT_TYPES,
  PDF_VIEW_KINDS,
  PdfElementType,
  PdfPageExtraction,
  PdfSheetLabels,
  PdfSheetType,
  PdfTagDimension,
  PdfViewExtraction,
  PdfViewKind,
  PdfViewLabels,
} from "../../models/types/pdfTakeoff";
import { PT_TO_MM } from "./PdfQuantityCalculator";

const SHEET_TYPES: PdfSheetType[] = ["plan", "section", "elevation", "schedule", "detail", "title", "other"];
const CONFIDENCES: ConfidenceLevel[] = ["high", "medium", "low"];

const nullable = (type: string) => ({ type: [type, "null"] });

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
    barMark: nullable("string"),
    diameterMm: { type: "number" },
    numberOfBars: { type: "number" },
    lengthMm: { type: "number" },
    member: nullable("string"),
    elementType: nullable("string"),
  },
};

const TAG_DIM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tag", "elementType", "thicknessMm", "depthMm", "widthMm", "heightMm", "evidence"],
  properties: {
    tag: { type: "string" },
    elementType: nullable("string"),
    thicknessMm: nullable("number"),
    depthMm: nullable("number"),
    widthMm: nullable("number"),
    heightMm: nullable("number"),
    evidence: nullable("string"),
  },
};

/** Sheet pass output. */
export const SHEET_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sheetType", "title", "views", "rebarSchedule", "tagDimensions", "warnings"],
  properties: {
    sheetType: { type: "string", enum: SHEET_TYPES },
    title: nullable("string"),
    views: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["viewId", "kind", "title", "measure", "scale"],
        properties: {
          viewId: { type: "string" },
          kind: { type: "string", enum: PDF_VIEW_KINDS },
          title: nullable("string"),
          measure: { type: "boolean" },
          scale: SCALE_SCHEMA,
        },
      },
    },
    rebarSchedule: { type: "array", items: REBAR_ROW_SCHEMA },
    tagDimensions: { type: "array", items: TAG_DIM_SCHEMA },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

/** View pass output. */
export const VIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scaleCheck", "elements", "meshReinforcement", "warnings"],
  properties: {
    // Plain object with nullable fields (widely supported by strict structured
    // output); null polygonId = no check.
    scaleCheck: {
      type: "object",
      additionalProperties: false,
      required: ["polygonId", "edge", "dimensionMm"],
      properties: {
        polygonId: nullable("string"),
        edge: { type: "string", enum: ["width", "height"] },
        dimensionMm: nullable("number"),
      },
    },
    elements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["polygonId", "elementType", "tag", "thicknessMm", "heightMm", "confidence", "evidence"],
        properties: {
          polygonId: { type: "string" },
          elementType: { type: "string", enum: PDF_ELEMENT_TYPES },
          tag: nullable("string"),
          thicknessMm: nullable("number"),
          heightMm: nullable("number"),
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
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

export const SHEET_PROMPT = `You are an experienced quantity surveyor reading one sheet of a structural/architectural drawing set exported to PDF. Real sheets are dense: several drawing views, notes, schedules and a title block.

You receive a preview of the whole sheet, the drawing views that software found (id, position, nearby title/scale text, number of shapes), all text grouped by region, and tables parsed from the sheet.

Your job is to READ and CLASSIFY, never to measure or calculate.
- sheetType: what the sheet mainly is.
- views: one entry per view id given. kind: plan / section / elevation / detail / schedule / notes / other. measure = true ONLY for structural plan views whose concrete elements should be taken off (slab plans, GA plans, foundation plans). Sections, elevations and details are false: measuring them would double count. title: the view title as written.
  scale: the scale written for THAT view (e.g. "SCALE 1:50" under "SECTION A-A" -> 50). Views can have different scales. If the title block says "AS SHOWN", use each view's own scale. If a sheet-wide scale is the only one, use it for its views. Otherwise null.
- rebarSchedule: rows of bar bending schedules only: diameter, number of bars, length of ONE bar in mm. Do not compute weights.
- tagDimensions: element dimensions from schedules or notes, by tag, e.g. wall schedule "W1 RC WALL 200 3000" -> tag W1, elementType wall, thicknessMm 200, heightMm 3000; "ALL SLABS S1 200mm THICK" -> tag S1, slab, thicknessMm 200; beam "B1 300x500" -> depthMm 500, widthMm 300. Only values written on the sheet. evidence = short quote.
- warnings: anything a QS must check (unclear or conflicting scales, revision notes, "do not scale" notes, missing information).
Return only JSON matching the schema.`;

export const VIEW_PROMPT = `You are an experienced quantity surveyor labelling ONE plan view of a structural drawing.

You receive image tile(s) of the view (closed shapes outlined in red with red number labels), the list of those shapes (id, label, paper size, layer, filled/hatched flags), the text in and around the view, and context from the rest of the sheet (notes, tag dimensions).

Your job is to LABEL and READ, never to measure or calculate. Software computes all areas and volumes from the vector geometry.
- elements: only shapes that are structural concrete in this plan: slab, wall, beam, column, foundation, footing, raft, pile, plus "opening" for voids/holes/shafts/stair voids inside them. Ignore grid bubbles, symbols, text boxes, dimension marks, furniture, doors swings, rooms and anything outside the structure. Hatched or filled thin shapes are usually walls; small filled squares/rectangles at grid intersections are usually columns. Use polygon ids exactly as given; never invent ids. Do not label the same physical element twice.
- tag: the element's tag if written next to it (S1, W1, C1, B1).
- thicknessMm (slab/raft/footing/foundation thickness, or beam depth) and heightMm (wall/column/pile height): ONLY if written on the drawing or in the sheet context for that element. Otherwise null - software looks the tag up in schedules or applies a flagged default.
- evidence: quote the short text you relied on. confidence: high = tag/legend/note identifies it; medium = clear from drawing conventions; low = a guess.
- meshReinforcement: bar callouts over an element area, e.g. "T12@200 B1 & T1 BOTH WAYS" -> diameter 12, spacing 200, layers 2, directions 2, linked to the element's polygon id. A general note applying to all slabs applies to each slab element.
- scaleCheck: if a written dimension (e.g. "20000") clearly spans the full width or height of one labelled polygon, give that polygon id, edge ("width" = horizontal, "height" = vertical) and the dimension in mm. Otherwise polygonId and dimensionMm null. Only when you are sure - it verifies the scale.
- warnings: anything a QS must check in this view.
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
  }));
  const budget = Math.max(2000, maxTextChars);
  const viewText = page.views.flatMap((v) => [`-- text in/near ${v.id} --`, ...regionTexts(page, v.id).slice(0, 60)]);
  return [
    `Sheet ${page.page_number}: ${mm(page.width_pt)}x${mm(page.height_pt)} mm paper${page.paper_size ? ` (${page.paper_size})` : ""}.`,
    page.print_scale_factor
      ? `Note: the title block states another paper size; software corrects lengths by x${page.print_scale_factor}.`
      : "",
    `Views found (pos_pct = x0,y0-x1,y1 as % of sheet):\n${JSON.stringify(views)}`,
    page.title_block ? `Title block text:\n${takeText(regionTexts(page, "title_block"), budget * 0.1).join("\n")}` : "",
    `Sheet notes and other text:\n${takeText(regionTexts(page, "sheet"), budget * 0.35).join("\n")}`,
    page.tables.length ? `Tables:\n${tableText(page, budget * 0.35)}` : "",
    `View text (first lines per view):\n${takeText(viewText, budget * 0.2).join("\n")}`,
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
): string => {
  const mm = (pt: number) => Math.round(pt * PT_TO_MM);
  const vw = view.bbox[2] - view.bbox[0];
  const vh = view.bbox[3] - view.bbox[1];
  const polygons = page.polygons
    .filter((p) => p.view_id === view.id)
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
    `Text in and around this view (x%,y% within the view):\n${takeText(viewText, budget * 0.5).join("\n")}`,
    sheet.tagDimensions.length
      ? `Tag dimensions from schedules/notes on this sheet:\n${JSON.stringify(sheet.tagDimensions)}`
      : "",
    `Sheet notes:\n${takeText(regionTexts(page, "sheet"), budget * 0.25).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
};

// ---------------------------------------------------------------------------
// Sanitising the model output (never trust it blindly)
// ---------------------------------------------------------------------------

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const inRange = (v: number | null, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : null);

const sanitizeScale = (raw: any) => {
  const ratio = num(raw?.ratio);
  return {
    ratio: ratio && ratio <= 5000 ? ratio : null,
    sourceText: str(raw?.sourceText),
    confidence: oneOf<ConfidenceLevel>(raw?.confidence, CONFIDENCES, "low"),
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
    });
  }

  const rebarSchedule: PdfSheetLabels["rebarSchedule"] = [];
  for (const b of Array.isArray(r.rebarSchedule) ? r.rebarSchedule : []) {
    const d = num(b?.diameterMm);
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
      widthMm: inRange(num(t.widthMm), 50, 5000),
      heightMm: inRange(num(t.heightMm), 300, 30000),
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
    warnings,
  };
};

export const sanitizeViewPass = (
  raw: unknown,
  page: Pick<PdfPageExtraction, "polygons">,
  viewId: string,
): {
  elements: PdfSheetLabels["elements"];
  meshReinforcement: PdfSheetLabels["meshReinforcement"];
  scaleCheck: PdfViewLabels["scaleCheck"];
  warnings: string[];
} => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const validIds = new Set(page.polygons.filter((p) => (p.view_id ?? viewId) === viewId).map((p) => p.id));
  const warnings: string[] = Array.isArray(r.warnings) ? (r.warnings.map(str).filter(Boolean) as string[]) : [];

  const seen = new Set<string>();
  const elements: PdfSheetLabels["elements"] = [];
  for (const e of Array.isArray(r.elements) ? r.elements : []) {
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
      confidence: oneOf<ConfidenceLevel>(e.confidence, CONFIDENCES, "low"),
      evidence: str(e.evidence),
    });
  }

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

  let scaleCheck: PdfViewLabels["scaleCheck"] = null;
  const sc = r.scaleCheck;
  if (sc && sc.polygonId && validIds.has(sc.polygonId) && num(sc.dimensionMm)) {
    scaleCheck = { polygonId: sc.polygonId, edge: sc.edge === "height" ? "height" : "width", dimensionMm: num(sc.dimensionMm)! };
  }
  return { elements, meshReinforcement, scaleCheck, warnings };
};

/** Combine the sheet pass and the view passes into one PdfSheetLabels. */
export const combineLabels = (
  sheet: Omit<PdfSheetLabels, "elements" | "meshReinforcement">,
  viewResults: Array<{ viewId: string } & ReturnType<typeof sanitizeViewPass>>,
): PdfSheetLabels => {
  const views = sheet.views.map((v) => {
    const vr = viewResults.find((x) => x.viewId === v.viewId);
    return vr ? { ...v, scaleCheck: vr.scaleCheck } : v;
  });
  return {
    ...sheet,
    views,
    elements: viewResults.flatMap((v) => v.elements),
    meshReinforcement: viewResults.flatMap((v) => v.meshReinforcement),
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

/**
 * Call the vision model with a JSON schema. Retries transient failures and
 * invalid JSON; if the provider rejects strict json_schema, retries with
 * json_object and the schema in the prompt.
 */
const callModelJson = async (
  model: string,
  system: string,
  content: ContentPart[],
  schemaName: string,
  schema: unknown,
  logLabel: string,
  attempts = 3,
): Promise<unknown> => {
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content },
  ];
  let lastError: unknown;
  let useSchema = true;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response: any = await handleOpenRouterVisionRequest(
        model,
        useSchema
          ? messages
          : [
              ...messages,
              { role: "user", content: `Respond with a single JSON object matching this JSON schema:\n${JSON.stringify(schema)}` },
            ],
        {
          max_tokens: CONFIG.AI_MAX_TOKENS.PDF_TAKEOFF,
          response_format: useSchema
            ? { type: "json_schema", json_schema: { name: schemaName, strict: true, schema: schema as Record<string, unknown> } }
            : { type: "json_object" },
        },
      );
      const c = response?.choices?.[0]?.message?.content;
      const text = Array.isArray(c) ? c.map((x: any) => x?.text || "").join("") : String(c || "");
      if (!text.trim()) throw new Error("Empty response from model");
      const usage = response?.usage;
      if (usage) {
        console.log(`[PDF takeoff] ${logLabel}: ${usage.prompt_tokens} in / ${usage.completion_tokens} out tokens (${model})`);
      }
      return parseModelJson(text);
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : String(err);
      if (useSchema && (status === 400 || /response_format|json_schema|schema/i.test(message))) useSchema = false;
      console.warn(`[PDF takeoff] ${logLabel} failed (attempt ${attempt}):`, message);
      if (attempt < attempts) await sleep(1000 * Math.pow(2, attempt - 1));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI labelling failed");
};

/**
 * Label one sheet: sheet pass, then one view pass per measurable plan view.
 * Throws only if the sheet pass fails; a failed view pass becomes a warning.
 */
export const labelSheet = async (
  page: PdfPageExtraction,
  model: string = CONFIG.OPENROUTER_VISION_MODEL_NAME,
): Promise<PdfSheetLabels> => {
  const maxText = CONFIG.PDF_TAKEOFF.MAX_TEXT_CHARS;
  const preview = await fs.promises.readFile(page.preview_path);
  const sheetRaw = await callModelJson(
    model,
    SHEET_PROMPT,
    [imagePart(preview, "image/jpeg", "high"), textPart(buildSheetContext(page, maxText))],
    "sheet_reading",
    SHEET_SCHEMA,
    `sheet ${page.page_number}`,
  );
  const sheet = sanitizeSheetPass(sheetRaw, page);

  const toLabel = page.views
    .filter((v) => v.polygon_count > 0 && sheet.views.find((x) => x.viewId === v.id)?.measure)
    .slice(0, CONFIG.PDF_TAKEOFF.MAX_VIEWS_PER_SHEET);
  const skipped = page.views.filter((v) => v.polygon_count > 0 && sheet.views.find((x) => x.viewId === v.id)?.measure).length - toLabel.length;
  if (skipped > 0) sheet.warnings.push(`${skipped} more plan view(s) were not labelled (limit per sheet).`);

  const viewResults: Array<{ viewId: string } & ReturnType<typeof sanitizeViewPass>> = [];
  for (const view of toLabel) {
    try {
      const tiles = await Promise.all(view.tiles.map((t) => fs.promises.readFile(t.path)));
      const raw = await callModelJson(
        model,
        VIEW_PROMPT,
        [...tiles.map((b) => imagePart(b, "image/png", "high")), textPart(buildViewContext(page, view, { ...sheet, elements: [], meshReinforcement: [] }, maxText))],
        "view_labels",
        VIEW_SCHEMA,
        `sheet ${page.page_number} ${view.id}`,
      );
      viewResults.push({ viewId: view.id, ...sanitizeViewPass(raw, page, view.id) });
    } catch (err) {
      sheet.warnings.push(
        `AI could not label view ${view.title || view.id}: ${err instanceof Error ? err.message : "unknown error"}`,
      );
    }
  }
  return combineLabels(sheet, viewResults);
};
