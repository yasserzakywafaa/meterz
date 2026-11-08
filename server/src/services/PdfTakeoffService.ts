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

export type SheetLabelFn = (page: PdfExtractionResult["pages"][number]) => Promise<PdfSheetLabels>;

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
  scale: { ratio: null, sourceText: null, confidence: "low" },
  scaleCheck: null,
  elements: [],
  meshReinforcement: [],
  rebarSchedule: [],
  warnings: [warning],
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
    // Fall back to the parser's scale text if the model returned none.
    let scale = { ...l.scale, source: "ai" as const };
    if (!scale.ratio && page.scale_candidates.length === 1 && page.scale_candidates[0].has_scale_word) {
      scale = {
        ratio: page.scale_candidates[0].ratio,
        sourceText: page.scale_candidates[0].text,
        confidence: "medium",
        source: "ai",
      };
    }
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
      scale,
      scaleCheck: l.scaleCheck,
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
      })),
      elements: l.elements.map((e) => ({ ...e, include: e.elementType !== "other", source: "ai" as const })),
      meshReinforcement: l.meshReinforcement,
      rebarSchedule: l.rebarSchedule,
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
  const outDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pdf_takeoff_"));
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
        return await labelFn(page);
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
    fs.promises.rm(outDir, { recursive: true, force: true }).catch(() => undefined);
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
  const label: SheetLabelFn = labelFn || ((page) => labelSheet(page, model));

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
