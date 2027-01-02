/**
 * Hybrid DWG takeoff: AI reads, code measures and calculates.
 *
 * 1. Python (dwg_hybrid.py, via the parser's --hybrid-dir) writes per view: plain renders, the exact
 *    text inside the view, and per-layer measurements (closed outline areas, linework lengths).
 * 2. Read pass: one vision call per view (capped by DWG_HYBRID_MAX_VIEWS for the whole upload).
 *    The model says what the view is and lists the element groups it can read (schedule rows,
 *    tag counts, thicknesses, bars), pointing at layers instead of measuring.
 * 3. Merge pass: one text-only call turns the per-view readings into one element list for the
 *    whole set (counts from plans, sizes from schedules, heights from levels, no double counting).
 * 4. calculator.ts computes every volume and bar weight from those elements and the measurements.
 *
 * About views + 1 calls per upload. Replay mode (PDF_TAKEOFF_REPLAY_DIR) answers calls from files.
 */

import fs from "fs";
import CONFIG from "../../config";
import { imagePart, textPart } from "../../utils/openRouterClient";
import { AiLimitError, currentAiRun } from "../ai/run";
import { asker, PendingAnswerError, routeFor } from "../pdfTakeoff/sheetLabeller";
import { computeAll, sanitizeElement, type HybridElement, type HybridLine, type HybridTotals, type LayerMeasure, type ViewMeasures } from "./calculator";
import { MERGE_PROMPT, MERGE_SCHEMA, READ_PROMPT, READ_SCHEMA, VIEW_KINDS } from "./schema";

export interface HybridPackageView {
  id: string;
  title: string;
  size_m: [number, number];
  tiles: string[];
  /** repeated short strings with their count ("C3 x5") */
  tags: string[];
  /** text in rows, cells separated by " | " */
  texts: string[];
  layers: LayerMeasure[];
  /** bars the software measured from callouts in this view (kg, before laps) */
  callout_kg?: number;
  callout_n?: number;
  /** for the picture beside the quantities only (services/drawings/cad.ts): never sent to the AI, never measured */
  pictures?: Array<{ path: string; clip: [number, number, number, number] }>;
  shapes?: Record<string, { outlines: Array<{ points: number[][]; holes: number[][][] }>; lines: number[][][] }>;
  tag_places?: Array<{ tag: string; at: [number, number, number, number] }>;
}

export interface HybridPackage {
  file: string;
  unit_m: number;
  views: HybridPackageView[];
}

export interface HybridViewReading {
  ref: string;
  view_kind: string;
  title: string;
  floor: string;
  level_m: number;
  repeats: number;
  elements: HybridElement[];
  missing: string[];
  notes: string;
}

export interface HybridTakeoff {
  model: string;
  calls: number;
  viewsRead: number;
  viewsSkipped: number;
  views: Array<Pick<HybridViewReading, "ref" | "view_kind" | "title" | "floor">>;
  lines: HybridLine[];
  totals: HybridTotals;
  missing: string[];
  assumptions: string[];
  warnings: string[];
  /** which hybrid totals replaced the code-only ones (set by QtoService) */
  used?: { concrete: boolean; steel: boolean };
}

const s = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const strings = (v: unknown, max = 20) => (Array.isArray(v) ? v.map((x) => s(x)).filter(Boolean).slice(0, max) : []);

export const sanitizeReading = (raw: unknown, ref: string): HybridViewReading => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  return {
    ref,
    view_kind: (VIEW_KINDS as readonly string[]).includes(r.view_kind) ? r.view_kind : "other",
    title: s(r.title, 120),
    floor: s(r.floor, 40),
    level_m: n(r.level_m),
    repeats: Math.max(1, Math.round(n(r.repeats)) || 1),
    elements: (Array.isArray(r.elements) ? r.elements : []).map(sanitizeElement).filter((e): e is HybridElement => !!e).slice(0, 80),
    missing: strings(r.missing),
    notes: s(r.notes, 1000),
  };
};

/** One layer row of the measurement table (also used in the merge input). */
export const layerRow = (l: LayerMeasure): string => {
  const extra: string[] = [];
  if (l.outline_n) extra.push(`outlines its lines form: ${l.outline_n}, ${l.outline_m2} m2 (innermost ${l.inner_m2} m2)`);
  for (const o of l.outside || []) extra.push(`outside ${o.layer}: ${o.inner_m} m (outside its outer outlines ${o.outer_m} m)`);
  return [`${l.layer} | ${l.closed_n} | ${l.closed_m2} | ${l.closed_top_m2.join(", ")} | ${l.open_m} | ${l.lines_area_m2 || 0}`, ...extra].join(" | ");
};

/** The text block sent with a view: its strings and the layer measurements. */
export const viewContext = (pkg: HybridPackage, view: HybridPackageView, maxChars: number): string => {
  const lines = [
    `View id (use as measure_ref): ${pkg.file}#${view.id}`,
    `Plan size: ${view.size_m[0]} × ${view.size_m[1]} m`,
    `Reinforcement the software measured from bar callouts in this view: ${view.callout_kg || 0} kg from ${view.callout_n || 0} callouts (bar role "callouts").`,
    "",
    "Layers measured by the software in this view (layer | closed outlines | closed total m2 | largest m2 | open linework m | area enclosed by the linework m2 | then, where found: the outlines its loose lines form once gaps under crossing members are closed, and its linework length outside another layer's outlines, for clip_layer):",
    ...view.layers.map(layerRow),
    "",
    "Repeated tags in this view (count on the plan):",
    (view.tags || []).join(", ") || "none",
    "",
    "Text in this view, row by row (cells left to right, separated by |):",
    view.texts.join("\n"),
  ];
  const t = lines.join("\n");
  return t.length > maxChars ? `${t.slice(0, maxChars)}\n… (truncated)` : t;
};

const BAR_RE = /\b\d*[TRY]\d{1,2}\b|@\s*\d{2,3}|\b[TRY]\d{1,2}-\d{2,3}\b/g;
/** a schedule: the word in a title-like row, not "TOP REINFORCEMENT" inside a section */
const SCHEDULE_RE = /\b(SCHEDULE|TABLE)\b/i;
const PLAN_TITLE_RE = /\b(PLAN|LAYOUT|FRAMING|AXES|GRID)\b/i;
const NOT_PLAN_RE = /\b(SECTION|DETAIL|ELEVATION|SCHEDULE|TABLE)\b/i;

/** How much a view is worth reading: bar notation and schedules first, then tags, text and geometry. */
export const viewScore = (v: HybridPackageView): number => {
  const text = v.texts.join("\n");
  const bars = (text.match(BAR_RE) || []).length;
  return 2 * bars + (SCHEDULE_RE.test(text) ? 150 : 0) + 3 * (v.tags || []).length + v.texts.length + 2 * v.layers.length;
};

/**
 * A plan (foundation, columns, framing): quantities are counted and measured on plans, so they are
 * read before any section or detail. Titled as a plan, or (untitled) large next to the file's
 * other views.
 */
export const isPlanView = (v: HybridPackageView, fileViews: HybridPackageView[]): boolean => {
  if (NOT_PLAN_RE.test(v.title || "")) return false;
  if (PLAN_TITLE_RE.test(v.title || "")) return true;
  if (fileViews.length < 2) return false;
  const area = (x: HybridPackageView) => (x.size_m?.[0] || 0) * (x.size_m?.[1] || 0);
  const largest = Math.max(...fileViews.map(area));
  return largest > 0 && area(v) >= 0.4 * largest && (v.tags || []).length >= 3;
};

/** Which views to read when the upload has more than the cap: plans, then each file's best view, then by score. */
export const pickViews = (pkgs: HybridPackage[], max: number) => {
  const all = pkgs.flatMap((p) => p.views.map((v) => ({ pkg: p, view: v, score: viewScore(v), plan: isPlanView(v, p.views) })));
  const byScore = [...all].sort((a, b) => b.score - a.score);
  const keep = new Set<(typeof all)[number]>();
  for (const x of byScore.filter((y) => y.plan)) if (keep.size < max) keep.add(x);
  // every file's best view next (a schedule sheet split into small pieces still gets read), then by score
  const firsts = pkgs
    .map((p) => byScore.find((x) => x.pkg === p && !keep.has(x)))
    .filter((x): x is (typeof all)[number] => !!x)
    .sort((a, b) => b.score - a.score);
  for (const x of firsts) if (keep.size < max) keep.add(x);
  for (const x of byScore) {
    if (keep.size >= max) break;
    keep.add(x);
  }
  return { read: all.filter((x) => keep.has(x)), skipped: all.length - keep.size };
};

const pool = async <T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> => {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
};

export const loadPackage = async (p: string): Promise<HybridPackage> => JSON.parse(await fs.promises.readFile(p, "utf8"));

/**
 * Run the read and merge passes over every file of an upload and compute the takeoff.
 * Throws PendingAnswerError in replay mode while answers are missing.
 */
export const runHybridTakeoff = async (
  pkgs: HybridPackage[],
  options: { model?: string; key?: string } = {},
): Promise<HybridTakeoff> => {
  const cfg = CONFIG.DWG_HYBRID;
  const model = options.model || CONFIG.OPENROUTER_VISION_MODEL_NAME;
  const ask = asker(options.model, `hybrid-${options.key || "set"}`);
  const warnings: string[] = [];
  const { read, skipped } = pickViews(pkgs, cfg.MAX_VIEWS);
  if (skipped) warnings.push(`${skipped} view(s) not read (limit ${cfg.MAX_VIEWS} per upload).`);

  // the merge turns the readings into quantities: without it they are worth nothing, so its price is kept free
  const run = currentAiRun();
  run?.atLeastSheets(read.length);
  run?.hold(routeFor("dwg_hybrid_merge", options.model));

  let pending: PendingAnswerError | undefined;
  let notRead = 0;
  const readings = (
    await pool(read, cfg.CONCURRENCY, async ({ pkg, view }) => {
      const ref = `${pkg.file}#${view.id}`;
      try {
        const images = await Promise.all(view.tiles.map((t) => fs.promises.readFile(t)));
        const raw = await ask(
          READ_PROMPT,
          [...images.map((b) => imagePart(b, "image/jpeg", "high")), textPart(viewContext(pkg, view, cfg.MAX_TEXT_CHARS))],
          "dwg_hybrid_read",
          READ_SCHEMA,
          ` read ${ref}`,
          view.tiles,
        );
        return sanitizeReading(raw, ref);
      } catch (err) {
        if (err instanceof PendingAnswerError) pending = pending ?? err;
        else if (err instanceof AiLimitError) notRead++;
        else warnings.push(`AI could not read ${ref}: ${err instanceof Error ? err.message : "unknown error"}`);
        return null;
      }
    })
  ).filter((r): r is HybridViewReading => !!r);
  if (pending) throw pending;
  if (notRead) warnings.push(`${notRead} view(s) not read: ${new AiLimitError().message}.`);

  const measures = new Map<string, ViewMeasures>();
  for (const p of pkgs) for (const v of p.views) measures.set(`${p.file}#${v.id}`, { layers: v.layers, callout_kg: v.callout_kg || 0 });

  const useful = readings.filter((r) => r.view_kind !== "architectural" && (r.elements.length || r.notes || r.missing.length));
  const mergeInput = useful
    .map((r) => {
      const m = measures.get(r.ref);
      const callouts = m?.callout_kg ? `${m.callout_kg} kg measured from callouts` : "";
      const layers = (m?.layers || []).slice(0, 15).map(layerRow);
      return JSON.stringify({ ...r, callouts, layers });
    })
    .join("\n\n");
  const raw = (await ask(MERGE_PROMPT, [textPart(mergeInput.slice(0, cfg.MAX_MERGE_CHARS))], "dwg_hybrid_merge", MERGE_SCHEMA, " merge", [])) as Record<string, any>;
  const elements = (Array.isArray(raw?.elements) ? raw.elements : []).map(sanitizeElement).filter((e: HybridElement | null): e is HybridElement => !!e);
  const { lines, totals } = computeAll(elements, measures);
  const missing = [...new Set([...strings(raw?.missing, 30), ...useful.flatMap((r) => r.missing)])].slice(0, 30);

  return {
    model,
    calls: read.length - notRead + 1,
    viewsRead: readings.length,
    viewsSkipped: skipped + notRead,
    views: readings.map(({ ref, view_kind, title, floor }) => ({ ref, view_kind, title, floor })),
    lines,
    totals,
    missing,
    assumptions: strings(raw?.assumptions, 30),
    warnings,
  };
};
