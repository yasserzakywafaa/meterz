import { Response } from "express";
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
}

interface TenderMetadata {
  tenderReferenceId?: string;
  submissionDeadline?: string;
  discipline?: string;
}

export const processAndStreamDwgFile = async (
  file: any,
  res: Response,
): Promise<any> => {
  console.log("📦 Streaming QTO Demo...");

  if (!file) throw new Error("❌ No file uploaded");

  const tempDir = os.tmpdir();
  const tempFilePath = path.join(
    tempDir,
    `qto_${Date.now()}_${file.originalname}`,
  );
  await fs.promises.writeFile(tempFilePath, file.buffer);
  const pythonScriptPath = path.resolve(
    __dirname,
    "../../python/dwg_parser/dwg_parser.py",
  );

  // Setup SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.write(
    `data: ${JSON.stringify({ event: "log", message: "Starting QTO processing" })}\n\n`,
  );

  const py = spawn("python3", [pythonScriptPath, tempFilePath], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let collecting = false;
  let jsonPayload = "";
  let stdoutBuffer = "";

  py.stdout.on("data", (data: any) => {
    stdoutBuffer += data.toString();
    const lines = stdoutBuffer.split("\n");
    stdoutBuffer = lines.pop() || ""; // Keep the last incomplete line

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      if (trimmedLine.includes("QTO_JSON_START")) {
        collecting = true;
        continue; // Don't log the marker
      }

      if (trimmedLine.includes("QTO_JSON_END")) {
        collecting = false;
        processPayload(jsonPayload, res);
        continue; // Don't log the marker
      }

      if (collecting) {
        jsonPayload += line + "\n";
      } else {
        // Only send as log if not collecting JSON
        res.write(
          `data: ${JSON.stringify({ event: "log", message: trimmedLine })}\n\n`,
        );
      }
    }
  });

  py.stderr.on("data", (d: any) => {
    const errorText = d.toString().trim();
    if (errorText) {
      const lines = errorText.split("\n");
      for (const line of lines) {
        if (line.trim()) {
          res.write(
            `data: ${JSON.stringify({ event: "log", message: line.trim() })}\n\n`,
          );
        }
      }
    }
  });

  py.on("close", (code: number) => {
    if (code !== 0) {
      res.write(
        `data: ${JSON.stringify({ event: "error", message: "Python exited with code " + code })}\n\n`,
      );
      res.end();
    } else {
      // If successful, end is handled in processPayload or here if strictly necessary,
      // but usually processPayload should have fired.
      // We can send a final done message if needed, but the payload event serves as success.
      // res.end(); // Handled in processPayload
    }
  });
};

const processPayload = (jsonStr: string, res: Response) => {
  try {
    const payload = JSON.parse(jsonStr);

    // Build BOQ items from payload
    const boqItems: any[] = [];
    let itemCounter = 1;

    if (payload?.summary?.concrete?.volume_m3 > 0) {
      boqItems.push({
        item_no: `C-${itemCounter++}`,
        description: "Concrete Works (Walls, Slabs, Foundations)",
        quantity: payload.summary.concrete.volume_m3,
        unit: "m³",
        notes: `Total area: ${payload.summary.concrete.area_m2} m²`,
      });
    }

    if (payload?.summary?.steel?.weight_tonnes > 0) {
      boqItems.push({
        item_no: `S-${itemCounter++}`,
        description: "Reinforcement Steel Bars",
        quantity: payload.summary.steel.weight_tonnes,
        unit: "tonnes",
        notes: `Total length: ${payload.summary.steel.length_m} m`,
      });
    }

    const responseData = {
      success: true,
      qto: { summary: payload.summary },
      boq: { items: boqItems },
      metadata: payload.metadata,
    };

    res.write(
      `data: ${JSON.stringify({ event: "payload", payload: responseData })}\n\n`,
    );
    res.end();
  } catch (e) {
    console.error("Error parsing QTO JSON:", e);
    res.write(
      `data: ${JSON.stringify({ event: "error", message: "Failed to parse QTO JSON" })}\n\n`,
    );
    res.end();
  }
};

/**
 * Process a single DWG/DXF file and return the result (internal use)
 */
const processSingleFile = (
  filePath: string,
  fileName: string,
  fileIndex: number,
  totalFiles: number,
  res: Response,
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
        } else {
          res.write(
            `data: ${JSON.stringify({ event: "log", fileIndex, message: trimmedLine })}\n\n`,
          );
        }
      }
    });

    py.stderr.on("data", (d: Buffer) => {
      const errorText = d.toString().trim();
      if (errorText) {
        const lines = errorText.split("\n");
        for (const line of lines) {
          if (line.trim()) {
            res.write(
              `data: ${JSON.stringify({ event: "log", fileIndex, message: line.trim() })}\n\n`,
            );
          }
        }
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
 * Aggregate results from multiple file processing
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
 * Process multiple DWG/DXF files sequentially with SSE streaming
 */
export const processMultipleFilesStream = async (
  files: Express.Multer.File[],
  res: Response,
  metadata: TenderMetadata,
): Promise<void> => {
  console.log(`📦 Bulk Upload: Processing ${files.length} files...`);

  if (!files || files.length === 0) {
    throw new Error("❌ No files uploaded");
  }

  // Setup SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  res.write(
    `data: ${JSON.stringify({ event: "log", message: `Starting bulk processing of ${files.length} files` })}\n\n`,
  );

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

      // Notify file start
      res.write(
        `data: ${JSON.stringify({
          event: "file_start",
          fileIndex: i,
          fileName: file.originalname,
          totalFiles: files.length,
        })}\n\n`,
      );

      try {
        const result = await processSingleFile(
          tempFilePath,
          file.originalname,
          i,
          files.length,
          res,
        );

        fileResults.push({
          fileName: file.originalname,
          qtoResult: result,
        });

        res.write(
          `data: ${JSON.stringify({
            event: "file_complete",
            fileIndex: i,
            payload: result,
          })}\n\n`,
        );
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

        res.write(
          `data: ${JSON.stringify({
            event: "file_error",
            fileIndex: i,
            error: errorMessage,
          })}\n\n`,
        );
      }
    }

    // Aggregate and send final result
    const aggregatedResult = aggregateResults(fileResults, metadata);
    res.write(
      `data: ${JSON.stringify({
        event: "batch_complete",
        aggregatedResult,
      })}\n\n`,
    );
  } finally {
    // Cleanup temp files
    for (const tempFile of tempFiles) {
      try {
        await fs.promises.unlink(tempFile);
      } catch {
        // Ignore cleanup errors
      }
    }
    res.end();
  }
};

/**
 * Process a ZIP archive containing DWG/DXF files
 */
export const processZipFile = async (
  zipFile: Express.Multer.File,
  res: Response,
  metadata: TenderMetadata,
): Promise<void> => {
  console.log(`📦 Processing ZIP archive: ${zipFile.originalname}`);

  if (!zipFile) {
    throw new Error("❌ No ZIP file uploaded");
  }

  // Setup SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  res.write(
    `data: ${JSON.stringify({ event: "log", message: `Extracting ZIP archive: ${zipFile.originalname}` })}\n\n`,
  );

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
      res.write(
        `data: ${JSON.stringify({
          event: "error",
          message: "No DWG/DXF files found in ZIP archive",
        })}\n\n`,
      );
      res.end();
      return;
    }

    res.write(
      `data: ${JSON.stringify({
        event: "log",
        message: `Found ${dwgEntries.length} DWG/DXF files in archive`,
      })}\n\n`,
    );

    // Create temp directory and extract files
    await fs.promises.mkdir(tempDir, { recursive: true });
    zip.extractAllTo(tempDir, true);

    // Process each extracted file
    for (let i = 0; i < dwgEntries.length; i++) {
      const entry = dwgEntries[i];
      const fileName = path.basename(entry.entryName);
      const filePath = path.join(tempDir, entry.entryName);

      // Notify file start
      res.write(
        `data: ${JSON.stringify({
          event: "file_start",
          fileIndex: i,
          fileName,
          totalFiles: dwgEntries.length,
        })}\n\n`,
      );

      try {
        const result = await processSingleFile(
          filePath,
          fileName,
          i,
          dwgEntries.length,
          res,
        );

        fileResults.push({
          fileName,
          qtoResult: result,
        });

        res.write(
          `data: ${JSON.stringify({
            event: "file_complete",
            fileIndex: i,
            payload: result,
          })}\n\n`,
        );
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

        res.write(
          `data: ${JSON.stringify({
            event: "file_error",
            fileIndex: i,
            error: errorMessage,
          })}\n\n`,
        );
      }
    }

    // Aggregate and send final result
    const aggregatedResult = aggregateResults(fileResults, metadata);
    res.write(
      `data: ${JSON.stringify({
        event: "batch_complete",
        aggregatedResult,
      })}\n\n`,
    );
  } finally {
    // Cleanup temp directory
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
    res.end();
  }
};

const QtoService = {
  processAndStreamDwgFile,
  processMultipleFilesStream,
  processZipFile,
};

export default QtoService;
