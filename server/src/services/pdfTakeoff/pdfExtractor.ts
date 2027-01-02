import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import CONFIG from "../../config";
import type { PdfExtractionResult } from "../../models/types/pdfTakeoff";

const SCRIPT_PATH = path.resolve(__dirname, "../../../python/pdf_takeoff/pdf_extractor.py");
const CACHE_DIR = path.join(os.tmpdir(), "pdf_takeoff_cache");
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const runExtractor = (filePath: string, outDir: string, args: string[]): Promise<PdfExtractionResult> =>
  new Promise((resolve, reject) => {
    const py = spawn("python3", [SCRIPT_PATH, filePath, "--out-dir", outDir, ...args], { stdio: ["ignore", "pipe", "pipe"] });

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

const extractorArgs = () => [
  "--max-pages",
  String(CONFIG.PDF_TAKEOFF.MAX_PAGES_PER_FILE),
  "--max-polygons",
  String(CONFIG.PDF_TAKEOFF.MAX_POLYGONS_PER_PAGE),
  "--max-per-view",
  String(CONFIG.PDF_TAKEOFF.MAX_POLYGONS_PER_VIEW),
];

/** Cache folder keyed by file content, settings and extractor version. */
const cacheDirFor = async (filePath: string, args: string[]) => {
  const folder = path.dirname(SCRIPT_PATH);
  const names = (await fs.promises.readdir(folder)).filter((n) => n.endsWith(".py")).sort();
  const scripts = await Promise.all(names.map((n) => fs.promises.stat(path.join(folder, n))));
  const hash = crypto.createHash("sha1");
  hash.update(await fs.promises.readFile(filePath));
  hash.update(JSON.stringify(args));
  hash.update(scripts.map((s) => s.mtimeMs).join(","));
  return path.join(CACHE_DIR, hash.digest("hex"));
};

const imagesOf = (r: PdfExtractionResult): string[] =>
  r.pages.flatMap((p) => [p.preview_path, ...p.views.flatMap((v) => v.tiles.map((t) => t.path))]).filter(Boolean);

/** Drop cache entries older than the TTL (best effort). */
const pruneCache = async () => {
  try {
    const now = Date.now();
    for (const name of await fs.promises.readdir(CACHE_DIR)) {
      const dir = path.join(CACHE_DIR, name);
      const st = await fs.promises.stat(dir).catch(() => null);
      if (st && now - st.mtimeMs > CACHE_TTL_MS) await fs.promises.rm(dir, { recursive: true, force: true });
    }
  } catch {
    /* no cache yet */
  }
};

/**
 * Run the deterministic vector-PDF extractor (Python + PyMuPDF; pages run in
 * parallel). Rendered page images are written to `outDir`.
 *
 * Results are cached for a few hours by file content + settings, so a re-run
 * of the same drawings (retry, re-upload) skips extraction; cached images live
 * in the cache folder. Replay mode never uses the cache (its requests must
 * point at images in the replay folder).
 */
export const extractPdf = async (filePath: string, outDir: string): Promise<PdfExtractionResult> => {
  const args = extractorArgs();
  const useCache = CONFIG.PDF_TAKEOFF.CACHE && !process.env.PDF_TAKEOFF_REPLAY_DIR;
  if (!useCache) return runExtractor(filePath, outDir, args);

  const dir = await cacheDirFor(filePath, args);
  const resultPath = path.join(dir, "result.json");
  try {
    const cached = JSON.parse(await fs.promises.readFile(resultPath, "utf8")) as PdfExtractionResult;
    if (imagesOf(cached).every((p) => fs.existsSync(p))) {
      const now = new Date();
      await fs.promises.utimes(dir, now, now).catch(() => undefined);
      return cached;
    }
  } catch {
    /* not cached */
  }
  await fs.promises.mkdir(dir, { recursive: true });
  const result = await runExtractor(filePath, dir, args);
  await fs.promises.writeFile(resultPath, JSON.stringify(result)).catch(() => undefined);
  pruneCache();
  return result;
};

/** For tests: is this file's extraction cached? */
export const isExtractionCached = async (filePath: string): Promise<boolean> =>
  fs.existsSync(path.join(await cacheDirFor(filePath, extractorArgs()), "result.json"));
