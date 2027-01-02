/**
 * Schedules the software did not recognise: a plan shows beam or column marks, but no schedule of the
 * set has rows for them, so their steel would be zero. The AI then copies the cells of the table as
 * they are printed. It gives no quantity: code keeps only cells whose values are printed on that
 * sheet, reads the bars out of them (python/pdf_takeoff/schedules.py) and calculates. Every line that
 * rests on such a row says so.
 */

import { spawn } from "child_process";
import path from "path";
import type { PdfPageExtraction } from "../../models/types/pdfTakeoff";
import type { ReadSchedule, ReadView, SheetRebar } from "../steelTakeoff";

type Kind = ReadSchedule["kind"];
export interface CopiedTable {
  kind: Kind;
  rows: string[][];
}
type PageFacts = Pick<PdfPageExtraction, "texts"> & { rebar?: SheetRebar | null };

const KINDS: Kind[] = ["beam", "tie_beam", "slab", "column", "footing", "wall"];
/** more than this is no longer "one schedule was not recognised" */
export const MAX_SCHEDULE_SHEETS = 3;
const MAX_ROWS = 80;
const MAX_COLUMNS = 30;

const BAR = /\d{0,2}\s*(?:[TYHRØΦφ∅]|#)\s*\d{1,2}\b/;
const marksOf = (v: ReadView): Record<Kind, number> => ({
  beam: v.beams.filter((b) => !b.tie).length, tie_beam: v.beams.filter((b) => b.tie).length,
  slab: v.marks.slab.length, column: v.marks.column.length, footing: v.marks.footing.length, wall: v.marks.wall?.length ?? 0,
});

/** Kinds marked on a plan that no schedule of the set explains. */
export const missingSchedules = (pages: PageFacts[]): Kind[] => {
  const has = new Set(pages.flatMap((p) => p.rebar?.schedules.filter((s) => s.rows.length).map((s) => s.kind) ?? []));
  return KINDS.filter((k) => !has.has(k) && pages.some((p) => p.rebar?.views.some((v) => marksOf(v)[k] >= 3)));
};

/** The sheets such a schedule can be on: the word, and bars beside it. The most bars first. */
export const scheduleSheets = <P extends PageFacts>(pages: P[]): P[] =>
  pages
    .map((page) => ({ page, bars: page.texts.filter((t) => BAR.test(t.text)).length }))
    .filter(({ page, bars }) => bars >= 4 && page.texts.some((t) => /SCHEDULE|جدول/i.test(t.text)))
    .sort((a, b) => b.bars - a.bars)
    .slice(0, MAX_SCHEDULE_SHEETS)
    .map(({ page }) => page);

export const SCHEDULE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["tables"],
  properties: {
    tables: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["kind", "rows"],
        properties: { kind: { type: "string", enum: KINDS }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } },
      },
    },
  },
} as const;

export const schedulePrompt = (kinds: Kind[]): string => `You copy reinforcement schedules from a structural drawing, cell by cell. Software reads the bars and calculates; you only copy.

Copy every schedule of these kinds on the sheet: ${kinds.map((k) => k.replace("_", " ")).join(", ")}. Leave out every other table, legends and typical details.
- rows: the header rows first, then one row for each mark. The first cell of a row is the mark (B1, C2, F3).
- If the marks run along the top of the drawn table, turn the table so that each mark is a row.
- Every row has the same number of cells. A merged header is written in its first column, the cells after it are "". An empty cell is "".
- Copy every cell exactly as it is printed (3T16+2T12, T10@150, 250x600). Never calculate, convert, complete or guess; a cell you cannot read is "".
- No such schedule on the sheet: an empty list.`;

const squash = (s: string) => s.toUpperCase().replace(/\s+/g, "");
/** Is every value of this cell printed on the sheet? "3T16" is not found inside "13T16". */
const printed = (cell: string, texts: string[]): boolean =>
  cell.split(/[\s+,;/()]+/).map(squash).filter((x) => /\d/.test(x)).every((value) =>
    texts.some((t) => {
      for (let i = t.indexOf(value); i >= 0; i = t.indexOf(value, i + 1)) if (!/\d/.test(t[i - 1] ?? "") && !/\d/.test(t[i + value.length] ?? "")) return true;
      return false;
    }));

/** The tables of an answer, without cells that are not printed on the sheet. `refused`: how many. */
export const copiedTables = (answer: unknown, page: PageFacts, kinds: Kind[]): { tables: CopiedTable[]; refused: number } => {
  const texts = page.texts.map((t) => squash(t.text));
  const list = (answer as { tables?: unknown } | null)?.tables;
  let refused = 0;
  const tables = (Array.isArray(list) ? list : []).slice(0, 10).flatMap((t): CopiedTable[] => {
    const { kind, rows } = (t ?? {}) as { kind?: Kind; rows?: unknown };
    if (!kind || !kinds.includes(kind) || !Array.isArray(rows)) return [];
    const cells = rows.slice(0, MAX_ROWS).filter(Array.isArray).map((r) => r.slice(0, MAX_COLUMNS).map((c: unknown) => {
      const cell = typeof c === "string" ? c.slice(0, 200) : "";
      if (printed(cell, texts)) return cell;
      refused++;
      return "";
    }));
    return cells.length > 1 ? [{ kind, rows: cells }] : [];
  });
  return { tables, refused };
};

/** For the cheaper model: a table came back, and nearly all of it is printed on the sheet. */
export const scheduleProblem = (answer: unknown, page: PageFacts, kinds: Kind[]): string | null => {
  const { tables, refused } = copiedTables(answer, page, kinds);
  const filled = tables.reduce((a, t) => a + t.rows.flat().filter(Boolean).length, 0);
  return !tables.length ? "no schedule was copied" : refused > filled * 0.05 ? `${refused} cells are not printed on the sheet` : null;
};

/** The cells read by the same code as any other schedule. */
export const readCopied = (tables: CopiedTable[]): Promise<ReadSchedule[]> =>
  new Promise((resolve, reject) => {
    const py = spawn("python3", [path.resolve(__dirname, "../../../python/pdf_takeoff/schedules.py")], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    const late = setTimeout(() => py.kill("SIGKILL"), 20_000);
    py.stdout.on("data", (d: Buffer) => (out += d));
    py.stderr.on("data", (d: Buffer) => (err += d));
    py.on("error", reject);
    py.on("close", (code) => {
      clearTimeout(late);
      try {
        if (code !== 0) throw new Error(err.slice(-300) || `exit ${code}`);
        resolve((JSON.parse(out) as ReadSchedule[]).map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, copied: true as const })) })));
      } catch (e) {
        reject(e);
      }
    });
    py.stdin.on("error", () => undefined);
    py.stdin.end(JSON.stringify(tables));
  });
