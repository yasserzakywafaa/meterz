/**
 * Score the PDF takeoff against known quantities (regression gate).
 *
 *   yarn pdf-takeoff:score <manifest.json> [--ai]
 *
 * manifest.json:
 *   { "cases": [ {
 *       "name": "Job 123 foundations",
 *       "files": ["job123/S-100.pdf", "job123/S-500.pdf"],   // read as one drawing set
 *       "generate": { "simple.pdf": "make_fixture.py" },     // optional: build fixtures first
 *       "replay": "replay/job123",                           // answers/ from a previous run
 *       "options": { "unitSystem": "metric" },
 *       "expected": {
 *         "concrete_m3": 412.5,                              // whole job
 *         "by_type": { "slab": 230.1, "footing": 41.2 },     // element type -> m³
 *         "boq": { "Formwork to slabs": 512 }                // BOQ description prefix -> quantity in the BOQ unit
 *       },
 *       "tolerance_pct": 5
 *   } ] }
 *
 * Paths are relative to the manifest. With "replay", model answers come from
 * <replay>/answers (copied to a temp folder, so the repo stays clean) and the
 * case fails if one is missing. Without it, --ai runs the configured vision
 * model live (needs an OpenRouter key). Exit code 1 if any number is outside
 * its tolerance — use it with replay answers before a release, and on your own past jobs
 * (drawings + the BOQ you priced) to measure real accuracy.
 */

import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import CONFIG from "../../../config";
import { processPdfFiles } from "../../PdfTakeoffService";
import type { PdfTakeoffOptions } from "../../../models/types/pdfTakeoff";

interface Case {
  name: string;
  files: string[];
  generate?: Record<string, string>;
  replay?: string;
  options?: PdfTakeoffOptions;
  expected: { concrete_m3?: number; by_type?: Record<string, number>; boq?: Record<string, number> };
  tolerance_pct?: number;
}

const PY_TESTS = path.resolve(__dirname, "../../../../python/pdf_takeoff/tests");

const main = async () => {
  const args = process.argv.slice(2);
  const manifestPath = args.find((a) => !a.startsWith("--"));
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    console.error("Usage: yarn pdf-takeoff:score <manifest.json> [--ai]");
    process.exit(2);
  }
  const live = args.includes("--ai");
  const base = path.dirname(path.resolve(manifestPath));
  const { cases } = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { cases: Case[] };
  let failures = 0;
  const summary: string[] = [];

  for (const c of cases) {
    console.log(`\n=== ${c.name} ===`);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_score_"));
    try {
      for (const [out, script] of Object.entries(c.generate || {})) {
        execFileSync("python3", [path.join(PY_TESTS, script), path.join(work, out)]);
      }
      const resolveFile = (f: string) => (c.generate?.[f] ? path.join(work, f) : path.resolve(base, f));
      if (c.replay) {
        const replay = path.join(work, "replay");
        fs.mkdirSync(path.join(replay, "answers"), { recursive: true });
        const src = path.resolve(base, c.replay, "answers");
        for (const f of fs.existsSync(src) ? fs.readdirSync(src) : []) fs.copyFileSync(path.join(src, f), path.join(replay, "answers", f));
        process.env.PDF_TAKEOFF_REPLAY_DIR = replay;
      } else if (!live) {
        console.log("  skipped: no replay answers (use --ai to run the model live)");
        continue;
      } else {
        delete process.env.PDF_TAKEOFF_REPLAY_DIR;
        if (!CONFIG.OPENROUTER_API_KEY) throw new Error("--ai needs an OpenRouter API key");
      }
      const result = await processPdfFiles(
        c.files.map((f) => ({ buffer: fs.readFileSync(resolveFile(f)), originalname: path.basename(f) }) as Express.Multer.File),
        {},
        c.options || {},
      );
      const pending = result.pdfTakeoff.files.flatMap((f) => f.draft.pages.flatMap((p) => p.warnings)).filter((w) => /answer pending/.test(w));
      if (c.replay && process.env.PDF_TAKEOFF_REPLAY_DIR) {
        const reqDir = path.join(process.env.PDF_TAKEOFF_REPLAY_DIR, "requests");
        const missing = fs.existsSync(reqDir) ? fs.readdirSync(reqDir) : [];
        if (missing.length) {
          console.log(`  ✗ ${missing.length} answer(s) missing: ${missing.join(", ")}`);
          failures++;
          summary.push(`✗ ${c.name}: answers missing`);
          continue;
        }
      }
      if (pending.length) console.log(`  ! ${pending.length} pending`);

      const tol = c.tolerance_pct ?? 5;
      const rows: Array<[string, number, number]> = [];
      const elements = result.pdfTakeoff.files.flatMap((f) => f.elements.filter((e) => e.included));
      if (c.expected.concrete_m3 != null) rows.push(["concrete m³", elements.reduce((s, e) => s + e.volumeM3, 0), c.expected.concrete_m3]);
      for (const [type, exp] of Object.entries(c.expected.by_type || {})) {
        rows.push([`${type} m³`, elements.filter((e) => e.elementType === type).reduce((s, e) => s + e.volumeM3, 0), exp]);
      }
      const items = result.fileResults.flatMap((f) => f.qtoResult.boq.items);
      for (const [prefix, exp] of Object.entries(c.expected.boq || {})) {
        const got = items.filter((i) => i.description.startsWith(prefix)).reduce((s, i) => s + i.quantity, 0);
        rows.push([prefix, got, exp]);
      }
      let ok = true;
      for (const [what, got, exp] of rows) {
        const err = exp ? ((got - exp) / exp) * 100 : got === 0 ? 0 : 100;
        const pass = Math.abs(err) <= tol;
        ok &&= pass;
        console.log(`  ${pass ? "✓" : "✗"} ${what.padEnd(34)} ${got.toFixed(3).padStart(10)} vs ${exp.toFixed(3).padStart(10)}  ${err >= 0 ? "+" : ""}${err.toFixed(1)}%`);
      }
      const warnings = result.pdfTakeoff.files.flatMap((f) => f.warnings);
      console.log(`  ${warnings.length} warning(s) for the QS`);
      if (!ok) failures++;
      summary.push(`${ok ? "✓" : "✗"} ${c.name} (±${tol}%)`);
    } catch (err) {
      failures++;
      summary.push(`✗ ${c.name}: ${err instanceof Error ? err.message : err}`);
      console.log(`  ✗ ${err instanceof Error ? err.message : err}`);
    } finally {
      delete process.env.PDF_TAKEOFF_REPLAY_DIR;
      fs.rmSync(work, { recursive: true, force: true });
    }
  }
  console.log(`\n${summary.join("\n")}`);
  process.exit(failures ? 1 : 0);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
