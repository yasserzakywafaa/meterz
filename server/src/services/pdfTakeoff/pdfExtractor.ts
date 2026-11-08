import path from "path";
import { spawn } from "child_process";
import CONFIG from "../../config";
import type { PdfExtractionResult } from "../../models/types/pdfTakeoff";

const SCRIPT_PATH = path.resolve(__dirname, "../../../python/pdf_takeoff/pdf_extractor.py");

/**
 * Run the deterministic vector-PDF extractor (Python + PyMuPDF).
 * Rendered page images are written to `outDir`.
 */
export const extractPdf = (filePath: string, outDir: string): Promise<PdfExtractionResult> =>
  new Promise((resolve, reject) => {
    const args = [
      SCRIPT_PATH,
      filePath,
      "--out-dir",
      outDir,
      "--max-pages",
      String(CONFIG.PDF_TAKEOFF.MAX_PAGES_PER_FILE),
      "--max-polygons",
      String(CONFIG.PDF_TAKEOFF.MAX_POLYGONS_PER_PAGE),
      "--max-per-view",
      String(CONFIG.PDF_TAKEOFF.MAX_POLYGONS_PER_VIEW),
    ];
    const py = spawn("python3", args, { stdio: ["ignore", "pipe", "pipe"] });

    let stdout = "";
    let stderr = "";
    py.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    py.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

    py.on("error", (err) => reject(err));
    py.on("close", (code: number) => {
      const start = stdout.indexOf("QTO_JSON_START");
      const end = stdout.indexOf("QTO_JSON_END");
      if (start === -1 || end === -1) {
        reject(new Error(`PDF extractor exited with code ${code}: ${stderr.trim().slice(0, 300)}`));
        return;
      }
      try {
        const payload = JSON.parse(stdout.slice(start + "QTO_JSON_START".length, end));
        if (payload.error) {
          reject(new Error(`PDF extraction failed: ${payload.error}`));
          return;
        }
        resolve(payload as PdfExtractionResult);
      } catch {
        reject(new Error("Failed to parse PDF extractor output"));
      }
    });
  });
