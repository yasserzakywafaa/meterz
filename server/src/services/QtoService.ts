import fs from "fs";
import { aiAnswers, type AiAnswers } from "./ai/run";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { isSafeZipEntry, nothingInZip, unsafeZip } from "./zipSafety";
import AdmZip from "adm-zip";
import CONFIG from "../config";
import { orderBoq, roundSteelToTotal } from "./boq/boqOrder";
import { reviewDwgViews } from "./dwgReview";
import { loadPackage, runHybridTakeoff, type HybridPackage, type HybridTakeoff } from "./dwgHybrid";
import { lightEnough, type Drawing } from "./drawings";
import { drawingsOfPackages } from "./drawings/cad";
import { beamTagsOf, boqGroup } from "./dwgHybrid/calculator";
import { crossCheck, isModelFile, runBimTakeoff, type BimTakeoff, type CrossCheckRow } from "./bimTakeoff";
import type { BoqMissing } from "../models/types/boq";
import { missingFrom } from "./boq/boqDocument";
import { scheduleCoverage, steelGroupOf, isScheduleFile, readSchedules, scheduleBoqItems, summaryGaps, type RebarSchedules } from "./bimTakeoff/rebarSchedule";
import { markPartial, steelGaps, type SteelGap } from "./bimTakeoff/steelGaps";
import type { LayerInfo, LayerMapping, UpliftMapping } from "../models/types/qto";

// Types for bulk processing
export interface QtoSummary {
  concrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2?: number;
  };
  steel: {
    length_m: number;
    weight_tonnes: number;
  };
}

export interface QtoResult {
  success: boolean;
  qto: {
    summary: QtoSummary;
  };
  boq: {
    items: BoqItem[];
  };
  metadata?: Record<string, unknown>;
  error?: string;
}

export interface BoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

export interface FileResult {
  fileName: string;
  qtoResult: QtoResult;
}

export interface AggregatedBoqResult {
  totalConcrete: {
    volume_m3: number;
    weight_tonnes: number;
    area_m2: number;
  };
  totalSteel: {
    length_m: number;
    weight_tonnes: number;
  };
  fileResults: FileResult[];
  metadata: {
    filesProcessed: number;
    tenderReferenceId?: string;
    discipline?: string;
  };
  mergedBoq: { items: BoqItem[] };
  /** The uploaded drawings with the place of every element, and a plan per floor of a model. */
  drawings?: Drawing[];
  /** Hybrid takeoff (AI reads, code measures); when present its totals and BOQ replace the code-only ones. */
  hybrid?: HybridTakeoff | null;
  hybridError?: string;
  /** The code-only totals, kept for comparison when the hybrid takeoff is used. */
  codeOnly?: { totalConcrete: AggregatedBoqResult["totalConcrete"]; totalSteel: AggregatedBoqResult["totalSteel"] };
  /** Where the answers of the AI came from (first result only, not on a recompute). */
  aiAnswers?: AiAnswers;
  /** BIM models (.rvt / .ifc) in the upload: their takeoff (the BOQ when no drawings came with them). */
  bim?: BimTakeoff[];
  bimError?: string;
  /** Model against drawings, per BOQ group, when both were uploaded. */
  crossCheck?: CrossCheckRow[];
  /** Rebar schedules (.xlsx / .csv bar lists) in the upload: they set the steel of the groups they cover. */
  rebarSchedules?: RebarSchedules;
  scheduleError?: string;
  /** Elements with concrete but without bars, whole or on some floors: the steel total is partial. */
  steelGaps?: SteelGap[];
  /** What the quantities leave out, in words, for the Excel and PDF files. */
  missing?: BoqMissing[];
  /** How certain the steel is, in one sentence, for the same files. */
  basis?: string;
}

export interface TenderMetadata {
  tenderReferenceId?: string;
  submissionDeadline?: string;
  discipline?: string;
}

interface QtoOverrides {
  layerMap?: LayerMapping;
  thicknessMap?: Record<string, number>;
  diameterMap?: Record<string, number>;
  upliftMap?: UpliftMapping;
  enableTextMining?: boolean;
}

/**
 * Build CLI args for override maps.
 */
function buildOverrideArgs(overrides?: QtoOverrides): string[] {
  const args: string[] = [];
  if (!overrides) return args;

  if (overrides.layerMap && Object.keys(overrides.layerMap).length > 0) {
    args.push("--layer-map", JSON.stringify(overrides.layerMap));
  }
  if (overrides.thicknessMap && Object.keys(overrides.thicknessMap).length > 0) {
    args.push("--thickness-map", JSON.stringify(overrides.thicknessMap));
  }
  if (overrides.diameterMap && Object.keys(overrides.diameterMap).length > 0) {
    args.push("--diameter-map", JSON.stringify(overrides.diameterMap));
  }
  if (overrides.upliftMap && Object.keys(overrides.upliftMap).length > 0) {
    args.push("--uplift-map", JSON.stringify(overrides.upliftMap));
  }
  if (overrides.enableTextMining) {
    args.push("--text-mining");
  }
  return args;
}

/**
 * Process a single DWG/DXF file and return the result.
 * Optionally accepts user-confirmed layer/thickness/diameter/uplift overrides.
 */
const runParser = (
  filePath: string,
  overrides?: QtoOverrides,
  reviewDir?: string,
  hybridDir?: string,
): Promise<QtoResult> => {
  return new Promise((resolve, reject) => {
    const pythonScriptPath = path.resolve(
      __dirname,
      "../../python/dwg_parser/dwg_parser.py",
    );

    const extraArgs = buildOverrideArgs(overrides);
    if (reviewDir) {
      extraArgs.push("--review-dir", reviewDir, "--review-max-tiles", String(CONFIG.DWG_REVIEW.MAX_TILES));
    }
    if (hybridDir) {
      extraArgs.push("--hybrid-dir", hybridDir, "--hybrid-max-tiles", String(CONFIG.DWG_HYBRID.MAX_TILES));
    }
    const py = spawn("python3", [pythonScriptPath, filePath, ...extraArgs], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let collecting = false;
    let jsonPayload = "";
    let stdoutBuffer = "";

    py.stdout.on("data", (data: Buffer) => {
      stdoutBuffer += data.toString();
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() || "";

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        if (trimmedLine.includes("QTO_JSON_START")) {
          collecting = true;
          continue;
        }

        if (trimmedLine.includes("QTO_JSON_END")) {
          collecting = false;
          continue;
        }

        if (collecting) {
          jsonPayload += line + "\n";
        }
      }
    });

    py.stderr.on("data", (d: Buffer) => {
      const errorText = d.toString().trim();
      if (errorText) {
        console.warn(`[DWG Parser stderr] ${errorText}`);
      }
    });

    py.on("close", (code: number) => {
      if (code !== 0) {
        reject(new Error(`Python exited with code ${code}`));
        return;
      }

      try {
        const payload = JSON.parse(jsonPayload);
        const boqItems: BoqItem[] = [];
        let itemCounter = 1;

        if (payload?.summary?.concrete?.volume_m3 > 0) {
          boqItems.push({
            item_no: `C-${itemCounter++}`,
            description: "Concrete Works (Walls, Slabs, Foundations)",
            quantity: payload.summary.concrete.volume_m3,
            unit: "m³",
            notes: `Total area: ${payload.summary.concrete.area_m2 || 0} m²`,
          });
        }

        if (payload?.summary?.steel?.weight_tonnes > 0) {
          boqItems.push({
            item_no: `S-${itemCounter++}`,
            description: "Reinforcement Steel Bars",
            quantity: payload.summary.steel.weight_tonnes,
            unit: "tonnes",
            notes: `Total length: ${payload.summary.steel.length_m || 0} m`,
          });
        }

        const result: QtoResult = {
          success: true,
          qto: { summary: payload.summary },
          boq: { items: boqItems },
          metadata: payload.metadata,
        };

        resolve(result);
      } catch (e) {
        reject(new Error("Failed to parse QTO JSON"));
      }
    });

    py.on("error", (err) => {
      reject(err);
    });
  });
};

/**
 * Merge BOQ items from multiple file results: same description + unit → sum quantities. Ordered by
 * element, and the steel rounded so that its lines add up to the steel total.
 */
function mergeBoqItems(fileResults: FileResult[], steelT: number): BoqItem[] {
  const map = new Map<string, { quantity: number; notes: string }>();
  for (const fr of fileResults) {
    if (!fr.qtoResult.success || !fr.qtoResult.boq?.items?.length) continue;
    for (const item of fr.qtoResult.boq.items) {
      const key = `${item.description}\t${item.unit}`;
      const existing = map.get(key);
      const qty = item.quantity ?? 0;
      if (existing) {
        existing.quantity += qty;
        existing.notes = existing.notes + `; ${item.notes}`.slice(0, 200);
      } else {
        map.set(key, {
          quantity: qty,
          notes: item.notes || "",
        });
      }
    }
  }
  const merged = [...map].map(([key, val]): BoqItem => {
    const [description, unit] = key.split("\t");
    return { item_no: "", description, quantity: val.quantity, unit, notes: val.notes };
  });
  return orderBoq(roundSteelToTotal(merged, steelT));
}

/**
 * Aggregate results from multiple file processing, including merged BOQ.
 */
export const aggregateResults = (
  fileResults: FileResult[],
  metadata: TenderMetadata,
): AggregatedBoqResult => {
  const aggregated: AggregatedBoqResult = {
    totalConcrete: {
      volume_m3: 0,
      weight_tonnes: 0,
      area_m2: 0,
    },
    totalSteel: {
      length_m: 0,
      weight_tonnes: 0,
    },
    fileResults,
    metadata: {
      filesProcessed: fileResults.length,
      tenderReferenceId: metadata.tenderReferenceId,
      discipline: metadata.discipline,
    },
    mergedBoq: { items: [] },
  };

  for (const result of fileResults) {
    if (result.qtoResult.success) {
      const concrete = result.qtoResult.qto.summary.concrete;
      const steel = result.qtoResult.qto.summary.steel;

      aggregated.totalConcrete.volume_m3 += concrete.volume_m3 || 0;
      aggregated.totalConcrete.weight_tonnes += concrete.weight_tonnes || 0;
      aggregated.totalConcrete.area_m2 += concrete.area_m2 || 0;

      aggregated.totalSteel.length_m += steel.length_m || 0;
      aggregated.totalSteel.weight_tonnes += steel.weight_tonnes || 0;
    }
  }

  // Round to 2 decimal places
  aggregated.totalConcrete.volume_m3 = Math.round(aggregated.totalConcrete.volume_m3 * 100) / 100;
  aggregated.totalConcrete.weight_tonnes = Math.round(aggregated.totalConcrete.weight_tonnes * 100) / 100;
  aggregated.totalConcrete.area_m2 = Math.round(aggregated.totalConcrete.area_m2 * 100) / 100;
  aggregated.totalSteel.length_m = Math.round(aggregated.totalSteel.length_m * 100) / 100;
  aggregated.totalSteel.weight_tonnes = Math.round(aggregated.totalSteel.weight_tonnes * 100) / 100;

  aggregated.mergedBoq = { items: mergeBoqItems(fileResults, aggregated.totalSteel.weight_tonnes) };

  return aggregated;
};

/**
 * Parse one file and, when callouts were read, run the AI review of the takeoff
 * drawn over the plan. The review only adds flags (metadata.ai_review); a
 * failure becomes a warning and the takeoff is returned unchanged.
 */
const processSingleFile = async (filePath: string, overrides?: QtoOverrides, hybridDir?: string): Promise<QtoResult> => {
  const review = CONFIG.DWG_REVIEW.ENABLED && !!overrides?.enableTextMining;
  const reviewDir = review ? await fs.promises.mkdtemp(path.join(os.tmpdir(), "dwg_review_")) : undefined;
  try {
    const result = await runParser(filePath, overrides, reviewDir, hybridDir);
    const meta = result.metadata as Record<string, any> | undefined;
    const pkg = meta?.review_package;
    if (meta && pkg?.table_path && pkg.tiles > 0) {
      try {
        // stable key for replay mode: the upload temp name carries a timestamp
        const fileKey = path.basename(filePath).replace(/^qto_bulk_\d+_/, "");
        meta.ai_review = await reviewDwgViews(pkg, { fileKey });
      } catch (err) {
        meta.ai_review = null;
        meta.ai_review_error = err instanceof Error ? err.message : "AI review failed";
        console.warn(`[DWG review] ${path.basename(filePath)}: ${meta.ai_review_error}`);
      }
    }
    if (meta) delete meta.review_package; // local paths only
    return result;
  } finally {
    if (reviewDir) await fs.promises.rm(reviewDir, { recursive: true, force: true }).catch(() => undefined);
    await removeParserOutputs(filePath);
  }
};

/** The parser writes the converted DXF (for a DWG) and a JSON report next to the upload: remove both. */
const removeParserOutputs = async (filePath: string) => {
  const base = filePath.replace(/\.(dwg|dxf)$/i, "");
  const extra = [`${base}_qto.json`];
  if (/\.dwg$/i.test(filePath)) extra.push(`${base}.dxf`);
  await Promise.all(extra.map((p) => fs.promises.unlink(p).catch(() => undefined)));
};

/**
 * Pre-scan a single file: spawn Python with --layers-only and return layer info.
 */
const prescanFile = (filePath: string): Promise<LayerInfo[]> => {
  return new Promise((resolve, reject) => {
    const pythonScriptPath = path.resolve(
      __dirname,
      "../../python/dwg_parser/dwg_parser.py",
    );

    const py = spawn("python3", [pythonScriptPath, filePath, "--layers-only"], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let collecting = false;
    let jsonPayload = "";
    let stdoutBuffer = "";

    py.stdout.on("data", (data: Buffer) => {
      stdoutBuffer += data.toString();
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.includes("QTO_JSON_START")) { collecting = true; continue; }
        if (trimmed.includes("QTO_JSON_END")) { collecting = false; continue; }
        if (collecting) jsonPayload += line + "\n";
      }
    });

    py.stderr.on("data", (d: Buffer) => {
      const t = d.toString().trim();
      if (t) console.warn(`[DWG Pre-scan stderr] ${t}`);
    });

    py.on("close", (code: number) => {
      if (code !== 0) {
        reject(new Error(`Python pre-scan exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(jsonPayload);
        resolve((parsed?.layers as LayerInfo[]) || []);
      } catch {
        reject(new Error("Failed to parse pre-scan JSON"));
      }
    });

    py.on("error", (err) => reject(err));
  });
};

/**
 * Pre-scan multiple files, merge unique layers (union by name).
 * If a layer appears in multiple files the most informative version is kept.
 */
export const prescanMultipleFiles = async (
  files: Express.Multer.File[],
): Promise<{ layers: LayerInfo[]; filesScanned: number }> => {
  if (!files || files.length === 0) {
    return { layers: [], filesScanned: 0 };
  }

  const tempDir = os.tmpdir();
  const tempFiles: string[] = [];
  const layerMap = new Map<string, LayerInfo>();

  try {
    // BIM models have no layers to map
    for (const file of files.filter((f) => !isModelFile(f.originalname))) {
      const tempFilePath = path.join(
        tempDir,
        `qto_prescan_${Date.now()}_${file.originalname}`,
      );
      await fs.promises.writeFile(tempFilePath, file.buffer);
      tempFiles.push(tempFilePath);

      try {
        const layers = await prescanFile(tempFilePath);
        for (const layer of layers) {
          const existing = layerMap.get(layer.name);
          if (!existing || layer.entityCount > existing.entityCount) {
            layerMap.set(layer.name, layer);
          }
        }
      } catch (err) {
        console.warn(`[Pre-scan] Failed for ${file.originalname}:`, err);
      }
    }
  } finally {
    for (const t of tempFiles) {
      try { await fs.promises.unlink(t); } catch { /* ignore */ }
    }
  }

  return { layers: Array.from(layerMap.values()), filesScanned: files.length };
};

/** BOQ lines from the hybrid takeoff: concrete per element type, then reinforcement per element type. */
export const hybridBoqItems = (h: { lines: HybridTakeoff["lines"] }): BoqItem[] => {
  const groups = new Map<string, { m3: number; m2: number; kg: number; plain: boolean; byArea: boolean; depths: Set<number>; basis: string[] }>();
  const beamTags = beamTagsOf(h.lines);
  const labelOf = (l: HybridTakeoff["lines"][number]) => boqGroup(l, beamTags);
  for (const l of h.lines) {
    // a slab on grade is billed by area, one line per thickness
    const byArea = l.type === "slab_on_grade";
    const key = byArea ? `${labelOf(l)}|${l.depth_m}` : labelOf(l);
    const g = groups.get(key) || { m3: 0, m2: 0, kg: 0, plain: l.plain, byArea, depths: new Set<number>(), basis: [] };
    g.m3 += l.concrete_m3;
    g.m2 += l.area_m2 || 0;
    g.kg += l.steel_kg;
    if (l.depth_m) g.depths.add(l.depth_m);
    g.basis.push(`${l.tag || l.floor || ""} ${l.basis}`.trim());
    groups.set(key, g);
  }
  // construction order, as a QS reads a BOQ: substructure up to the roof
  const ORDER = [
    "Plain concrete (blinding) under footings", "Isolated footings", "Combined footings", "Strip footings", "Raft",
    "Tie beams", "Plain concrete (blinding) under tie beams", "Slab on grade", "Columns", "Walls", "Core walls",
    "Beams", "Suspended slabs", "Drop panels", "Stairs", "Parapet walls", "Other concrete",
  ];
  const rank = (key: string) => {
    const k = ORDER.indexOf(key.split("|")[0]);
    return k < 0 ? ORDER.length : k;
  };
  const sorted = [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  groups.clear();
  for (const [k, g] of sorted) groups.set(k, g);
  const items: BoqItem[] = [];
  let i = 1;
  for (const [key, g] of groups) {
    const label = key.split("|")[0];
    if (g.byArea && g.m2 > 0) {
      const mm = [...g.depths].map((d) => Math.round(d * 1000)).join("/");
      items.push({
        item_no: `C-${i++}`,
        description: `Reinforced concrete: ${label.toLowerCase()}${mm ? `, ${mm} mm thick` : ""}`,
        quantity: Math.round(g.m2 * 100) / 100,
        unit: "m²",
        notes: `${Math.round(g.m3 * 100) / 100} m³. ${g.basis.join("; ")}`.slice(0, 400),
      });
    } else if (g.m3 > 0) {
      items.push({
        item_no: `C-${i++}`,
        description: g.plain ? label : `Reinforced concrete: ${label.toLowerCase()}`,
        quantity: Math.round(g.m3 * 100) / 100,
        unit: "m³",
        notes: g.basis.join("; ").slice(0, 400),
      });
    }
  }
  for (const [key, g] of groups) {
    if (g.kg > 0) {
      items.push({
        item_no: `S-${i++}`,
        description: `Reinforcement steel: ${key.split("|")[0].toLowerCase()}`,
        quantity: Math.round(g.kg / 10) / 100,
        unit: "tonnes",
        notes: "Bars read from the drawings; weights computed",
      });
    }
  }
  return items;
};

/** Below this share of the code-only figure, the hybrid figure is treated as incomplete. */
const KEEP_CODE_BELOW = 0.5;

/** Per material, whether the hybrid total replaces the code-only one. */
export const hybridUse = (h: { concrete_m3: number; steel_t: number }, code: { concrete: number; steel: number }) => ({
  concrete: h.concrete_m3 > 0 && h.concrete_m3 >= KEEP_CODE_BELOW * code.concrete,
  steel: h.steel_t > 0 && h.steel_t >= KEEP_CODE_BELOW * code.steel,
});

/** Make one temp folder per upload for the hybrid packages (null when the hybrid pass is off). */
const hybridRoot = async (): Promise<string | null> => {
  if (!CONFIG.DWG_HYBRID.ENABLED) return null;
  // replay mode (tests): keep the renders next to the recorded requests so they can be answered
  const replay = process.env.PDF_TAKEOFF_REPLAY_DIR;
  if (replay) {
    await fs.promises.mkdir(path.join(replay, "hybrid-files"), { recursive: true });
    return fs.promises.mkdtemp(path.join(replay, "hybrid-files", "run_"));
  }
  return fs.promises.mkdtemp(path.join(os.tmpdir(), "dwg_hybrid_"));
};
const dropHybridRoot = async (dir: string | null) => {
  if (dir && !process.env.PDF_TAKEOFF_REPLAY_DIR) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
};

/**
 * Run the hybrid takeoff over the packages the parser wrote and, when it produced quantities,
 * use its totals and BOQ (the code-only totals are kept in codeOnly). A failure leaves the
 * code-only result untouched and adds hybridError.
 */
export const applyHybrid = async (aggregated: AggregatedBoqResult, key: string): Promise<AggregatedBoqResult> => {
  const found: Array<{ path: string; name: string }> = [];
  for (const fr of aggregated.fileResults) {
    const meta = fr.qtoResult.metadata as Record<string, any> | undefined;
    if (meta?.hybrid_package?.path) found.push({ path: meta.hybrid_package.path, name: fr.fileName });
    if (meta) delete meta.hybrid_package; // local paths only
  }
  if (!found.length) return aggregated;
  let pkgs: HybridPackage[] = [];
  try {
    // name views after the uploaded file, not the temp copy
    pkgs = await Promise.all(found.map(async (f) => ({ ...(await loadPackage(f.path)), file: path.basename(f.name) })));
    const hybrid = await runHybridTakeoff(pkgs, { key });
    aggregated.hybrid = hybrid;
    const code = { concrete: aggregated.totalConcrete.volume_m3, steel: aggregated.totalSteel.weight_tonnes };
    // per material: the hybrid figure is used unless it is far below the code-only one, which means the
    // drawings it needed were missing (e.g. no beam schedule): then the code-only figure stays, flagged
    const { concrete: useConcrete, steel: useSteel } = hybridUse(hybrid.totals, code);
    if (!useConcrete && hybrid.totals.concrete_m3 > 0) {
      hybrid.warnings.push(`Concrete kept from the geometry (${code.concrete} m³): the AI reading found only ${hybrid.totals.concrete_m3} m³.`);
    }
    if (!useSteel && hybrid.totals.steel_t > 0) {
      hybrid.warnings.push(`Steel kept from the geometry (${code.steel} t): the AI reading found only ${hybrid.totals.steel_t} t.`);
    }
    hybrid.used = { concrete: useConcrete, steel: useSteel };
    if (useConcrete || useSteel) {
      aggregated.codeOnly = { totalConcrete: { ...aggregated.totalConcrete }, totalSteel: { ...aggregated.totalSteel } };
      const codeItems = aggregated.mergedBoq.items;
      if (useConcrete) {
        aggregated.totalConcrete = {
          volume_m3: hybrid.totals.concrete_m3,
          weight_tonnes: Math.round(hybrid.totals.concrete_m3 * 2.4 * 100) / 100,
          area_m2: aggregated.totalConcrete.area_m2,
        };
      }
      if (useSteel) aggregated.totalSteel = { length_m: aggregated.totalSteel.length_m, weight_tonnes: hybrid.totals.steel_t };
      const isSteel = (i: BoqItem) => /^t(onnes)?$/i.test(i.unit || "");
      const items = [
        ...(useConcrete ? hybridBoqItems(hybrid).filter((i) => !isSteel(i)) : codeItems.filter((i) => !isSteel(i))),
        ...(useSteel ? hybridBoqItems(hybrid).filter(isSteel) : codeItems.filter(isSteel)),
      ];
      aggregated.mergedBoq = { items: orderBoq(items) };
    }
  } catch (err) {
    aggregated.hybrid = null;
    aggregated.hybridError = err instanceof Error ? err.message : "Hybrid takeoff failed";
    console.warn(`[DWG hybrid] ${aggregated.hybridError}`);
  }
  // the quantities do not need the pictures
  aggregated.drawings = await drawingsOfPackages(pkgs, aggregated.hybrid).catch((err) => {
    console.warn("[DWG hybrid] no pictures of the drawings:", err);
    return [];
  });
  return aggregated;
};

/** A BIM model's file result, so it shows next to the drawings in the per-file list. */
const bimFileResult = (t: BimTakeoff): FileResult => ({
  fileName: t.file,
  qtoResult: {
    success: true,
    qto: {
      summary: {
        concrete: { volume_m3: t.totals.concrete_m3, weight_tonnes: Math.round(t.totals.concrete_m3 * 2.4 * 100) / 100, area_m2: 0 },
        steel: { length_m: 0, weight_tonnes: t.totals.steel_t },
      },
    },
    boq: { items: hybridBoqItems(t) },
    metadata: { source: "bim", format: t.format, model: t.source, counts: t.counts },
  },
});

/**
 * Read the BIM models of an upload. Alone, the model is the takeoff (totals and BOQ). With drawings,
 * the drawings' BOQ stays, the model goes next to it group by group (crossCheck), and groups only
 * the model has (a parapet left off the structural drawings) are added to the BOQ, marked as such.
 */
export const applyBim = async (
  aggregated: AggregatedBoqResult,
  models: Array<{ path: string; name: string }>,
): Promise<AggregatedBoqResult> => {
  if (!models.length) return aggregated;
  const takeoffs: BimTakeoff[] = [];
  const errors: string[] = [];
  for (const m of models) {
    try {
      takeoffs.push(await runBimTakeoff(m.path, m.name));
    } catch (err) {
      errors.push(`${m.name}: ${err instanceof Error ? err.message : "could not be read"}`);
    }
  }
  if (errors.length) aggregated.bimError = errors.join("; ");
  if (!takeoffs.length) return aggregated;
  aggregated.drawings = lightEnough([...(aggregated.drawings ?? []), ...takeoffs.flatMap((t) => t.drawings ?? [])]);
  aggregated.bim = takeoffs.map(({ drawings: _moved, ...t }) => t);
  const modelLines = takeoffs.flatMap((t) => t.lines);
  const round = (v: number) => Math.round(v * 100) / 100;
  const hasDrawings = aggregated.fileResults.length > 0;
  if (!hasDrawings) {
    const concrete = takeoffs.reduce((s, t) => s + t.totals.concrete_m3, 0);
    aggregated.totalConcrete = { volume_m3: round(concrete), weight_tonnes: round(concrete * 2.4), area_m2: 0 };
    aggregated.totalSteel = { length_m: 0, weight_tonnes: round(takeoffs.reduce((s, t) => s + t.totals.steel_t, 0)) };
    // the same calculation as for drawings, but these bars were written in the model
    const items = hybridBoqItems({ lines: modelLines }).map((i) => ({ ...i, notes: i.notes.replace("Bars read from the drawings", "Bars written in the model's data") }));
    aggregated.mergedBoq = { items: orderBoq(items) };
  } else {
    const drawingLines = aggregated.hybrid?.lines || [];
    aggregated.crossCheck = crossCheck(modelLines, drawingLines);
    if (drawingLines.length) {
      const tags = beamTagsOf(modelLines);
      const onDrawings = new Set(drawingLines.map((l) => boqGroup(l, beamTagsOf(drawingLines))));
      // drawings may bill shear walls under "Walls": the model's "Core walls" are then on the drawings too
      const WALLS = ["Walls", "Core walls"];
      const shown = (g: string) => onDrawings.has(g) || (WALLS.includes(g) && WALLS.some((w) => onDrawings.has(w)));
      const onlyModel = modelLines.filter((l) => (l.concrete_m3 > 0 || l.area_m2 > 0) && !shown(boqGroup(l, tags)));
      if (onlyModel.length) {
        const extra = hybridBoqItems({ lines: onlyModel })
          .filter((i) => !/^t(onnes)?$/i.test(i.unit || ""))
          .map((i) => ({ ...i, notes: `From the BIM model (not found on the drawings). ${i.notes}`.slice(0, 400) }));
        const items = [...aggregated.mergedBoq.items, ...extra];
        aggregated.mergedBoq = { items: orderBoq(items) };
        const add = onlyModel.filter((l) => !l.plain && l.type !== "slab_on_grade").reduce((s, l) => s + l.concrete_m3, 0);
        aggregated.totalConcrete = {
          ...aggregated.totalConcrete,
          volume_m3: round(aggregated.totalConcrete.volume_m3 + add),
          weight_tonnes: round((aggregated.totalConcrete.volume_m3 + add) * 2.4),
        };
      }
    }
  }
  aggregated.fileResults.push(...takeoffs.map(bimFileResult));
  aggregated.metadata.filesProcessed = aggregated.fileResults.length;
  return aggregated;
};

/**
 * Rebar schedules in the upload: for each element group they cover, their steel replaces the steel
 * computed from the drawings or the model (a schedule lists the bars actually detailed). Groups they
 * do not cover keep the computed steel.
 */
export const applySchedules = async (
  aggregated: AggregatedBoqResult,
  schedules: Array<{ path: string; name: string }>,
): Promise<AggregatedBoqResult> => {
  if (!schedules.length) return aggregated;
  let s: RebarSchedules;
  try {
    s = await readSchedules(schedules.map((f) => f.path));
  } catch (err) {
    aggregated.scheduleError = err instanceof Error ? err.message : "The rebar schedules could not be read";
    return aggregated;
  }
  // the temp names back to the uploaded names
  const byTemp = new Map(schedules.map((f) => [path.basename(f.path), f.name]));
  // a workbook with several sheets comes back as "temp.xlsx › Sheet"
  const rename = (n: string) => {
    const [file, ...sheet] = n.split(" › ");
    return [byTemp.get(file) || file, ...sheet].join(" › ");
  };
  for (const f of s.schedules) {
    f.file = rename(f.file);
    if (f.copy_of) f.copy_of = rename(f.copy_of);
    f.notes = f.notes.map((x) => [...byTemp].reduce((t, [a, b]) => t.split(a).join(b), x));
  }
  for (const l of s.lines) l.files = l.files.map(rename);
  for (const c of s.checks) {
    c.summary = rename(c.summary);
    c.detail_files = c.detail_files.map(rename);
  }
  aggregated.rebarSchedules = s;
  if (!s.total_kg) {
    aggregated.scheduleError = "No bars could be read from the uploaded spreadsheets (expected columns: bar diameter, quantity, bar length or weight).";
    return aggregated;
  }
  // the floors each measured steel group comes from: the drawings' lines, else the model's
  const measuredLines = aggregated.hybrid?.lines?.length ? aggregated.hybrid.lines : (aggregated.bim || []).flatMap((t) => t.lines);
  const tags = beamTagsOf(measuredLines);
  const measuredFloors = new Map<string, string[]>();
  for (const l of measuredLines) {
    if (!(l.steel_kg > 0)) continue;
    const g = boqGroup(l, tags).toLowerCase();
    measuredFloors.set(g, [...(measuredFloors.get(g) || []), l.floor]);
  }
  const { replaced, replaceUngrouped, notes } = scheduleCoverage(s, aggregated.mergedBoq.items, measuredFloors);
  const isTonnes = (i: BoqItem) => /^t(onnes)?$/i.test(i.unit || "");
  const kept = aggregated.mergedBoq.items.filter((i) => {
    if (!isTonnes(i)) return true;
    const g = steelGroupOf(i);
    return g ? !replaced.has(g) : !replaceUngrouped;
  });
  const keptSteelT = kept.filter(isTonnes).reduce((t, i) => t + (i.quantity || 0), 0);
  const usedKg = s.lines.filter((l) => replaced.has(l.group.toLowerCase())).reduce((t, l) => t + l.kg, 0);
  const items = [...kept.filter((i) => !isTonnes(i)), ...scheduleBoqItems(s, replaced), ...kept.filter(isTonnes)];
  aggregated.mergedBoq = { items: orderBoq(items) };
  aggregated.totalSteel = { ...aggregated.totalSteel, weight_tonnes: Math.round((keptSteelT + usedKg / 1000) * 100) / 100 };
  s.kept = notes;
  s.used_kg = Math.round(usedKg * 10) / 10;
  return aggregated;
};

/** Says which elements have no bars, in the result and in the BOQ. The last step of a DWG or BIM takeoff. */
export const applySteelGaps = (aggregated: AggregatedBoqResult): AggregatedBoqResult => {
  const drawn = aggregated.hybrid?.used?.steel ? aggregated.hybrid.lines : [];
  const models = aggregated.bim || [];
  const { items } = aggregated.mergedBoq;
  const fromSchedules = new Set(items.filter((i) => /^From the rebar schedules/.test(i.notes || "")).map(steelGroupOf).filter((g): g is string => !!g));
  const gaps = steelGaps({
    lines: drawn.length ? drawn : models.flatMap((t) => t.lines),
    unmeasured: drawn.length ? [] : models.flatMap((t) => t.excluded),
    items,
    schedules: aggregated.rebarSchedules,
    used: fromSchedules,
  });
  const short = (aggregated.rebarSchedules ? summaryGaps(aggregated.rebarSchedules) : []).map((c) => c.group).filter((g) => fromSchedules.has(g.toLowerCase()));
  const missing: BoqMissing[] = [
    ...missingFrom({ steelGaps: gaps }),
    ...short.map((element): BoqMissing => ({ of: "steel", element, what: "The summary sheet lists more steel than the detail sheets" })),
    ...(aggregated.hybrid?.missing ?? []).map((what): BoqMissing => ({ of: "concrete", element: "Part of the drawings", what })),
  ];
  if (!missing.length) return aggregated;
  return { ...aggregated, missing, steelGaps: gaps, mergedBoq: { items: markPartial(items, gaps, short) } };
};

/** Stable replay key for an upload: the file names, without the temp prefix. */
const uploadKey = (names: string[]) =>
  names
    .map((n) => path.basename(n).replace(/\.(dwg|dxf)$/i, ""))
    .sort()
    .join("+")
    .replace(/[^A-Za-z0-9+_-]/g, "_")
    .slice(0, 80);

/**
 * Process multiple DWG/DXF files sequentially and return aggregated result
 */
export const processMultipleFiles = async (
  files: Express.Multer.File[],
  metadata: TenderMetadata,
  overrides?: QtoOverrides,
): Promise<AggregatedBoqResult> => {
  console.log(`📦 Bulk Upload: Processing ${files.length} files...`);

  if (!files || files.length === 0) {
    throw new Error("No files uploaded");
  }

  const tempDir = os.tmpdir();
  const fileResults: FileResult[] = [];
  const tempFiles: string[] = [];
  const drawings = files.filter((f) => !isModelFile(f.originalname) && !isScheduleFile(f.originalname));
  const models: Array<{ path: string; name: string }> = [];
  const schedules: Array<{ path: string; name: string }> = [];
  let scheduleDir: string | null = null;
  const hybridDir = drawings.length ? await hybridRoot() : null;

  try {
    for (const m of files.filter((f) => isModelFile(f.originalname))) {
      const p = path.join(tempDir, `qto_bim_${Date.now()}_${path.basename(m.originalname)}`);
      await fs.promises.writeFile(p, m.buffer);
      tempFiles.push(p);
      models.push({ path: p, name: m.originalname });
    }
    const scheduleFiles = files.filter((x) => isScheduleFile(x.originalname));
    if (scheduleFiles.length) {
      // under their own names: a schedule's title (floor, element) is often only in its file name
      scheduleDir = await fs.promises.mkdtemp(path.join(tempDir, "qto_rebar_"));
      for (const [k, f] of scheduleFiles.entries()) {
        const base = path.basename(f.originalname).replace(/[\\/:*?"<>|]/g, "_");
        const p = path.join(scheduleDir, schedules.some((x) => path.basename(x.path) === base) ? `${k}_${base}` : base);
        await fs.promises.writeFile(p, f.buffer);
        schedules.push({ path: p, name: f.originalname });
      }
    }
    for (let i = 0; i < drawings.length; i++) {
      const file = drawings[i];
      const tempFilePath = path.join(
        tempDir,
        `qto_bulk_${Date.now()}_${file.originalname}`,
      );
      await fs.promises.writeFile(tempFilePath, file.buffer);
      tempFiles.push(tempFilePath);

      try {
        const result = await processSingleFile(tempFilePath, overrides, hybridDir ? path.join(hybridDir, `f${i + 1}`) : undefined);

        fileResults.push({
          fileName: file.originalname,
          qtoResult: result,
        });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error";

        fileResults.push({
          fileName: file.originalname,
          qtoResult: {
            success: false,
            qto: {
              summary: {
                concrete: { volume_m3: 0, weight_tonnes: 0 },
                steel: { length_m: 0, weight_tonnes: 0 },
              },
            },
            boq: { items: [] },
            error: errorMessage,
          },
        });
      }
    }

    const aggregated = drawings.length
      ? await applyHybrid(aggregateResults(fileResults, metadata), uploadKey(drawings.map((f) => f.originalname)))
      : aggregateResults([], metadata);
    return { ...applySteelGaps(await applySchedules(await applyBim(aggregated, models), schedules)), ...aiAnswers() };
  } finally {
    await dropHybridRoot(hybridDir);
    if (scheduleDir) await fs.promises.rm(scheduleDir, { recursive: true, force: true }).catch(() => undefined);
    // Cleanup temp files
    for (const tempFile of tempFiles) {
      try {
        await fs.promises.unlink(tempFile);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
};

/**
 * Process a ZIP archive containing DWG/DXF files
 */
export const processZipFile = async (
  zipFile: Express.Multer.File,
  metadata: TenderMetadata,
  overrides?: QtoOverrides,
): Promise<AggregatedBoqResult> => {
  console.log(`📦 Processing ZIP archive: ${zipFile.originalname}`);

  if (!zipFile) {
    throw new Error("No ZIP file uploaded");
  }

  // its own folder, also when two uploads arrive at the same moment
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "qto_zip_"));
  const fileResults: FileResult[] = [];
  const hybridDir = await hybridRoot();

  try {
    // Extract ZIP
    const zip = new AdmZip(zipFile.buffer);
    const entries = zip.getEntries();
    // The readers below open entries by name inside tempDir.
    if (!entries.every((e) => isSafeZipEntry(e.entryName))) throw unsafeZip();

    // Filter for DWG/DXF files only (ignore directories and non-CAD files)
    const dwgEntries = entries.filter(
      (e) =>
        !e.isDirectory &&
        /\.(dwg|dxf)$/i.test(e.entryName) &&
        !e.entryName.startsWith("__MACOSX") && // Ignore macOS metadata
        !e.entryName.includes("/.") // Ignore hidden files
    );

    const modelEntries = entries.filter(
      (e) => !e.isDirectory && isModelFile(e.entryName) && !e.entryName.startsWith("__MACOSX") && !e.entryName.includes("/."),
    );

    const scheduleEntries = entries.filter(
      (e) => !e.isDirectory && isScheduleFile(e.entryName) && !e.entryName.startsWith("__MACOSX") && !e.entryName.includes("/.") && !path.basename(e.entryName).startsWith("~$"),
    );

    if (dwgEntries.length === 0 && modelEntries.length === 0 && scheduleEntries.length === 0) {
      throw nothingInZip();
    }

    // Create temp directory and extract files
    await fs.promises.mkdir(tempDir, { recursive: true });
    zip.extractAllTo(tempDir, true);

    // Process each extracted file
    for (let i = 0; i < dwgEntries.length; i++) {
      const entry = dwgEntries[i];
      const fileName = path.basename(entry.entryName);
      const filePath = path.join(tempDir, entry.entryName);

      try {
        const result = await processSingleFile(filePath, overrides, hybridDir ? path.join(hybridDir, `f${i + 1}`) : undefined);

        fileResults.push({
          fileName,
          qtoResult: result,
        });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error";

        fileResults.push({
          fileName,
          qtoResult: {
            success: false,
            qto: {
              summary: {
                concrete: { volume_m3: 0, weight_tonnes: 0 },
                steel: { length_m: 0, weight_tonnes: 0 },
              },
            },
            boq: { items: [] },
            error: errorMessage,
          },
        });
      }
    }

    const aggregated = dwgEntries.length
      ? await applyHybrid(aggregateResults(fileResults, metadata), uploadKey(dwgEntries.map((e) => e.entryName)))
      : aggregateResults([], metadata);
    const withBim = await applyBim(aggregated, modelEntries.map((e) => ({ path: path.join(tempDir, e.entryName), name: path.basename(e.entryName) })));
    return { ...applySteelGaps(await applySchedules(withBim, scheduleEntries.map((e) => ({ path: path.join(tempDir, e.entryName), name: path.basename(e.entryName) })))), ...aiAnswers() };
  } finally {
    await dropHybridRoot(hybridDir);
    // Cleanup temp directory
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
};

const QtoService = {
  processMultipleFiles,
  aggregateResults,
  processZipFile,
  prescanMultipleFiles,
};

export default QtoService;
