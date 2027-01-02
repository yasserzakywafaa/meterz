/**
 * Steel of a whole PDF drawing set by the Meterz steel rules (services/steelTakeoff), for the app:
 * from the drafts to one result, and from that result to the BOQ lines of each file. Where it covers
 * an element, the older steel (mesh labels, bar lists, kg/m³ rates) is left out of the BOQ.
 */

import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import type { PdfDraftPage, PdfElementType, PdfPageExtraction, PdfSetContext, PdfTakeoffDraft } from "../../models/types/pdfTakeoff";
import {
  isCounted, type ConcreteMember,
  applyLinks, linkContext, linkProblem, linkTask, readLinkAnswer, ruleOf, rulesOfLine, STANDARD_RULEBOOK, steelFromSheets,
  type Box, type ReadSchedule, type ReadView, type Rulebook, type RuleId, type SectionCheck, type SheetFacts, type SteelEdits, type SheetRebar, type SteelElement, type SteelTakeoff,
} from "../steelTakeoff";
import type { AnswerCheck } from "../ai/escalate";
import { rulebookVersion } from "../steelTakeoff/rulebookEdits";
import { RULEBOOK_LANGUAGES, rulebookText, type RulebookLanguage } from "../steelTakeoff/rulebookText";

/** A draft sent back by the browser that is not what this server made. */
export class MalformedDraftError extends Error {}

export interface SteelForSet extends Omit<SteelTakeoff, "assumed"> {
  /** steel of rules that fill a gap and are not confirmed yet: beside the total, never in it */
  assumed: (SteelTakeoff["assumed"][number] & { title: Record<RulebookLanguage, string> })[];
  /** which uploaded file a sheet name belongs to (edits are kept in that file's draft), and what it gives the others */
  sheets: { sheet: string; fileName: string; schedules: ReadSchedule["kind"][]; sections: number }[];
  /** what the AI linked, what was refused, and the weight before it did */
  ai: { applied: number; refused: string[]; codeKg: number } | null;
  /** elements whose main bars were not read: beside what was counted, the BOQ keeps its rate for the rest */
  rateKept: SteelElement[];
  /** the rules this result uses, by how much rests on them; `at` is when an admin confirmed it */
  rulesUsed: { id: RuleId; title: Record<RulebookLanguage, string>; confirmed: boolean; at?: string; kg: number }[];
  /** of the steel rules it was calculated with: another one means the totals have to be run again */
  rulesVersion: string;
}

/** One plan as a clean picture, for the review steps. Kept by the browser, never sent back. */
export interface SteelImage {
  sheet: string;
  page: number;
  view: string;
  title: string;
  /** the part of the sheet it shows, in points */
  clip: Box;
  src: string;
}

export interface PdfSteelForFile {
  /** element types whose older steel is replaced */
  replaces: PdfElementType[];
  /** element types some steel was counted for: a bar list would count it twice */
  counted: PdfElementType[];
  /** counted and assumed steel of this file in kg, which a rate for the same elements already covers */
  known: Partial<Record<PdfElementType, number>>;
  items: { description: string; kg: number; metres: number; notes: string }[];
  /** concrete of this file the software measured; it takes the place of what the AI labelled in the same plans */
  concrete?: ConcreteMember[];
  /** the columns of the whole set are measured from one plan and the levels */
  columns?: boolean;
}

/** What the AI calls an element of the steel takeoff. */
export const AI_TYPES: Partial<Record<SteelElement, PdfElementType[]>> = {
  slab: ["slab"], beam: ["beam"], tie_beam: ["beam"], column: ["column"], wall: ["wall"], footing: ["footing", "foundation"],
};

const REPLACES = AI_TYPES;
/** The bars without which an element is not really taken off: its rate then stays in the BOQ. */
const MAIN_BARS: Partial<Record<SteelElement, RuleId>> = { slab: "MESH", beam: "BEAM-BOTTOM", column: "COLUMN-BAR", wall: "WALL", footing: "FOOTING" };
const BOQ_NAME: Record<SteelElement, string> = {
  slab: "slabs", beam: "beams", tie_beam: "tie beams", column: "columns", wall: "walls", footing: "footings", stair: "stairs", other: "other elements",
};

/** A name for every file: without its ending, and never the same twice (record ids start with it). */
export const sheetNames = (fileNames: string[]): string[] => {
  const seen = new Map<string, number>();
  return fileNames.map((f) => {
    const base = f.replace(/\.pdf$/i, "");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
};

/** What the browser needs to recompute; the texts and notes are only for the AI. */
const slim = (r: SheetRebar): SheetRebar => ({
  ...r,
  note_lines: undefined,
  views: r.views.map((v) => ({ ...v, texts: undefined })),
});
export const draftRebar = (page: PdfPageExtraction): SheetRebar | undefined => (page.rebar ? slim(page.rebar) : undefined);

/** What a plan says about bars, in any order. */
const barsOf = (v: ReadView) => JSON.stringify([...v.beams, ...v.sets, ...v.counted].map((x) => x.text).concat(v.mesh.map((m) => `${m.top?.dia}-${m.top?.spacing}/${m.bottom?.dia}-${m.bottom?.spacing}`)).sort());

const placeOf = (d: PdfTakeoffDraft, p: PdfDraftPage, v: ReadView) => JSON.stringify([d.fileName, p.pageIndex, v.view_id]);

/** Plans with one title and the same shapes may still be two: the layout of a floor and its bars. Only with the same bars is the second one a copy. */
const copiesOf = (drafts: PdfTakeoffDraft[], ctx: PdfSetContext): Set<string> => {
  if (!ctx.excludedViews.length) return new Set();
  const views = drafts.flatMap((d) => d.pages.flatMap((p) => (p.rebar?.views ?? []).map((v) => ({ v, at: placeOf(d, p, v), out: ctx.excludedViews.some((x) => x.fileName === d.fileName && x.pageIndex === p.pageIndex && x.viewId === v.view_id) }))));
  const kept = new Set(views.filter((x) => !x.out).map((x) => barsOf(x.v)));
  return new Set(views.filter((x) => x.out && kept.has(barsOf(x.v))).map((x) => x.at));
};

const withLabels = (draft: PdfTakeoffDraft, page: PdfDraftPage, copies: Set<string>): SheetRebar => ({
  ...page.rebar!,
  views: page.rebar!.views.filter((v) => !copies.has(placeOf(draft, page, v))).map((v) => {
    const repeat = page.views.find((x) => x.id === v.view_id)?.repeat;
    return repeat && repeat > 1 ? { ...v, repeat: Math.min(200, repeat) } : v;
  }),
});

/** The steel in one line, for the page that waits for the rest. */
export interface SteelPreview {
  kg: number;
  partial: boolean;
  allowanceKg: number | null;
}
export const steelPreview = (s: SteelForSet | null): SteelPreview | undefined =>
  s ? { kg: s.total_kg, partial: s.partial, allowanceKg: s.allowance.kg } : undefined;

/** What was read on every sheet; a plan printed twice once. */
const factsOf = (drafts: PdfTakeoffDraft[], names: string[], ctx: PdfSetContext): SheetFacts[] => {
  const copies = readable(() => copiesOf(drafts, ctx));
  return drafts.flatMap((d, i) =>
    d.pages
      .filter((p) => p.rebar)
      .map((p) => ({
        sheet: names[i],
        page: p.pageNumber,
        rebar: withLabels(d, p, copies),
      })),
  );
};

/** Drafts come back from the browser: what this server did not make is refused, not a crash. */
const readable = <T>(work: () => T): T => {
  try {
    return work();
  } catch (e) {
    throw new MalformedDraftError(`The steel of these drafts could not be worked out: ${e instanceof Error ? e.message : e}`);
  }
};

/** The steel of the set, or null when nothing about steel was read. */
export const steelOfDrafts = (
  drafts: PdfTakeoffDraft[],
  ctx: PdfSetContext,
  opts: { uplift?: Record<string, number>; ai?: SteelForSet["ai"]; rulebook?: Rulebook; edits?: SteelEdits; checks?: Record<string, SectionCheck> } = {},
): SteelForSet | null => {
  const names = sheetNames(drafts.map((d) => d.fileName));
  const sheets = factsOf(drafts, names, ctx);
  if (!sheets.length) return null;
  // percentages set in the project are added; without them nothing is, and the result says so
  const u = opts.uplift;
  const uplift = u && { slab: u.slab, beam: u.beam, tie_beam: u.beam, column: u.column, footing: u.footing ?? u.foundation };
  const t = readable(() => steelFromSheets(sheets, { rulebook: opts.rulebook, settings: uplift ? { uplift } : {}, edits: opts.edits, checks: opts.checks }));
  if (!t.lines.length) return null;
  const measured = (types: PdfElementType[]) => t.concrete.some((m) => AI_TYPES[m.element]?.some((x) => types.includes(x))) || drafts.some((d) => d.pages.some((p) => p.elements.some((e) => e.include && types.includes(e.elementType))));
  const rateKept = [...new Set(t.lines.map((l) => l.element))].filter((e) => {
    const main = MAIN_BARS[e];
    return main && !t.lines.some((l) => l.element === e && l.rule === main && l.status !== "open") && measured(REPLACES[e] ?? []);
  });
  const book = opts.rulebook ?? STANDARD_RULEBOOK;
  const kgOf = new Map<RuleId, number>();
  for (const l of t.lines) if (isCounted(l)) for (const id of rulesOfLine(l)) kgOf.set(id, (kgOf.get(id) ?? 0) + l.kg);
  const titleOf = (id: RuleId) => Object.fromEntries(RULEBOOK_LANGUAGES.map((l) => [l, rulebookText(ruleOf(id, book.rules).title, l)])) as Record<RulebookLanguage, string>;
  return {
    ...t,
    assumed: t.assumed.map((a) => ({ ...a, title: titleOf(a.rule) })),
    rulesVersion: rulebookVersion(book),
    rulesUsed: [...kgOf].sort((a, b) => b[1] - a[1]).map(([id, kg]) => {
      const { confirmed } = ruleOf(id, book.rules);
      const at = book.confirmedAt?.[id];
      return { id, title: titleOf(id), confirmed, ...(at ? { at } : {}), kg };
    }),
    remarks: [...t.remarks, ...rateKept.map((e) => `The main bars of the ${BOQ_NAME[e]} could not be read, so the BOQ keeps its provisional rate for the rest of their steel.`)],
    sheets: names.map((sheet, i) => {
      const read = drafts[i].pages.flatMap((p) => (p.rebar ? [p.rebar] : []));
      return {
        sheet,
        fileName: drafts[i].fileName,
        schedules: [...new Set(read.flatMap((r) => r.schedules.filter((x) => x.rows.length).map((x) => x.kind)))],
        sections: new Set(read.flatMap((r) => r.section_bars?.sections ?? [])).size,
      };
    }),
    ai: opts.ai ?? null,
    rateKept,
  };
};

/** BOQ lines per file, in the order of the drafts. Every description says "partial" while bars of that element are open. */
export const steelPerFile = (steel: SteelForSet | null, rulebook: Rulebook = STANDARD_RULEBOOK): PdfSteelForFile[] => {
  if (!steel) return [];
  const typesOf = (elements: SteelElement[]) => [...new Set(elements.flatMap((e) => REPLACES[e] ?? []))];
  const counted = Object.entries(steel.by_element).filter(([, kg]) => (kg ?? 0) > 0).map(([e]) => e as SteelElement);
  const kept = typesOf(steel.rateKept);
  const replaces = typesOf([...new Set(steel.lines.filter((l) => l.status !== "open").map((l) => l.element))]).filter((x) => !kept.includes(x));
  return steel.sheets.map(({ sheet }) => {
    const mine = steel.lines.filter((l) => l.sheet === sheet && isCounted(l));
    const known: PdfSteelForFile["known"] = {};
    for (const l of steel.lines) if (l.sheet === sheet && l.status !== "open") for (const x of REPLACES[l.element]?.slice(0, 1) ?? []) known[x] = (known[x] ?? 0) + l.kg;
    return {
      replaces,
      counted: typesOf(counted),
      known,
      concrete: steel.concrete.filter((m) => m.sheet === sheet),
      columns: steel.concrete.some((m) => m.element === "column"),
      items: counted.flatMap((e) => {
        const lines = mine.filter((l) => l.element === e);
        if (!lines.length) return [];
        const open = steel.open.filter((o) => o.element === e);
        const assumed = steel.assumed.filter((o) => o.element === e);
        const awaiting = lines.flatMap(rulesOfLine).some((id) => !ruleOf(id, rulebook.rules).confirmed);
        return [{
          description: `Reinforcement steel: ${BOQ_NAME[e]}${open.length || assumed.length ? " (partial)" : ""}`,
          kg: lines.reduce((a, l) => a + l.kg, 0),
          metres: lines.reduce((a, l) => a + l.metres, 0),
          notes: [
            `${lines.length} bar line${lines.length === 1 ? "" : "s"} from the drawings`,
            open.length ? `${open.length} kind${open.length === 1 ? "" : "s"} of bars still open` : "",
            awaiting ? "uses rules awaiting confirmation" : "",
          ].filter(Boolean).join("; "),
        }];
      }),
    };
  });
};

// ---- pictures and links ------------------------------------------------------------------------

const OVERLAY_SCRIPT = path.resolve(__dirname, "../../../python/pdf_takeoff/review_overlay.py");

const draw = async (pdfPath: string, pageIndex: number, spec: object, out: string) => {
  await fs.promises.writeFile(`${out}.json`, JSON.stringify(spec));
  await new Promise<void>((resolve, reject) =>
    execFile("python3", [OVERLAY_SCRIPT, pdfPath, String(pageIndex), `${out}.json`, out], { timeout: 120000 }, (err, _o, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve())),
  );
};

/** The part of the sheet the bars are on, so the picture is as large as possible. */
const clipOf = (v: ReadView, page: PdfPageExtraction): Box => {
  const boxes: number[][] = [
    ...v.sets.map((x) => x.bbox), ...v.counted.map((x) => x.bbox), ...v.mesh.map((x) => x.bbox), ...v.beams.flatMap((b) => [b.bbox, ...(b.strip ? [b.strip] : [])]),
    ...v.marks.footing.map((m) => m.bbox), ...v.marks.column.map((m) => m.bbox), ...v.marks.slab.map((m) => m.bbox), ...(v.slab?.outline ?? []).map(([x, y]) => [x, y, x, y]),
  ];
  const view = page.views.find((x) => x.id === v.view_id)?.bbox ?? [0, 0, page.width_pt, page.height_pt];
  const pad = 40;
  const edge = (i: 0 | 1 | 2 | 3) => (i < 2 ? Math.max(view[i], Math.min(...boxes.map((b) => b[i])) - pad) : Math.min(view[i], Math.max(...boxes.map((b) => b[i])) + pad));
  return boxes.length ? [edge(0), edge(1), edge(2), edge(3)] : (view as Box);
};

const corners = ([x0, y0, x1, y1]: Box) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export type AskSteelLinks = (imagePath: string, context: string, label: string, check: AnswerCheck) => Promise<unknown>;

/**
 * The plans of one sheet: a clean picture for the review, and the AI's links when something is left
 * to link. Returns the page with the links in it; the page given is not changed.
 */
export const linkPage = async (
  page: PdfPageExtraction,
  set: SheetFacts[],
  where: { pdfPath: string; outDir: string; sheet: string },
  ask: AskSteelLinks | undefined,
  rulebook: Rulebook = STANDARD_RULEBOOK,
): Promise<{ page: PdfPageExtraction; images: SteelImage[]; applied: number; refused: string[]; asked: number; warnings: string[] }> => {
  const out = { page, images: [] as SteelImage[], applied: 0, refused: [] as string[], asked: 0, warnings: [] as string[] };
  if (!page.rebar?.views.length) return out;
  const views: ReadView[] = [];
  for (const v of page.rebar.views) {
    const clip = clipOf(v, page);
    const base = path.join(where.outDir, `steel_p${page.page_number}_${v.view_id}`);
    const task = linkTask(v, set, page.rebar.note_lines, rulebook.settings);
    let linked = v;
    const picture = draw(where.pdfPath, page.index, { clip, items: [], long_side: 2400, quality: 70 }, `${base}.jpg`)
      .then(async () => {
        const src = `data:image/jpeg;base64,${(await fs.promises.readFile(`${base}.jpg`)).toString("base64")}`;
        out.images.push({ sheet: where.sheet, page: page.page_number, view: v.view_id, title: v.title, clip, src });
      })
      .catch((e) => void out.warnings.push(`The picture of ${v.title || v.view_id} could not be made: ${e instanceof Error ? e.message : e}`));
    if (ask && task.needed) {
      try {
        const items = task.items.slice(0, 400).map((i) => ({ points: corners(i.at), kind: "shape", color: [0.85, 0.1, 0.1], label: i.id }));
        await draw(where.pdfPath, page.index, { clip, items, long_side: 2400, quality: 80, outline_only: true }, `${base}_numbers.jpg`);
        out.asked++;
        const answer = await ask(`${base}_numbers.jpg`, linkContext(v, task, clip), `${page.page_number} ${v.view_id}`, (a) => linkProblem(v, task, a));
        const r = applyLinks(v, task, readLinkAnswer(answer));
        linked = r.view;
        out.applied += r.applied;
        out.refused.push(...r.refused.map((x) => `${where.sheet}, ${v.title}: ${x}`));
      } catch (e) {
        out.warnings.push(`The AI could not link the steel of ${v.title || v.view_id}; what the software read is used: ${e instanceof Error ? e.message : e}`);
      }
    }
    await picture;
    views.push(linked);
  }
  out.page = { ...page, rebar: { ...page.rebar, views } };
  return out;
};
