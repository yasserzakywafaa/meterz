/**
 * yarn steel:takeoff <drawing.pdf ...> [--out steel.xlsx] [--json result.json]
 * Reads the PDFs by code (no AI) and prints the steel by floor and item, with everything still open.
 */

import fs from "fs";
import os from "os";
import path from "path";
import { extractPdf } from "../pdfTakeoff/pdfExtractor";
import { steelFromSheets, type SheetFacts } from "./index";
import { buildWorkbook, renderText } from "./report";

const main = async () => {
  const args = process.argv.slice(2);
  const option = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const out = option("--out");
  const json = option("--json");
  if (!args.length) {
    console.error("Usage: yarn steel:takeoff <drawing.pdf ...> [--out steel.xlsx] [--json result.json]");
    process.exit(2);
  }
  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "steel-"));
  try {
    const sheets: SheetFacts[] = [];
    const warnings: string[] = [];
    const results = await Promise.all(args.map((file, i) => extractPdf(path.resolve(file), path.join(tmp, String(i)))));
    results.forEach((r, i) => {
      const name = path.basename(args[i]).replace(/\.pdf$/i, "");
      for (const p of r.pages) {
        if (p.rebar) sheets.push({ sheet: name, page: p.page_number, rebar: p.rebar });
        else warnings.push(`${name}, page ${p.page_number}: nothing was read (a scanned sheet?)`);
      }
    });
    const t = steelFromSheets(sheets);
    console.log(renderText(t));
    for (const w of warnings) console.log(w);
    if (out) await buildWorkbook(t).xlsx.writeFile(path.resolve(out));
    if (json) await fs.promises.writeFile(path.resolve(json), JSON.stringify(t, null, 1));
  } finally {
    await fs.promises.rm(tmp, { recursive: true, force: true });
  }
};

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
