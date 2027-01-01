/**
 * Benchmark the PDF takeoff on real drawing sets.
 *
 *   yarn pdf-takeoff:benchmark <folder> [--ai] [--replay <dir>] [--out report.json]
 *
 * For every *.pdf in <folder>:
 *   - always: runs the extractor and prints per sheet the views found (title,
 *     scale text, shape count), tables, hatch/layer stats and warnings
 *   - with --ai (needs OPENROUTER_API_KEY_DEV/PROD): runs the full pipeline with
 *     the configured vision model and prints per-view scale status, elements
 *     labelled and the quantities
 *
 *   - with --replay <dir> (implies --ai, no API key needed): model calls are
 *     written to <dir>/requests and answered from <dir>/answers, so another
 *     model (e.g. Claude in a coding session) can play the vision model. Run
 *     again after answering: sheet passes first, then view passes, then results.
 *
 * Optional <folder>/expected.json gives known quantities to compare against:
 *   { "S-101.pdf": { "concrete_m3": 59.04, "steel_t": 5.06 } }
 *
 * Keep real client drawings out of git (python/pdf_takeoff/tests/samples/ is ignored).
 */

import fs from "fs";
import os from "os";
import path from "path";
import CONFIG from "../../../config";
import { extractPdf } from "../pdfExtractor";
import { withAiRun } from "../../ai/run";
import { processPdfFiles } from "../../PdfTakeoffService";

interface Expected {
  concrete_m3?: number;
  steel_t?: number;
}

const pctErr = (actual: number, expected?: number) =>
  expected && expected > 0 ? `${(((actual - expected) / expected) * 100).toFixed(1)}%` : "n/a";

const main = async () => {
  const args = process.argv.slice(2);
  const folder = args.find((a, i) => !a.startsWith("--") && !["--replay", "--out"].includes(args[i - 1]));
  const replayIdx = args.indexOf("--replay");
  const replayDir = replayIdx >= 0 ? path.resolve(args[replayIdx + 1]) : null;
  if (replayDir) process.env.PDF_TAKEOFF_REPLAY_DIR = replayDir;
  const useAi = args.includes("--ai") || !!replayDir;
  const outIdx = args.indexOf("--out");
  const outPath = outIdx >= 0 ? args[outIdx + 1] : null;
  if (!folder || !fs.existsSync(folder)) {
    console.error("Usage: yarn pdf-takeoff:benchmark <folder> [--ai] [--out report.json]");
    process.exit(2);
  }
  if (useAi && !replayDir && !CONFIG.OPENROUTER_API_KEY) {
    console.error("--ai needs OPENROUTER_API_KEY_DEV (development) or OPENROUTER_API_KEY_PROD.");
    process.exit(2);
  }
  const expectedPath = path.join(folder, "expected.json");
  const expected: Record<string, Expected> = fs.existsSync(expectedPath)
    ? JSON.parse(fs.readFileSync(expectedPath, "utf8"))
    : {};
  const files = fs.readdirSync(folder).filter((f) => f.toLowerCase().endsWith(".pdf")).sort();
  const report: any[] = [];

  for (const file of files) {
    const full = path.join(folder, file);
    console.log(`\n=== ${file} ===`);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pdf_bench_"));
    const started = Date.now();
    try {
      const ex = await extractPdf(full, tmp);
      const entry: any = { file, pages: [], extractSeconds: (Date.now() - started) / 1000 };
      for (const p of ex.pages) {
        console.log(
          `  sheet ${p.page_number}: ${p.paper_size || "?"} ${p.is_vector ? "vector" : "SCANNED"}, ` +
            `${p.views.length} views, ${p.polygons.length}/${p.polygon_count_total} shapes, ` +
            `${p.tables.length} tables, ${p.hatch_segment_count ?? 0} hatch strokes, ` +
            `${p.layer_excluded_paths ?? 0} paths on excluded layers, title block ${p.title_block ? "found" : "not found"}`,
        );
        for (const v of p.views) {
          console.log(
            `    ${v.id}: ${JSON.stringify(v.title)} kind~${v.kind_hint} scale text ${
              v.scale_candidates.map((c) => `1:${c.ratio}`).join(",") || "none"
            }, ${v.polygon_count} shapes, ${v.tiles.length} tile(s)`,
          );
        }
        entry.pages.push({
          page: p.page_number,
          views: p.views.map((v) => ({ id: v.id, title: v.title, scales: v.scale_candidates.map((c) => c.ratio), shapes: v.polygon_count })),
          tables: p.tables.map((t) => t.rows[0]),
        });
      }
      for (const w of ex.warnings) console.log(`  ! ${w}`);
      console.log(`  extraction: ${entry.extractSeconds.toFixed(1)} s`);

      if (useAi) {
        const t0 = Date.now();
        const buffer = fs.readFileSync(full);
        const result = await processPdfFiles(
          [{ buffer, originalname: file } as Express.Multer.File],
          {},
          {},
        );
        const fr = result.fileResults[0];
        const detail = result.pdfTakeoff.files[0];
        const summary = fr.qtoResult.qto.summary;
        console.log(`  AI pipeline: ${((Date.now() - t0) / 1000).toFixed(1)} s, model ${result.pdfTakeoff.model}`);
        if (!fr.qtoResult.success) console.log(`  ✗ ${fr.qtoResult.error}`);
        for (const s of detail?.pageScales || []) {
          console.log(`    p${s.pageIndex + 1} ${s.viewId}: scale ${s.status} 1:${s.ratioUsed ?? "?"} ${s.system ?? ""}`);
        }
        const pending = (detail?.draft.pages || []).flatMap((p) => p.warnings.filter((w) => /answer pending/.test(w)));
        if (pending.length) console.log(`    ${pending.length} AI answer(s) pending in ${replayDir}/requests`);
        for (const item of fr.qtoResult.boq.items) console.log(`    BOQ ${item.item_no} ${item.description}: ${item.quantity} ${item.unit} — ${item.notes}`);
        const els = detail?.elements || [];
        const byType: Record<string, number> = {};
        for (const e of els.filter((x) => x.included)) byType[e.elementType] = (byType[e.elementType] || 0) + 1;
        console.log(`    elements: ${JSON.stringify(byType)}; low confidence ${els.filter((e) => e.confidence === "low").length}; defaults ${els.filter((e) => e.dimensionSource === "default").length}`);
        const exp = expected[file] || {};
        console.log(
          `    concrete ${summary.concrete.volume_m3} m3 (expected ${exp.concrete_m3 ?? "?"}, error ${pctErr(summary.concrete.volume_m3, exp.concrete_m3)}); ` +
            `steel ${summary.steel.weight_tonnes} t (expected ${exp.steel_t ?? "?"}, error ${pctErr(summary.steel.weight_tonnes, exp.steel_t)})`,
        );
        entry.ai = {
          seconds: (Date.now() - t0) / 1000,
          summary,
          expected: exp,
          scales: detail?.pageScales,
          elements: byType,
          boq: fr.qtoResult.boq.items,
          details: detail?.elements,
          warnings: detail?.warnings,
        };
      }
      report.push(entry);
    } catch (err) {
      console.log(`  ✗ failed: ${err instanceof Error ? err.message : err}`);
      report.push({ file, error: String(err) });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(`\nReport written to ${outPath}`);
  }
};

// every model call of a benchmark counts against one limit
withAiRun({ surface: "test", kind: "pdf", files: 0, limitUsd: Number(process.env.AI_TEST_LIMIT_USD) || 1 }, main).catch((err) => {
  console.error(err);
  process.exit(1);
});
