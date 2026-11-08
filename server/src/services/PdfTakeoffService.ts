/**
 * PDF + AI quantity takeoff.
 *
 *   vector PDF ──(Python/PyMuPDF)──> polygons, text, scale candidates, labelled images
 *              ──(vision LLM via OpenRouter)──> element labels, scale, thicknesses, schedules
 *              ──(PdfQuantityCalculator)──> quantities, BOQ items, confidence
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
import { labelSheet } from "./pdfTakeoff/sheetLabeller";
import { computePdfTakeoff, PdfComputation } from "./pdfTakeoff/PdfQuantityCalculator";
import type {
  PdfDraftPage,
  PdfDraftView,
  PdfElementResult,
  PdfExtractionResult,
  PdfPageScaleResult,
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
}

export type SheetLabelFn = (page: PdfExtractionResult["pages"][number], fileName?: string) => Promise<PdfSheetLabels>;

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
    return {
      id: v.id,
      title: lv?.title ?? v.title,
      kind,
      measure: lv ? lv.measure : kind === "plan",
      bbox: v.bbox,
      scale,
      scaleCheck: lv?.scaleCheck ?? null,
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
): Promise<PdfTakeoffDraft> => {
  const pages: PdfDraftPage[] = [];
  for (const page of extraction.pages) {
    const l = labels.find((x) => x.pageIndex === page.index) || emptyLabels(page.index, "Not labelled.");
    const hasContent = l.elements.length > 0 || l.rebarSchedule.length > 0;
    pages.push({
      pageIndex: page.index,
      pageNumber: page.page_number,
      widthPt: page.width_pt,
      heightPt: page.height_pt,
      printScaleFactor: page.print_scale_factor,
      isVector: page.is_vector,
      sheetType: l.sheetType,
      title: l.title,
      views: draftViews(page, l),
      previewImage: includePreviews && hasContent ? await toDataUrl(page.preview_path, "image/jpeg") : undefined,
      previewPxPerPt: page.preview_px_per_pt,
      polygons: page.polygons.map((p) => ({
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
      })),
      elements: l.elements.map((e) => ({
        ...e,
        viewId: e.viewId ?? page.polygons.find((p) => p.id === e.polygonId)?.view_id ?? null,
        include: e.elementType !== "other",
        source: "ai" as const,
      })),
      meshReinforcement: l.meshReinforcement,
      rebarSchedule: l.rebarSchedule,
      tagDimensions: l.tagDimensions,
      warnings: [
        ...(page.is_vector ? [] : ["Scanned/raster sheet: shapes cannot be measured, only text was read."]),
        ...l.warnings,
      ],
    });
  }
  return { fileName: extraction.file, model, pages, warnings: extraction.warnings || [] };
};

/** Process one PDF file end to end. */
export const takeoffSinglePdf = async (
  filePath: string,
  fileName: string,
  options: PdfTakeoffOptions,
  labelFn: SheetLabelFn,
  model: string | null,
): Promise<{ computation: PdfComputation; draft: PdfTakeoffDraft }> => {
  // Replay mode (testing without an API key) keeps rendered images, because
  // the written requests point at them.
  const replayDir = process.env.PDF_TAKEOFF_REPLAY_DIR;
  const outDir = replayDir
    ? path.join(replayDir, "img", fileName.replace(/[^A-Za-z0-9_.-]+/g, "_"))
    : await fs.promises.mkdtemp(path.join(os.tmpdir(), "pdf_takeoff_"));
  if (replayDir) await fs.promises.mkdir(outDir, { recursive: true });
  try {
    const extraction = await extractPdf(filePath, outDir);
    extraction.file = fileName;
    if (extraction.pages.length === 0) throw new Error("PDF has no readable pages");

    const labels = await mapLimit(extraction.pages, CONFIG.PDF_TAKEOFF.CONCURRENCY, async (page) => {
      // Skip near-empty sheets (cover pages etc.) to save AI calls.
      if (page.polygons.length === 0 && page.text_chars < 20) {
        return emptyLabels(page.index, "Blank sheet skipped.");
      }
      try {
        return await labelFn(page, fileName);
      } catch (err) {
        return emptyLabels(
          page.index,
          `AI could not read this sheet: ${err instanceof Error ? err.message : "unknown error"}`,
        );
      }
    });

    const draft = await buildDraft(extraction, labels, model);
    const computation = computePdfTakeoff(draft, options);
    return { computation, draft };
  } finally {
    if (!replayDir) fs.promises.rm(outDir, { recursive: true, force: true }).catch(() => undefined);
  }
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

/**
 * Run AI takeoff on uploaded PDF files.
 */
export const processPdfFiles = async (
  files: Express.Multer.File[],
  metadata: TenderMetadata,
  options: PdfTakeoffOptions = {},
  labelFn?: SheetLabelFn,
): Promise<PdfTakeoffResponse> => {
  if (!files?.length) throw new Error("No files uploaded");
  const model = CONFIG.OPENROUTER_VISION_MODEL_NAME;
  const label: SheetLabelFn = labelFn || ((page, fileName) => labelSheet(page, model, fileName ? `${fileName}__` : ""));

  const fileResults: FileResult[] = [];
  const details: PdfTakeoffFileDetail[] = [];

  for (const file of files) {
    const tmpPath = path.join(
      os.tmpdir(),
      `pdf_takeoff_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`,
    );
    try {
      await fs.promises.writeFile(tmpPath, file.buffer);
      const { computation, draft } = await takeoffSinglePdf(tmpPath, file.originalname, options, label, model);
      fileResults.push({ fileName: file.originalname, qtoResult: computation.qtoResult });
      details.push({
        fileName: file.originalname,
        draft,
        elements: computation.elements,
        pageScales: computation.pageScales,
        warnings: computation.warnings,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      console.error(`[PDF takeoff] ${file.originalname} failed:`, err);
      fileResults.push(failedFileResult(file.originalname, message));
    } finally {
      fs.promises.unlink(tmpPath).catch(() => undefined);
    }
  }

  return { ...aggregateResults(fileResults, metadata), pdfTakeoff: { model, files: details } };
};

/**
 * Recompute quantities from reviewed drafts (no AI call). Used after the QS
 * corrects element types, thicknesses, heights or the scale.
 */
export const recomputeFromDrafts = (
  drafts: PdfTakeoffDraft[],
  metadata: TenderMetadata,
  options: PdfTakeoffOptions = {},
): PdfTakeoffResponse => {
  const fileResults: FileResult[] = [];
  const details: PdfTakeoffFileDetail[] = [];
  for (const draft of drafts) {
    try {
      const computation = computePdfTakeoff(draft, options);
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
    ...aggregateResults(fileResults, metadata),
    pdfTakeoff: { model: drafts[0]?.model || CONFIG.OPENROUTER_VISION_MODEL_NAME, files: details },
  };
};

const PdfTakeoffService = { processPdfFiles, recomputeFromDrafts, buildDraft };
export default PdfTakeoffService;
