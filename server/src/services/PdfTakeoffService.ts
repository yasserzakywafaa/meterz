/**
 * PDF + AI quantity takeoff.
 *
 *   vector PDFs ──(Python/PyMuPDF)──> polygons, text, scale candidates, labelled images
 *     ──(steelTakeoff, no AI)──> steel, shown at once; the rest follows
 *     ──(AI pass 1, every sheet of every file)──> views, scales, schedules, levels, notes
 *     ──(set context: the whole drawing set)──> schedules/heights/notes shared by all sheets
 *     ──(AI pass 2, each plan view)──> element labels + positions of unoutlined elements
 *     ──(placement + PdfQuantityCalculator)──> quantities, BOQ items, confidence
 *     ──(AI steel links, beside pass 1, only plans with something left to join)──> steelTakeoff: bars,
 *        beams, columns and footings by the Meterz steel rules, replacing rate-based steel
 *     ──(AI copies schedule cells, only when marks on the plans have no schedule row)──> read by code
 *     ──(AI pass 3, takeoff drawn over the sheets where something looks wrong)──> review issues ──> recompute
 *
 * What the AI may cost is limited per run (services/ai/run.ts). At the limit the takeoff carries on
 * without the missing answers and says what was not read (`limited`).
 *
 * The result has the same AggregatedBoqResult shape as the DWG pipeline, plus a
 * `pdfTakeoff` block with the reviewable drafts so the QS can correct labels
 * and recompute without calling the AI again.
 */

import fs from "fs";
import os from "os";
import path from "path";
import CONFIG from "../config";
import { aggregateResults, AggregatedBoqResult, FileResult, TenderMetadata } from "./QtoService";
import { extractPdf } from "./pdfTakeoff/pdfExtractor";
import { execFile } from "child_process";
import { askSteelLinks, copySchedules, labelViews, PendingAnswerError, readSheet, reviewSheet, routeFor, SheetReading } from "./pdfTakeoff/sheetLabeller";
import { computePdfTakeoff, PdfComputation, sheetPrintFactor } from "./pdfTakeoff/PdfQuantityCalculator";
import { chooseSheets, codeLabels, whatToRead, type SheetToRead } from "./pdfTakeoff/codeReading";
import { copiedTables, missingSchedules, readCopied, scheduleSheets } from "./pdfTakeoff/scheduleReading";
import { floorsNamed, type ReadSchedule } from "./steelTakeoff";
import { reviewReasons } from "./pdfTakeoff/reviewChoice";
import { buildSetContext, setContextFromDrafts } from "./pdfTakeoff/setContext";
import { countViewTags, placeElements } from "./pdfTakeoff/placement";
import { draftRebar, linkPage, sheetNames, steelOfDrafts, steelPerFile, steelPreview, type SteelForSet, type SteelPreview } from "./pdfTakeoff/steelForSet";
import { drawPage, lightEnough, MAX_DRAWINGS, pictureOf, picturesFor, shapesForPicture, type Drawing, type Picture } from "./drawings";
import { applyCorrections, type Correction, type CorrectionInput } from "./pdfTakeoff/corrections";
import type { AnswerCheck } from "./ai/escalate";
import { AiLimitError, aiAnswers, currentAiRun } from "./ai/run";
import { withAllowance } from "./boq/allowanceLine";
import { basisText, missingFrom } from "./boq/boqDocument";
import type { TakeoffFile } from "./boq/takeoffWorkbook";
import type {
  PdfDraftPage,
  PdfDraftView,
  PdfElementResult,
  PdfExtractionResult,
  PdfPageExtraction,
  PdfPageScaleResult,
  PdfReviewIssue,
  PdfSetContext,
  PdfSheetLabels,
  PdfTakeoffDraft,
  PdfTakeoffOptions,
} from "../models/types/pdfTakeoff";

export interface PdfTakeoffFileDetail {
  fileName: string;
  draft: PdfTakeoffDraft;
  elements: PdfElementResult[];
  pageScales: PdfPageScaleResult[];
  warnings: string[];
}

export interface PdfTakeoffResponse extends AggregatedBoqResult {
  pdfTakeoff: {
    model: string;
    files: PdfTakeoffFileDetail[];
  };
  /** Steel by the Meterz steel rules, line by line; null when the drawings have none to read. */
  steel: SteelForSet | null;
  /** Everything corrected in the review so far, the newest last (see pdfTakeoff/corrections.ts). */
  corrections?: Correction[];
  /** The uploaded drawings with the place of every element (first result only, not on a recompute). */
  drawings?: Drawing[];
  /** What the AI did not read because the takeoff reached its limit (first result only). */
  limited?: PdfTakeoffLimited;
}

/** The BOQ with the allowance as its last line. The totals above it stay what was counted. */
const withSteelAllowance = (result: AggregatedBoqResult, steel: SteelForSet | null): AggregatedBoqResult => ({
  ...result,
  missing: missingFrom({ steel }),
  basis: steel ? basisText(steel) : undefined,
  mergedBoq: { ...result.mergedBoq, items: withAllowance(result.mergedBoq.items, steel?.allowance, steel?.assumed) },
});

/** The AI steps, injectable for tests. */
export interface PdfAiSteps {
  readSheet: (page: PdfPageExtraction, fileName: string) => Promise<SheetReading>;
  labelViews: (page: PdfPageExtraction, sheet: SheetReading, set: PdfSetContext, fileName: string) => Promise<PdfSheetLabels>;
  /** Steel: copy the cells of schedules the software did not recognise (see pdfTakeoff/scheduleReading.ts). */
  copySchedules?: (page: PdfPageExtraction, kinds: ReadSchedule["kind"][], fileName: string) => Promise<unknown>;
  review?: (imagePath: string, table: string, pageNumber: number, validIds: Set<string>, fileName: string) => Promise<PdfReviewIssue[]>;
  /** Steel: point at the ids that belong together (see steelTakeoff/links.ts). */
  linkSteel?: (imagePath: string, context: string, label: string, fileName: string, check?: AnswerCheck) => Promise<unknown>;
}

/**
 * A picture of every drawing with the place of each element. The plans with bars have one already; the rest is
 * pictured here. A picture that fails is left out: the quantities do not need it.
 */
const drawingsOf = async <J extends { name: string; pdfPath: string; outDir: string; extraction?: PdfExtractionResult }>(
  jobs: J[], drafts: Array<PdfTakeoffDraft | null>, nameOf: (job: J) => string, plansOf: (page: PdfPageExtraction) => Picture[],
): Promise<Drawing[]> => {
  const sheets = jobs.flatMap((job, k) => (job.extraction?.pages ?? []).map((page) => ({ job, page, draft: drafts[k]?.pages.find((p) => p.pageIndex === page.index), have: plansOf(page) })));
  let room = MAX_DRAWINGS - sheets.reduce((n, s) => n + s.have.length, 0);
  const made = await mapLimit(sheets, CONFIG.PDF_TAKEOFF.CONCURRENCY, async ({ job, page, draft, have }) => {
    const wanted = picturesFor(page, draft, have).slice(0, Math.max(0, room));
    room -= wanted.length;
    const more: Picture[] = [];
    for (const { view, title, clip } of wanted) {
      const file = path.join(job.outDir, `sheet_p${page.page_number}_${view || "all"}.jpg`);
      try {
        await drawPage(job.pdfPath, page.index, { clip, items: [], long_side: 2200, quality: 65 }, file);
        more.push({ sheet: nameOf(job), page: page.page_number, view, title, ...(await pictureOf(file, clip)) });
      } catch (err) {
        console.warn(`[PDF takeoff] no picture of ${job.name}, page ${page.page_number}: ${errText(err)}`);
      }
    }
    return [...have, ...more]
      .sort((a, b) => a.view.localeCompare(b.view, "en", { numeric: true }))
      .map((p): Drawing => ({ ...p, title: p.title || draft?.title || "", file: job.name, shapes: shapesForPicture(draft, p) }));
  });
  return lightEnough(made.flat());
};

/** Run async tasks with a concurrency limit, preserving order. */
const mapLimit = async <T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
};

const emptyLabels = (pageIndex: number, warning: string): PdfSheetLabels => ({
  pageIndex,
  sheetType: "other",
  title: null,
  views: [],
  elements: [],
  meshReinforcement: [],
  rebarSchedule: [],
  tagDimensions: [],
  warnings: [warning],
});

/** Views for the draft: AI classification merged with what the extractor found. */
const draftViews = (page: PdfExtractionResult["pages"][number], l: PdfSheetLabels): PdfDraftView[] =>
  page.views.map((v) => {
    const lv = l.views.find((x) => x.viewId === v.id);
    let scale: PdfDraftView["scale"] = lv
      ? { ...lv.scale, source: "ai" }
      : { ratio: null, sourceText: null, confidence: "low", source: "ai" };
    if (!scale.ratio) {
      // Parser fallback: a single clear scale written for the view, else a
      // single explicit "SCALE ..." on the whole sheet. Weak matches (slopes
      // like "1:6 MAX", inch fractions in notes) are never used.
      const strong = (c: { strong?: boolean; has_scale_word: boolean }) => c.strong ?? c.has_scale_word;
      const nearC = v.scale_candidates.filter(strong);
      const near = Array.from(new Set(nearC.map((c) => c.ratio)));
      const sheetWide = page.scale_candidates.filter((c) => c.has_scale_word && strong(c));
      const sheetRatios = Array.from(new Set(sheetWide.map((c) => c.ratio)));
      if (near.length === 1) {
        scale = { ratio: near[0], sourceText: nearC[0].text, confidence: "medium", source: "parser", system: nearC[0].system ?? null };
      } else if (near.length === 0 && sheetRatios.length === 1) {
        scale = { ratio: sheetRatios[0], sourceText: sheetWide[0].text, confidence: "medium", source: "parser", system: sheetWide[0].system ?? null };
      }
    }
    const kind = lv?.kind ?? ((v.kind_hint as PdfDraftView["kind"]) || "other");
    const floors = lv?.repeat && lv.repeat > 1 ? lv.repeat : floorsNamed(lv?.title ?? v.title ?? "");
    return {
      id: v.id,
      title: lv?.title ?? v.title,
      kind,
      measure: lv ? lv.measure : kind === "plan",
      bbox: v.bbox,
      scale,
      scaleCheck: lv?.scaleCheck ?? null,
      ...(lv?.scaleChecks?.length ? { scaleChecks: lv.scaleChecks } : {}),
      ...(floors > 1 ? { repeat: floors } : {}),
      ...(lv?.storeyHeight ? { storeyHeight: lv.storeyHeight } : {}),
    };
  });

const toDataUrl = async (filePath: string, mime: string): Promise<string | undefined> => {
  try {
    const buf = await fs.promises.readFile(filePath);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return undefined;
  }
};

/**
 * Combine the deterministic extraction with the AI labels into a draft that the
 * client can review and edit.
 */
export const buildDraft = async (
  extraction: PdfExtractionResult,
  labels: PdfSheetLabels[],
  model: string | null,
  includePreviews = true,
  set?: PdfSetContext,
): Promise<PdfTakeoffDraft> => {
  const pages: PdfDraftPage[] = [];
  for (const page of extraction.pages) {
    const l = labels.find((x) => x.pageIndex === page.index) || emptyLabels(page.index, "Not labelled.");
    const hasContent = l.elements.length > 0 || l.rebarSchedule.length > 0 || (l.placements?.length ?? 0) > 0;
    const views = draftViews(page, l);
    const polygons: PdfDraftPage["polygons"] = page.polygons.map((p) => ({
      id: p.id,
      label: p.label,
      points: p.points,
      area_pt2: p.area_pt2,
      bbox: p.bbox,
      centroid: p.centroid,
      layer: p.layer ?? null,
      viewId: p.view_id ?? null,
      hatched: p.hatched || undefined,
      ...(p.kind === "line" ? { kind: "line" as const, lengthPt: p.length_pt ?? p.perimeter_pt } : {}),
    }));
    const elements: PdfDraftPage["elements"] = l.elements.map((e) => ({
      ...e,
      viewId: e.viewId ?? page.polygons.find((p) => p.id === e.polygonId)?.view_id ?? null,
      include: e.elementType !== "other",
      source: "ai" as const,
    }));
    // Elements the AI pointed at but the code had not outlined.
    // a sheet printed at another size: placed footprints are drawn at the corrected scale too
    const sheetFactor = sheetPrintFactor({ printScaleFactor: page.print_scale_factor, views, polygons } as PdfDraftPage);
    const placed = placeElements(page, views, polygons, elements, l.placements || [], set?.tagDimensions ?? l.tagDimensions, sheetFactor);
    polygons.push(...placed.polygons);
    elements.push(...placed.elements);
    pages.push({
      pageIndex: page.index,
      pageNumber: page.page_number,
      widthPt: page.width_pt,
      heightPt: page.height_pt,
      printScaleFactor: page.print_scale_factor,
      isVector: page.is_vector,
      sheetType: l.sheetType,
      title: l.title,
      views,
      previewImage: includePreviews && hasContent ? await toDataUrl(page.preview_path, "image/jpeg") : undefined,
      previewPxPerPt: page.preview_px_per_pt,
      polygons,
      elements,
      meshReinforcement: l.meshReinforcement,
      rebarSchedule: l.rebarSchedule,
      tagDimensions: l.tagDimensions,
      ...(l.projectData ? { projectData: l.projectData } : {}),
      viewTagCounts: countViewTags(page),
      rebar: draftRebar(page),
      warnings: [
        ...(page.is_vector ? [] : ["Scanned/raster sheet: shapes cannot be measured, only text was read."]),
        ...l.warnings,
        ...placed.warnings,
      ],
    });
  }
  return { fileName: extraction.file, model, pages, warnings: extraction.warnings || [] };
};

const OVERLAY_SCRIPT = path.resolve(__dirname, "../../python/pdf_takeoff/review_overlay.py");
const TYPE_RGB: Record<string, number[]> = {
  slab: [0.1, 0.45, 0.9],
  wall: [0.85, 0.2, 0.2],
  beam: [0.95, 0.55, 0.0],
  column: [0.55, 0.2, 0.75],
  foundation: [0.1, 0.6, 0.3],
  footing: [0.1, 0.6, 0.3],
  raft: [0.1, 0.5, 0.45],
  pile: [0.45, 0.3, 0.15],
};

const run = (cmd: string, args: string[]) =>
  new Promise<void>((resolve, reject) =>
    execFile(cmd, args, { timeout: 120000 }, (err, _o, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve())),
  );

/** Render the computed takeoff over the sheet and ask the AI to check it. */
const reviewPage = async (
  pdfPath: string,
  outDir: string,
  draft: PdfTakeoffDraft,
  page: PdfDraftPage,
  computation: PdfComputation,
  review: NonNullable<PdfAiSteps["review"]>,
): Promise<PdfReviewIssue[] | null> => {
  const rows = computation.elements.filter((e) => e.pageIndex === page.pageIndex && (e.included || e.needs));
  if (!rows.some((r) => r.included)) return null;
  const polys = new Map(page.polygons.map((p) => [p.id, p]));
  const viewIds = new Set(rows.map((r) => r.viewId));
  const boxes = page.views.filter((v) => viewIds.has(v.id)).map((v) => v.bbox);
  const clip = boxes.length
    ? [
        Math.min(...boxes.map((b) => b[0])),
        Math.min(...boxes.map((b) => b[1])),
        Math.max(...boxes.map((b) => b[2])),
        Math.max(...boxes.map((b) => b[3])),
      ]
    : null;
  const spec = {
    clip,
    items: rows.flatMap((r) => {
      const p = polys.get(r.polygonId);
      if (!p) return [];
      return [{ points: p.points, kind: p.kind === "line" ? "line" : "shape", color: TYPE_RGB[r.elementType] || [0.4, 0.4, 0.4], label: `${p.label} ${r.tag || r.elementType}` }];
    }),
  };
  const base = path.join(outDir, `review_p${page.pageNumber}`);
  await fs.promises.writeFile(`${base}.json`, JSON.stringify(spec));
  await run("python3", [OVERLAY_SCRIPT, pdfPath, String(page.pageIndex), `${base}.json`, `${base}.jpg`]);
  const fmt = (n: number) => Math.round(n * 100) / 100;
  const table = [
    `Sheet ${page.pageNumber}${page.title ? ` "${page.title}"` : ""}. Measured elements (id label | type | tag | plan size | dimension used (source) | volume | note):`,
    ...rows.map((r) => {
      const p = polys.get(r.polygonId);
      const size = r.lengthM ? `${fmt(r.lengthM)} m long x ${r.widthMm} mm` : `${fmt(r.netAreaM2)} m²`;
      return `${r.polygonId} ${p?.label ?? ""} | ${r.elementType} | ${r.tag ?? "-"} | ${size} | ${r.dimensionMm ?? "?"} mm (${r.dimensionSource}) | ${fmt(r.volumeM3)} m³${r.included ? "" : " NOT COUNTED"} | ${r.note ?? ""}`;
    }),
    "",
    "Warnings already raised:",
    ...computation.warnings.filter((w) => w.includes(`p.${page.pageNumber}`)).slice(0, 25),
  ].join("\n");
  return review(`${base}.jpg`, table, page.pageNumber, new Set(page.polygons.map((p) => p.id)), draft.fileName);
};

const failedFileResult = (fileName: string, error: string): FileResult => ({
  fileName,
  qtoResult: {
    success: false,
    qto: { summary: { concrete: { volume_m3: 0, weight_tonnes: 0 }, steel: { length_m: 0, weight_tonnes: 0 } } },
    boq: { items: [] },
    error,
  },
});

const emptyReading = (pageIndex: number, warning: string): SheetReading => {
  const { elements: _e, meshReinforcement: _m, ...rest } = emptyLabels(pageIndex, warning);
  return rest;
};

// ---------------------------------------------------------------------------
// Progress (for the background job): weighted by how long each stage takes
// ---------------------------------------------------------------------------

export type PdfTakeoffStage = "extract" | "sheets" | "views" | "links" | "review" | "compute" | "done";

export interface PdfTakeoffProgress {
  stage: PdfTakeoffStage;
  percent: number;
  message: string;
  /** sheets of this stage that are done, and how many it has */
  step: { done: number; total: number };
  files: Array<{ fileName: string; percent: number }>;
  /** the steel the code counted, as soon as it is known */
  steel?: SteelPreview;
}

export type PdfProgressFn = (p: PdfTakeoffProgress) => void;

const STAGE_WEIGHT: Record<Exclude<PdfTakeoffStage, "done">, number> = {
  extract: 10,
  sheets: 30,
  views: 30,
  links: 10,
  review: 15,
  compute: 5,
};
const STAGES = Object.keys(STAGE_WEIGHT) as Array<keyof typeof STAGE_WEIGHT>;

/** Counts done/total per stage and per file; a finished stage counts in full even with nothing to do. */
export class ProgressTracker {
  private total = new Map<string, Record<string, number>>();
  private done = new Map<string, Record<string, number>>();
  private finished = new Set<string>();
  private stage: PdfTakeoffStage = "extract";
  private message = "Reading the drawings";
  private last = -1;
  private steel?: SteelPreview;

  constructor(private fileNames: string[], private emit?: PdfProgressFn) {
    for (const f of fileNames) {
      this.total.set(f, {});
      this.done.set(f, {});
    }
  }

  setTotal(stage: keyof typeof STAGE_WEIGHT, fileName: string, n: number) {
    this.total.get(fileName)![stage] = n;
  }

  /** The steel is known: shown from now on. */
  foundSteel(steel: SteelPreview | undefined) {
    this.steel = steel;
    this.publish(true);
  }

  start(stage: keyof typeof STAGE_WEIGHT, message: string) {
    this.stage = stage;
    this.message = message;
    this.publish(true);
  }

  tick(stage: keyof typeof STAGE_WEIGHT, fileName: string, message?: string) {
    const d = this.done.get(fileName)!;
    d[stage] = (d[stage] || 0) + 1;
    if (message) this.message = message;
    this.publish(false);
  }

  finish(stage: keyof typeof STAGE_WEIGHT) {
    this.finished.add(stage);
  }

  complete() {
    STAGES.forEach((s) => this.finished.add(s));
    this.stage = "done";
    this.message = "Done";
    this.publish(true);
  }

  private pct(names: string[]): number {
    let p = 0;
    for (const s of STAGES) {
      if (this.finished.has(s)) {
        p += STAGE_WEIGHT[s];
        continue;
      }
      const t = names.reduce((a, f) => a + (this.total.get(f)![s] || 0), 0);
      const d = names.reduce((a, f) => a + (this.done.get(f)![s] || 0), 0);
      if (t > 0) p += (STAGE_WEIGHT[s] * Math.min(d, t)) / t;
    }
    return Math.min(100, Math.round(p));
  }

  private step() {
    const of = (counts: Map<string, Record<string, number>>) => [...counts.values()].reduce((a, c) => a + (c[this.stage] || 0), 0);
    const total = of(this.total);
    return { done: Math.min(of(this.done), total), total };
  }

  snapshot(): PdfTakeoffProgress {
    return {
      stage: this.stage,
      percent: this.pct(this.fileNames),
      message: this.message,
      step: this.step(),
      files: this.fileNames.map((f) => ({ fileName: f, percent: this.pct([f]) })),
      ...(this.steel ? { steel: this.steel } : {}),
    };
  }

  private publish(force: boolean) {
    if (!this.emit) return;
    const snap = this.snapshot();
    // a stage that turns out to have fewer sheets than expected must not move the bar back
    snap.percent = Math.max(snap.percent, this.last);
    if (!force && snap.percent === this.last) return;
    this.last = snap.percent;
    try {
      this.emit(snap);
    } catch {
      /* progress must never break the takeoff */
    }
  }
}

/** Plans the AI did not read because the takeoff reached its limit. */
export interface PdfTakeoffLimited {
  sheets: number;
  plans: number;
  where: { fileName: string; page: number }[];
}
const LIMIT_REACHED = new AiLimitError().message;

/** What makes a sheet worth reading first when there are more than the AI may read: plans, then tables the software could not read. */
const usefulness = (p: PdfPageExtraction): number =>
  (p.views.some((v) => v.kind_hint === "plan") ? 100 : 0) + (p.tables.length && !p.rebar?.schedules.length ? 50 : 0) + Math.min(20, p.polygons.length);

/** What the AI of one sheet, and of one plan on it, usually costs. */
const readingPrices = () => {
  const usd = (pass: Parameters<typeof routeFor>[0]) => routeFor(pass).estimateUsd;
  return { sheet: usd("sheet_reading"), plan: usd("view_labels") + usd("steel_links") + usd("takeoff_review") };
};

const errText = (err: unknown) => (err instanceof Error ? err.message : "unknown error");

/**
 * Run AI takeoff on uploaded PDF files, reading them as one drawing set.
 */
export const processPdfFiles = async (
  files: Express.Multer.File[],
  metadata: TenderMetadata,
  options: PdfTakeoffOptions = {},
  ai?: PdfAiSteps,
  onProgress?: PdfProgressFn,
): Promise<PdfTakeoffResponse> => {
  if (!files?.length) throw new Error("No files uploaded");
  const progress = new ProgressTracker(files.map((f) => f.originalname), onProgress);
  const model = CONFIG.OPENROUTER_VISION_MODEL_NAME;
  const steps: PdfAiSteps = ai || {
    readSheet: (page, fileName) => readSheet(page, undefined, `${fileName}__`),
    labelViews: (page, sheet, set, fileName) => labelViews(page, sheet, set, undefined, `${fileName}__`),
    ...(CONFIG.PDF_TAKEOFF.STEEL_LINK_PASS
      ? { linkSteel: (img: string, context: string, label: string, fileName: string, check?: AnswerCheck) => askSteelLinks(img, context, label, undefined, `${fileName}__`, check) }
      : {}),
    copySchedules: (page, kinds, fileName) => copySchedules(page, kinds, undefined, `${fileName}__`),
    review: (img, table, n, ids, fileName) => reviewSheet(img, table, n, ids, undefined, `${fileName}__`),
  };
  const replayDir = process.env.PDF_TAKEOFF_REPLAY_DIR;

  interface Job {
    name: string;
    pdfPath: string;
    outDir: string;
    extraction?: PdfExtractionResult;
    error?: string;
  }
  const jobs: Job[] = [];
  try {
    // 1. Extract every file
    files.forEach((f) => progress.setTotal("extract", f.originalname, 1));
    progress.start("extract", `Reading ${files.length} PDF file(s)`);
    for (const file of files) {
      const pdfPath = path.join(os.tmpdir(), `pdf_takeoff_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`);
      const outDir = replayDir
        ? path.join(replayDir, "img", file.originalname.replace(/[^A-Za-z0-9_.-]+/g, "_"))
        : await fs.promises.mkdtemp(path.join(os.tmpdir(), "pdf_takeoff_"));
      const job: Job = { name: file.originalname, pdfPath, outDir };
      jobs.push(job);
      try {
        await fs.promises.mkdir(outDir, { recursive: true });
        await fs.promises.writeFile(pdfPath, file.buffer);
        const extraction = await extractPdf(pdfPath, outDir);
        extraction.file = file.originalname;
        if (extraction.pages.length === 0) throw new Error("PDF has no readable pages");
        job.extraction = extraction;
      } catch (err) {
        console.error(`[PDF takeoff] ${file.originalname} failed:`, err);
        job.error = errText(err);
      }
      progress.tick("extract", file.originalname, `Read ${file.originalname}`);
    }
    progress.finish("extract");
    const pages = jobs.flatMap((j) => (j.extraction ? j.extraction.pages.map((p) => ({ j, p })) : []));
    const isBlank = (p: PdfPageExtraction) => p.polygons.length === 0 && p.text_chars < 20;
    const sheetCount = pages.filter(({ p }) => !isBlank(p)).length;
    for (const job of jobs) {
      const mine = pages.filter(({ j, p }) => j === job && !isBlank(p)).length;
      progress.setTotal("sheets", job.name, mine);
      // until the sheets are read, assume every sheet has views to label and gets reviewed
      progress.setTotal("views", job.name, mine);
      progress.setTotal("links", job.name, pages.filter(({ j, p }) => j === job && p.rebar?.views.length).length);
      progress.setTotal("review", job.name, mine);
    }

    // 1b. The steel the code counts without any AI, so that it can be shown while the rest is read
    const extracted = jobs.filter((j) => j.extraction);
    const steelByCode = async () => {
      const drafts = await Promise.all(
        extracted.map((j) => buildDraft(j.extraction!, j.extraction!.pages.map((p) => emptyLabels(p.index, "")), null, false)),
      );
      return steelOfDrafts(drafts, setContextFromDrafts(drafts), { uplift: options.upliftMap, rulebook: options.steelRulebook });
    };
    let codeSteel = await steelByCode();
    progress.foundSteel(steelPreview(codeSteel));

    // 1c. Marks on the plans that no schedule explains would count as nothing: the AI copies the table, code reads it
    const missing = steps.copySchedules ? missingSchedules(pages.map(({ p }) => p)) : [];
    const copyFrom = missing.length ? scheduleSheets(pages.map(({ p }) => p)) : [];
    if (copyFrom.length) {
      currentAiRun()?.atLeastSheets(copyFrom.length);
      await Promise.all(copyFrom.map(async (p) => {
        const { j } = pages.find((x) => x.p === p)!;
        const warn = (text: string) => void (j.extraction!.warnings = [...(j.extraction!.warnings ?? []), `Page ${p.page_number}: ${text}`]);
        try {
          const { tables, refused } = copiedTables(await steps.copySchedules!(p, missing, j.name), p, missing);
          if (refused) warn(`${refused} schedule cell(s) copied by the AI are not printed on the sheet and were left out.`);
          const found = tables.length ? await readCopied(tables) : [];
          // also on a sheet where the bar reader found nothing at all: that is the usual case here
          if (found.length) p.rebar = { shape_codes: [], notes: {}, views: [], ...p.rebar, schedules: [...(p.rebar?.schedules ?? []), ...found] };
        } catch (e) {
          warn(`the schedules could not be copied by the AI: ${errText(e)}`);
        }
      }));
      codeSteel = await steelByCode();
      progress.foundSteel(steelPreview(codeSteel));
    }

    // Plans the software read completely need no AI; of the rest it reads a limited number of sheets, the most useful first
    const nameOf = new Map(sheetNames(extracted.map((j) => j.name)).map((n, i) => [extracted[i], n]));
    const toRead = new Map(pages.map(({ j, p }) => [p, CONFIG.PDF_TAKEOFF.CODE_FIRST ? whatToRead(p, nameOf.get(j)!, codeSteel) : { sheet: true, covered: new Set<string>(), plans: 1 } satisfies SheetToRead]));
    const aiRun = currentAiRun();
    const candidates = pages.filter(({ p }) => !isBlank(p)).map(({ p }) => ({ item: p, read: toRead.get(p)!, useful: usefulness(p) }));
    // the money grows with the plans the AI has to read, up to the limit of the takeoff
    aiRun?.atLeastSheets(candidates.reduce((a, c) => a + c.read.plans, 0) || candidates.filter((c) => c.read.sheet).length);
    const choice = chooseSheets(candidates, aiRun?.limitUsd ?? Infinity, readingPrices(), aiRun?.maxSheets);
    const chosen = new Set(choice.chosen);
    const limited: PdfTakeoffLimited = { sheets: choice.left, plans: 0, where: [] };

    // 2a. Steel: pictures of the plans, and the AI's links where the code could not join everything.
    //     It needs nothing of the other passes, so it runs beside them.
    const facts = pages.flatMap(({ j, p }) => (p.rebar ? [{ sheet: nameOf.get(j)!, page: p.page_number, rebar: p.rebar }] : []));
    const plans = new Map<PdfPageExtraction, Picture[]>();
    const linkWarnings = new Map<number, string[]>();
    const ai = { applied: 0, refused: [] as string[], codeKg: codeSteel?.total_kg ?? 0 };
    let asked = 0;
    const linking = mapLimit(pages, CONFIG.PDF_TAKEOFF.CONCURRENCY, async ({ j, p }, i) => {
      if (!p.rebar?.views.length) return;
      const link = chosen.has(p) || !toRead.get(p)!.sheet ? steps.linkSteel : undefined;
      const r = await linkPage(p, facts, { pdfPath: j.pdfPath, outDir: j.outDir, sheet: nameOf.get(j)! }, link && ((img, context, label, check) => link(img, context, label, j.name, check)), options.steelRulebook);
      j.extraction!.pages = j.extraction!.pages.map((x) => (x === p ? r.page : x));
      linkWarnings.set(i, r.warnings);
      plans.set(r.page, r.images);
      ai.applied += r.applied;
      ai.refused.push(...r.refused);
      asked += r.asked;
      progress.tick("links", j.name);
    });
    // awaited below; until then a failure must not count as unhandled
    linking.catch(() => undefined);

    // 2. AI pass 1 on the sheets of every file
    let sheetsRead = 0;
    progress.start("sheets", `Reading ${sheetCount} sheet(s)`);
    const readings = await mapLimit(pages, CONFIG.PDF_TAKEOFF.CONCURRENCY, async ({ j, p }) => {
      if (isBlank(p)) return null;
      try {
        if (!toRead.get(p)!.sheet) return codeLabels(p, toRead.get(p)!.covered) as SheetReading;
        if (!chosen.has(p)) {
          const why = toRead.get(p)!.plans ? LIMIT_REACHED : "No plan was found on this sheet, so only the software read it.";
          return { ...emptyReading(p.index, why), views: codeLabels(p, toRead.get(p)!.covered).views };
        }
        const reading = await steps.readSheet(p, j.name);
        // a plan the software covers is not labelled, and keeps the scale the software measured
        const own = new Map(codeLabels(p, toRead.get(p)!.covered).views.map((v) => [v.viewId, v]));
        return own.size ? { ...reading, views: [...reading.views.filter((v) => !own.has(v.viewId)), ...own.values()] } : reading;
      } catch (err) {
        if (err instanceof AiLimitError && toRead.get(p)!.plans) limited.sheets++;
        return emptyReading(p.index, `AI could not read this sheet: ${errText(err)}`);
      } finally {
        progress.tick("sheets", j.name, `Read sheet ${++sheetsRead} of ${sheetCount}`);
      }
    });
    progress.finish("sheets");

    // 3. The drawing set as a whole
    const set = buildSetContext(
      pages.map(({ j, p }, i) => ({
        fileName: j.name,
        pageIndex: p.index,
        title: readings[i]?.title ?? null,
        tagDimensions: readings[i]?.tagDimensions,
        projectData: readings[i]?.projectData,
      })),
    );

    // 4. AI pass 2 on every plan view, with the context of the whole set
    const hasPlans = (i: number) => !!readings[i]?.views.some((v) => v.measure);
    const planSheets = pages.filter((_, i) => hasPlans(i)).length;
    for (const job of jobs) progress.setTotal("views", job.name, pages.filter(({ j }, i) => j === job && hasPlans(i)).length);
    let labelled = 0;
    progress.start("views", `Labelling plan views on ${planSheets} sheet(s)`);
    const labels = await mapLimit(pages, CONFIG.PDF_TAKEOFF.CONCURRENCY, async ({ j, p }, i) => {
      const reading = readings[i];
      if (!reading) return emptyLabels(p.index, "Blank sheet skipped.");
      const count = hasPlans(i);
      try {
        return await steps.labelViews(p, reading, set, j.name);
      } catch (err) {
        const why = err instanceof PendingAnswerError ? err.message : `AI could not label this sheet: ${errText(err)}`;
        return { ...reading, elements: [], meshReinforcement: [], warnings: [...reading.warnings, why] };
      } finally {
        if (count) progress.tick("views", j.name, `Labelled plan views on sheet ${++labelled} of ${planSheets}`);
      }
    });

    progress.finish("views");

    await linking;
    progress.finish("links");
    for (const [i, warnings] of linkWarnings) labels[i] = { ...labels[i], warnings: [...labels[i].warnings, ...warnings] };
    limited.plans = aiRun?.refused.view_labels ?? 0;
    limited.where = pages.flatMap(({ j, p }, i) => (toRead.get(p)!.plans && labels[i].warnings.some((w) => w.includes(LIMIT_REACHED)) ? [{ fileName: j.name, page: p.page_number }] : []));

    // 5. Drafts, then quantities with the context of all files
    const drafts: Array<PdfTakeoffDraft | null> = [];
    for (const job of jobs) {
      if (!job.extraction) {
        drafts.push(null);
        continue;
      }
      const mine = labels.filter((_, i) => pages[i].j === job);
      drafts.push(await buildDraft(job.extraction, mine, model, true, set));
    }
    const ok = drafts.filter((d): d is PdfTakeoffDraft => !!d);
    let ctx = setContextFromDrafts(ok);
    let steel = steelOfDrafts(ok, ctx, { uplift: options.upliftMap, ai: asked ? ai : null, rulebook: options.steelRulebook });
    const compute = () => {
      const perFile = steelPerFile(steel, options.steelRulebook);
      return new Map(ok.map((d, i) => [d, computePdfTakeoff(d, options, ctx, perFile[i])]));
    };
    let computations = compute();

    // 6. AI pass 3: look again at the sheets where something may be wrong, then recompute with the issues
    const review = steps.review;
    if (CONFIG.PDF_TAKEOFF.REVIEW_PASS !== "false" && review) {
      let reviewed = 0;
      let checked = 0;
      const toCheck = drafts.flatMap((draft, k) =>
        (draft?.pages ?? [])
          .filter((page) => CONFIG.PDF_TAKEOFF.REVIEW_PASS === "all" || reviewReasons(page, computations.get(draft!)!).length > 0)
          .map((page) => ({ job: jobs[k], draft: draft!, page })),
      );
      for (const job of jobs) progress.setTotal("review", job.name, toCheck.filter((t) => t.job === job).length);
      progress.start("review", `Checking the takeoff on ${toCheck.length} sheet(s)`);
      await mapLimit(toCheck, CONFIG.PDF_TAKEOFF.CONCURRENCY, async ({ job, draft, page }) => {
        try {
          const issues = await reviewPage(job.pdfPath, job.outDir, draft, page, computations.get(draft)!, review);
          if (issues) {
            page.reviewIssues = issues;
            reviewed++;
          }
        } catch (err) {
          // the check only raises flags: a takeoff without it is complete
          if (!(err instanceof AiLimitError)) page.warnings.push(err instanceof PendingAnswerError ? err.message : `AI review of this sheet failed: ${errText(err)}`);
        } finally {
          progress.tick("review", job.name, `Checked sheet ${++checked} of ${toCheck.length}`);
        }
      });
      if (reviewed) {
        ctx = setContextFromDrafts(ok);
        steel = steelOfDrafts(ok, ctx, { uplift: options.upliftMap, ai: asked ? ai : null, rulebook: options.steelRulebook });
        computations = compute();
      }
    }
    progress.finish("review");
    progress.start("compute", "Building the bill of quantities");
    const drawings = await drawingsOf(jobs, drafts, (job) => nameOf.get(job)!, (p) => plans.get(p) ?? []);

    const fileResults: FileResult[] = [];
    const details: PdfTakeoffFileDetail[] = [];
    for (const [k, job] of jobs.entries()) {
      const draft = drafts[k];
      if (!draft) {
        fileResults.push(failedFileResult(job.name, job.error || "Unknown error"));
        continue;
      }
      const computation = computations.get(draft)!;
      fileResults.push({ fileName: job.name, qtoResult: computation.qtoResult });
      details.push({
        fileName: job.name,
        draft,
        elements: computation.elements,
        pageScales: computation.pageScales,
        warnings: computation.warnings,
      });
    }
    progress.complete();
    return {
      ...withSteelAllowance(aggregateResults(fileResults, metadata), steel),
      pdfTakeoff: { model, files: details },
      steel,
      drawings,
      ...(limited.sheets || limited.plans ? { limited } : {}),
      ...aiAnswers(),
    };
  } finally {
    for (const job of jobs) {
      fs.promises.unlink(job.pdfPath).catch(() => undefined);
      // Replay mode keeps rendered images: the written requests point at them.
      if (!replayDir) fs.promises.rm(job.outDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
};

/** What was corrected before, and what is corrected now by whom. */
export interface ReviewCorrections {
  saved?: Correction[];
  added?: CorrectionInput[];
  by?: string;
}

/** The drafts, the set they make and its steel, with the corrections in them. */
const correctedSet = (input: PdfTakeoffDraft[], options: PdfTakeoffOptions, review: ReviewCorrections) => {
  const steelOf = (drafts: PdfTakeoffDraft[], lines: Pick<NonNullable<Parameters<typeof steelOfDrafts>[2]>, "edits" | "checks">) =>
    steelOfDrafts(drafts, setContextFromDrafts(drafts), { uplift: options.upliftMap, rulebook: options.steelRulebook, ...lines });
  return applyCorrections(input, review, steelOf);
};

/**
 * Recompute quantities from the drafts and the corrections of the review (no AI call).
 */
export const recomputeFromDrafts = (
  input: PdfTakeoffDraft[],
  metadata: TenderMetadata,
  options: PdfTakeoffOptions = {},
  review: ReviewCorrections = {},
): PdfTakeoffResponse => {
  const fileResults: FileResult[] = [];
  const details: PdfTakeoffFileDetail[] = [];
  // Schedules, levels and notes from every file apply to all of them.
  const { drafts, steel, corrections } = correctedSet(input, options, review);
  const ctx = setContextFromDrafts(drafts);
  const perFile = steelPerFile(steel, options.steelRulebook);
  for (const [i, draft] of drafts.entries()) {
    try {
      const computation = computePdfTakeoff(draft, options, ctx, perFile[i]);
      fileResults.push({ fileName: draft.fileName, qtoResult: computation.qtoResult });
      details.push({
        fileName: draft.fileName,
        draft,
        elements: computation.elements,
        pageScales: computation.pageScales,
        warnings: computation.warnings,
      });
    } catch (err) {
      fileResults.push(failedFileResult(draft.fileName, err instanceof Error ? err.message : "Recompute failed"));
    }
  }
  return {
    ...withSteelAllowance(aggregateResults(fileResults, metadata), steel),
    pdfTakeoff: { model: drafts[0]?.model || CONFIG.OPENROUTER_VISION_MODEL_NAME, files: details },
    steel,
    corrections,
  };
};

/** All that goes into the Excel or PDF file of a takeoff: the BOQ and, when steel was read, its lines. */
export const takeoffFile = async (drafts: PdfTakeoffDraft[], metadata: TenderMetadata, options: PdfTakeoffOptions = {}, review: ReviewCorrections = {}): Promise<TakeoffFile> => {
  const r = recomputeFromDrafts(drafts, metadata, options, review);
  return {
    files: drafts.map((d) => d.fileName),
    missing: r.missing,
    basis: r.basis,
    items: r.mergedBoq.items,
    steel: r.steel ?? undefined,
    rulebook: options.steelRulebook,
    corrections: r.corrections,
    notes: r.pdfTakeoff.files.flatMap((f) => f.warnings),
  };
};

const PdfTakeoffService = { processPdfFiles, recomputeFromDrafts, takeoffFile, buildDraft };
export default PdfTakeoffService;
