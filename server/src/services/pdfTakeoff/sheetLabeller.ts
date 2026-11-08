/**
 * AI labelling of one drawing sheet.
 *
 * The model receives the sheet image with numbered polygons drawn on it, plus
 * the extracted text and polygon list. It returns which polygon is which
 * structural element, the drawing scale, written thicknesses/heights, bar
 * schedules and mesh callouts. It does NOT measure or calculate anything.
 */

import fs from "fs";
import { jsonrepair } from "jsonrepair";
import CONFIG from "../../config";
import {
  ChatMessage,
  handleOpenRouterVisionRequest,
  imagePart,
  textPart,
} from "../../utils/openRouterClient";
import {
  ConfidenceLevel,
  PDF_ELEMENT_TYPES,
  PdfElementType,
  PdfPageExtraction,
  PdfSheetLabels,
  PdfSheetType,
} from "../../models/types/pdfTakeoff";
import { PT_TO_MM } from "./PdfQuantityCalculator";

const SHEET_TYPES: PdfSheetType[] = ["plan", "section", "elevation", "schedule", "detail", "title", "other"];
const CONFIDENCES: ConfidenceLevel[] = ["high", "medium", "low"];

const nullable = (type: string) => ({ type: [type, "null"] });

/** JSON schema used for structured output (strict mode: all keys required). */
export const SHEET_LABELS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sheetType", "title", "scale", "scaleCheck", "elements", "meshReinforcement", "rebarSchedule", "warnings"],
  properties: {
    sheetType: { type: "string", enum: SHEET_TYPES },
    title: nullable("string"),
    scale: {
      type: "object",
      additionalProperties: false,
      required: ["ratio", "sourceText", "confidence"],
      properties: {
        ratio: nullable("number"),
        sourceText: nullable("string"),
        confidence: { type: "string", enum: CONFIDENCES },
      },
    },
    // Kept as a plain object with nullable fields (widely supported by
    // strict structured-output implementations); null polygonId = no check.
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
    rebarSchedule: {
      type: "array",
      items: {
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
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

export const SYSTEM_PROMPT = `You are an experienced quantity surveyor reading one sheet of a structural/architectural drawing set exported to PDF.

You receive:
1. An image of the sheet. Closed shapes found in the vector geometry are outlined in red and carry a red number label.
2. The list of those shapes ("polygons"): id, label number, paper size in mm, layer name.
3. The text found on the sheet with its position.

Your job is to LABEL and READ, never to measure or calculate. Software computes all areas and volumes from the vector geometry.

Rules:
- sheetType: what the sheet mainly is.
- scale: the drawing scale written on the sheet for the main view (e.g. "SCALE 1:100" -> ratio 100). If several views have different scales, use the scale of the plan view whose elements you label and add a warning. If no scale is written, ratio = null.
- scaleCheck: if a written dimension (e.g. "12000") clearly spans the full width or height of one labelled polygon, give that polygon id, which edge ("width" = horizontal, "height" = vertical) and the dimension in mm. Otherwise set polygonId and dimensionMm to null. This is used to verify the scale, so only give it when you are sure.
- elements: only polygons that are structural concrete in PLAN view: slab, wall, beam, column, foundation, footing, raft, pile, plus "opening" for voids/holes/shafts/stairs voids inside them. Ignore title blocks, borders, tables, text boxes, hatching fragments, furniture, dimension marks and anything in section/elevation views (those would double count). Use polygon ids exactly as given; never invent ids. Do not label the same physical element twice.
- thicknessMm: slab/raft/footing/foundation thickness, or overall beam depth, ONLY if written on the drawing (notes, tags, schedules, legend). heightMm: wall/column/pile height ONLY if written (e.g. storey height note). Otherwise null - software applies a default and flags it.
- evidence: quote the short text you relied on.
- confidence: high = tag/legend/note explicitly identifies it; medium = clear from drawing conventions; low = a guess.
- meshReinforcement: bar callouts that apply over an area of a labelled element, e.g. "T12@200 B1 & T1 BOTH WAYS" -> diameter 12, spacing 200, layers 2 (top+bottom), directions 2. Link to the element's polygon id.
- rebarSchedule: rows of a bar bending schedule table only, with bar diameter, number of bars and length of one bar in mm. Do not compute weights.
- warnings: anything a QS must check (unclear scale, revision clouds, elements drawn elsewhere, shapes missing from the outlines, etc.).
Return only JSON matching the schema.`;

const pct = (v: number, total: number) => Math.round((v / Math.max(total, 1)) * 100);

/** Compact text description of a page for the model. */
export const buildSheetContext = (page: PdfPageExtraction, maxTextChars: number): string => {
  const mm = (pt: number) => Math.round(pt * PT_TO_MM);
  const polygons = page.polygons.map((p) => ({
    id: p.id,
    label: p.label,
    paper_mm: `${mm(p.bbox[2] - p.bbox[0])}x${mm(p.bbox[3] - p.bbox[1])}`,
    pos_pct: `${pct(p.centroid[0], page.width_pt)},${pct(p.centroid[1], page.height_pt)}`,
    vertices: p.vertex_count,
    layer: p.layer || undefined,
    filled: p.filled || undefined,
  }));

  let textBudget = maxTextChars;
  const texts: string[] = [];
  for (const t of page.texts) {
    const line = `[${pct(t.bbox[0], page.width_pt)},${pct(t.bbox[1], page.height_pt)}] ${t.text}`;
    if (line.length > textBudget) break;
    texts.push(line);
    textBudget -= line.length + 1;
  }

  return [
    `Sheet ${page.page_number}: ${mm(page.width_pt)}x${mm(page.height_pt)} mm paper${
      page.paper_size ? ` (${page.paper_size})` : ""
    }.`,
    page.scale_candidates.length
      ? `Scale-like text found: ${page.scale_candidates.map((c) => JSON.stringify(c.text)).join(", ")}`
      : "No scale-like text found by the parser.",
    page.layers.length ? `PDF layers: ${page.layers.join(", ")}` : "",
    page.polygons_truncated
      ? `Note: only the ${page.polygons.length} largest of ${page.polygon_count_total} shapes are outlined.`
      : "",
    `Polygons (pos_pct = x%,y% of sheet from top-left):\n${JSON.stringify(polygons)}`,
    `Text (x%,y% then text):\n${texts.join("\n")}`,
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

export const sanitizeSheetLabels = (
  raw: unknown,
  page: Pick<PdfPageExtraction, "index" | "polygons">,
): PdfSheetLabels => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const validIds = new Set(page.polygons.map((p) => p.id));
  const warnings: string[] = Array.isArray(r.warnings) ? r.warnings.map(str).filter(Boolean) as string[] : [];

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
    const elementType = oneOf<PdfElementType>(e.elementType, PDF_ELEMENT_TYPES, "other");
    // reject absurd dimensions (likely misreads)
    const thickness = num(e.thicknessMm);
    const height = num(e.heightMm);
    elements.push({
      polygonId: id,
      elementType,
      tag: str(e.tag),
      thicknessMm: thickness && thickness >= 50 && thickness <= 5000 ? thickness : null,
      heightMm: height && height >= 300 && height <= 30000 ? height : null,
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

  const ratio = num(r.scale?.ratio);
  let scaleCheck: PdfSheetLabels["scaleCheck"] = null;
  if (r.scaleCheck && r.scaleCheck.polygonId && validIds.has(r.scaleCheck.polygonId) && num(r.scaleCheck.dimensionMm)) {
    scaleCheck = {
      polygonId: r.scaleCheck.polygonId,
      edge: r.scaleCheck.edge === "height" ? "height" : "width",
      dimensionMm: num(r.scaleCheck.dimensionMm)!,
    };
  }

  return {
    pageIndex: page.index,
    sheetType: oneOf<PdfSheetType>(r.sheetType, SHEET_TYPES, "other"),
    title: str(r.title),
    scale: {
      ratio: ratio && ratio <= 5000 ? ratio : null,
      sourceText: str(r.scale?.sourceText),
      confidence: oneOf<ConfidenceLevel>(r.scale?.confidence, CONFIDENCES, "low"),
    },
    scaleCheck,
    elements,
    meshReinforcement,
    rebarSchedule,
    warnings,
  };
};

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
 * Ask the vision model to label one sheet. Retries transient failures and
 * invalid JSON. Throws if every attempt fails.
 */
export const labelSheet = async (
  page: PdfPageExtraction,
  model: string = CONFIG.OPENROUTER_VISION_MODEL_NAME,
  attempts = 3,
): Promise<PdfSheetLabels> => {
  const image = await fs.promises.readFile(page.image_path);
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        imagePart(image, "image/png", "high"),
        textPart(buildSheetContext(page, CONFIG.PDF_TAKEOFF.MAX_TEXT_CHARS)),
      ],
    },
  ];

  let lastError: unknown;
  // If the provider rejects strict json_schema, fall back to json_object with the
  // schema in the prompt; output goes through the sanitiser either way.
  let useSchema = true;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response: any = await handleOpenRouterVisionRequest(
        model,
        useSchema
          ? messages
          : [
              ...messages,
              {
                role: "user",
                content: `Respond with a single JSON object matching this JSON schema:\n${JSON.stringify(SHEET_LABELS_SCHEMA)}`,
              },
            ],
        {
          max_tokens: CONFIG.AI_MAX_TOKENS.PDF_TAKEOFF,
          response_format: useSchema
            ? {
                type: "json_schema",
                json_schema: { name: "sheet_labels", strict: true, schema: SHEET_LABELS_SCHEMA as any },
              }
            : { type: "json_object" },
        },
      );
      const content = response?.choices?.[0]?.message?.content;
      const text = Array.isArray(content)
        ? content.map((c: any) => c?.text || "").join("")
        : String(content || "");
      if (!text.trim()) throw new Error("Empty response from model");
      const usage = response?.usage;
      if (usage) {
        console.log(
          `[PDF takeoff] sheet ${page.page_number}: ${usage.prompt_tokens} in / ${usage.completion_tokens} out tokens (${model})`,
        );
      }
      return sanitizeSheetLabels(parseModelJson(text), page);
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : String(err);
      if (useSchema && (status === 400 || /response_format|json_schema|schema/i.test(message))) {
        useSchema = false;
      }
      console.warn(`[PDF takeoff] labelling sheet ${page.page_number} failed (attempt ${attempt}):`, message);
      if (attempt < attempts) await sleep(1000 * Math.pow(2, attempt - 1));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI labelling failed");
};
