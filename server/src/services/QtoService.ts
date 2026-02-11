import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import AdmZip from "adm-zip";

// Types for bulk processing
interface QtoSummary {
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

interface QtoResult {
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

interface BoqItem {
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  notes: string;
}

interface FileResult {
  fileName: string;
  qtoResult: QtoResult;
}

interface AggregatedBoqResult {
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
}

interface TenderMetadata {
  tenderReferenceId?: string;
  submissionDeadline?: string;
  discipline?: string;
}

/**
 * Process a single DWG/DXF file and return the result
 */
const processSingleFile = (
  filePath: string,
): Promise<QtoResult> => {
  return new Promise((resolve, reject) => {
    const pythonScriptPath = path.resolve(
      __dirname,
      "../../python/dwg_parser/dwg_parser.py",
    );

    const py = spawn("python3", [pythonScriptPath, filePath], {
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
 * Merge BOQ items from multiple file results: same description + unit → sum quantities; renumber item_no.
 */
function mergeBoqItems(fileResults: FileResult[]): BoqItem[] {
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
  const merged: BoqItem[] = [];
  let idx = 1;
  for (const [key, val] of map) {
    const [description, unit] = key.split("\t");
    merged.push({
      item_no: String(idx++),
      description,
      quantity: Math.round(val.quantity * 100) / 100,
      unit,
      notes: val.notes,
    });
  }
  return merged;
}

/**
 * Aggregate results from multiple file processing, including merged BOQ.
 */
const aggregateResults = (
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
    mergedBoq: { items: mergeBoqItems(fileResults) },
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

  return aggregated;
};

/**
 * Process multiple DWG/DXF files sequentially and return aggregated result
 */
export const processMultipleFiles = async (
  files: Express.Multer.File[],
  metadata: TenderMetadata,
): Promise<AggregatedBoqResult> => {
  console.log(`📦 Bulk Upload: Processing ${files.length} files...`);

  if (!files || files.length === 0) {
    throw new Error("No files uploaded");
  }

  const tempDir = os.tmpdir();
  const fileResults: FileResult[] = [];
  const tempFiles: string[] = [];

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const tempFilePath = path.join(
        tempDir,
        `qto_bulk_${Date.now()}_${file.originalname}`,
      );
      await fs.promises.writeFile(tempFilePath, file.buffer);
      tempFiles.push(tempFilePath);

      try {
        const result = await processSingleFile(tempFilePath);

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

    return aggregateResults(fileResults, metadata);
  } finally {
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
): Promise<AggregatedBoqResult> => {
  console.log(`📦 Processing ZIP archive: ${zipFile.originalname}`);

  if (!zipFile) {
    throw new Error("No ZIP file uploaded");
  }

  const tempDir = path.join(os.tmpdir(), `qto_zip_${Date.now()}`);
  const fileResults: FileResult[] = [];

  try {
    // Extract ZIP
    const zip = new AdmZip(zipFile.buffer);
    const entries = zip.getEntries();

    // Filter for DWG/DXF files only (ignore directories and non-CAD files)
    const dwgEntries = entries.filter(
      (e) =>
        !e.isDirectory &&
        /\.(dwg|dxf)$/i.test(e.entryName) &&
        !e.entryName.startsWith("__MACOSX") && // Ignore macOS metadata
        !e.entryName.includes("/.") // Ignore hidden files
    );

    if (dwgEntries.length === 0) {
      throw new Error("No DWG/DXF files found in ZIP archive");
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
        const result = await processSingleFile(filePath);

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

    return aggregateResults(fileResults, metadata);
  } finally {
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
  processZipFile,
};

export default QtoService;
