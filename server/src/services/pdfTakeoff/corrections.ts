/**
 * Everything people correct in the review of a PDF takeoff, as a list that is only ever added to:
 * what it was about, from what to what, who and when. The list is the source of truth. The drafts
 * stay as the software read them, and every calculation applies the list again, so taking something
 * back is one more entry and the history stays whole.
 *
 * A correction counts for the takeoff it was made in. Nothing here, and nothing that reads this list,
 * may change a steel rule, a default or another takeoff.
 */

import type { PdfDraftPage, PdfReviewElement, PdfTakeoffDraft } from "../../models/types/pdfTakeoff";
import { cleanEdit, FIELDS, isCounted, type SectionCheck, type SteelEdit, type SteelEdits, type SteelLine } from "../steelTakeoff";
import type { SteelForSet } from "./steelForSet";

const KINDS = ["steel", "left_out", "undone", "sections", "sections_undone", "height", "size", "scale", "placed"] as const;
/**
 * steel: values of a steel line. left_out: taken out of the total. undone: a steel line as it was read.
 * sections: compared with the plans, nothing missing. sections_undone: that is open again.
 * height, size, placed: of an element of the concrete takeoff. scale: of a view.
 */
export type CorrectionKind = (typeof KINDS)[number];

interface Target {
  kind: CorrectionKind;
  /** the steel line */
  line?: string;
  /** the element or view of the concrete takeoff */
  place?: { fileName: string; pageIndex: number; polygonId?: string; viewId?: string };
}

/** What the browser asks for. */
export interface CorrectionInput extends Target {
  set?: Record<string, number | boolean>;
}

type Value = number | boolean | null;

/** What is kept. */
export interface Correction extends Target {
  /** ISO time and name, set by the server; "" for a visitor without a login */
  at: string;
  by: string;
  changes: { field: string; from: Value; to: Value }[];
  /** where it is and what it is, readable without the drawings */
  about: { sheet: string; page: number | null; floor: string; element: string; mark: string; role: string; rule: string; note: string };
  /** why the line was open before */
  reason?: string;
  /** steel lines: the weight in the total before and after */
  kg?: { from: number; to: number };
}

/** The corrections of a request cannot be used; the message says why. */
export class CorrectionError extends Error {}

const MAX = 5000;
const STEEL_KINDS: readonly CorrectionKind[] = ["steel", "left_out", "undone", "sections", "sections_undone"];
const PLACE_FIELDS: Partial<Record<CorrectionKind, Record<string, [number, number]>>> = {
  height: { heightMm: [100, 100_000] },
  size: { widthMm: [20, 200_000], lengthMm: [20, 200_000] },
  scale: { ratio: [1, 10_000] },
};

const text = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const fail = (message: string): never => {
  throw new CorrectionError(message);
};
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const readTarget = (raw: unknown): Target => {
  if (!isObject(raw)) return fail("A correction is not readable");
  const kind = KINDS.find((k) => k === raw.kind) ?? fail("There is no such correction");
  if (STEEL_KINDS.includes(kind)) return typeof raw.line === "string" && raw.line ? { kind, line: raw.line } : fail("The steel line of a correction is missing");
  const p = raw.place;
  if (!isObject(p) || typeof p.fileName !== "string" || typeof p.pageIndex !== "number") return fail("The place of a correction is missing");
  return {
    kind,
    place: { fileName: p.fileName, pageIndex: p.pageIndex, ...(typeof p.polygonId === "string" ? { polygonId: p.polygonId } : {}), ...(typeof p.viewId === "string" ? { viewId: p.viewId } : {}) },
  };
};

const isValue = (v: unknown): v is Value => v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

/** The list the browser sends back, checked. */
export const readCorrections = (raw: unknown): Correction[] => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX) return fail("The list of corrections is not readable");
  return raw.map((x) => {
    const target = readTarget(x);
    const at = new Date(text(x.at, 40));
    if (Number.isNaN(+at) || !Array.isArray(x.changes) || !isObject(x.about)) return fail("A correction is not complete");
    const a = x.about;
    const kg = isObject(x.kg) && typeof x.kg.from === "number" && typeof x.kg.to === "number" ? { from: x.kg.from, to: x.kg.to } : undefined;
    return {
      ...target,
      at: at.toISOString(),
      by: text(x.by, 120),
      changes: x.changes.slice(0, 12).map((c: unknown) => (isObject(c) && isValue(c.from) && isValue(c.to) ? { field: text(c.field, 40), from: c.from, to: c.to } : fail("A correction is not complete"))),
      about: { sheet: text(a.sheet), page: typeof a.page === "number" ? a.page : null, floor: text(a.floor), element: text(a.element, 40), mark: text(a.mark, 80), role: text(a.role, 40), rule: text(a.rule, 40), note: text(a.note) },
      ...(typeof x.reason === "string" ? { reason: x.reason } : {}),
      ...(kg ? { kg } : {}),
    };
  });
};

/** New corrections, checked. */
export const readCorrectionInputs = (raw: unknown): CorrectionInput[] => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX) return fail("The new corrections are not readable");
  return raw.map((x) => {
    const target = readTarget(x);
    const set = isObject(x.set) ? x.set : {};
    if (target.kind === "steel") return { ...target, set: cleanSteel(set) as Record<string, number> };
    if (target.kind === "placed") return typeof set.include === "boolean" ? { ...target, set: { include: set.include } } : fail("Keep it or take it out?");
    const fields = PLACE_FIELDS[target.kind];
    if (!fields) return target;
    return {
      ...target,
      set: Object.fromEntries(
        Object.entries(fields).map(([k, [lo, hi]]) => {
          const v = set[k];
          return typeof v === "number" && v >= lo && v <= hi ? [k, v] : fail(`${k} must be between ${lo} and ${hi}`);
        }),
      ),
    };
  });
};

const cleanSteel = (set: Record<string, unknown>): SteelEdit => {
  const edit = cleanEdit({ ...set, leave_out: undefined });
  // one value out of range must not be dropped while the others are used
  return edit && Object.keys(edit).length === Object.keys(set).length ? edit : fail("A value is missing or out of range");
};

// ---- applying ----------------------------------------------------------------------------------

const valueOf = (l: SteelLine, field: string): number | null => {
  const v = field === "dia_mm" || field === "times" ? l[field] : ((l.measure ?? l.known) as Record<string, number> | undefined)?.[field] ?? (l.known as Record<string, number> | undefined)?.[field];
  return v || null;
};

const aboutLine = (l: SteelLine): Correction["about"] => ({ sheet: l.sheet, page: l.page ?? null, floor: l.floor, element: l.element, mark: l.mark, role: l.role, rule: l.rule, note: l.evidence.slice(0, 300) });

const withPage = (drafts: PdfTakeoffDraft[], { fileName, pageIndex }: NonNullable<Target["place"]>, change: (p: PdfDraftPage) => PdfDraftPage): PdfTakeoffDraft[] =>
  drafts.map((d) => (d.fileName !== fileName ? d : { ...d, pages: d.pages.map((p) => (p.pageIndex === pageIndex ? change(p) : p)) }));

/** The drafts with one correction of the concrete takeoff in them. */
const applyPlace = (drafts: PdfTakeoffDraft[], c: Target & Pick<Correction, "changes">): PdfTakeoffDraft[] => {
  const to = Object.fromEntries(c.changes.map((x) => [x.field, x.to]));
  return withPage(drafts, c.place!, (page) =>
    c.kind === "scale"
      ? { ...page, views: page.views.map((v) => (v.id === c.place!.viewId ? { ...v, scale: { ...v.scale, ratio: to.ratio as number, source: "user" as const, confidence: "high" as const } } : v)) }
      : {
          ...page,
          elements: page.elements.map((e): PdfReviewElement =>
            e.polygonId !== c.place!.polygonId ? e : { ...e, ...to, source: "user", ...(c.kind === "placed" && to.include ? { confidence: "high" as const } : {}) },
          ),
        },
  );
};

const newPlace = (drafts: PdfTakeoffDraft[], x: CorrectionInput): Omit<Correction, "at" | "by"> => {
  const p = x.place!;
  const page = drafts.find((d) => d.fileName === p.fileName)?.pages.find((q) => q.pageIndex === p.pageIndex);
  const view = page?.views.find((v) => v.id === p.viewId);
  const element = page?.elements.find((e) => e.polygonId === p.polygonId);
  const old = (x.kind === "scale" ? view?.scale : element) as Record<string, unknown> | undefined;
  if (!page || !old) return fail("What was corrected is not on these drawings");
  return {
    kind: x.kind,
    place: p,
    changes: Object.entries(x.set!).map(([field, to]) => ({ field, from: isValue(old[field]) ? (old[field] as Value) : null, to })),
    about: { sheet: p.fileName.replace(/\.pdf$/i, ""), page: page.pageNumber, floor: "", element: element?.elementType ?? "", mark: element?.tag ?? "", role: "", rule: "", note: (view ?? page).title ?? "" },
  };
};

export interface Corrected {
  drafts: PdfTakeoffDraft[];
  corrections: Correction[];
  steel: SteelForSet | null;
}

/**
 * The drafts and the steel with every correction applied: first the saved ones in their order, then
 * the new ones, which get their old values, weights, name and time here.
 */
export const applyCorrections = (
  input: PdfTakeoffDraft[],
  given: { saved?: Correction[]; added?: CorrectionInput[]; by?: string; now?: Date },
  steelOf: (drafts: PdfTakeoffDraft[], review: { edits: SteelEdits; checks: Record<string, SectionCheck> }) => SteelForSet | null,
): Corrected => {
  const { saved = [], added = [], by = "", now = new Date() } = given;
  if (saved.length + added.length > MAX) return fail(`A takeoff can have at most ${MAX} corrections`);
  const edits = new Map<string, SteelEdit>();
  const checks = new Map<string, SectionCheck>();
  let drafts = input;

  const apply = (c: Correction) => {
    const id = c.line!;
    if (c.kind === "steel") edits.set(id, { ...edits.get(id), ...(Object.fromEntries(c.changes.map((x) => [x.field, x.to])) as SteelEdit), leave_out: undefined });
    else if (c.kind === "left_out") edits.set(id, { leave_out: true });
    else if (c.kind === "undone") edits.delete(id);
    else if (c.kind === "sections") checks.set(id, { reason: c.reason ?? "", at: c.at, by: c.by });
    else if (c.kind === "sections_undone") checks.delete(id);
    else drafts = applyPlace(drafts, c);
  };
  const steelNow = () => steelOf(drafts, { edits: Object.fromEntries(edits), checks: Object.fromEntries(checks) });

  saved.forEach(apply);
  if (!added.length) return { drafts, corrections: saved, steel: steelNow() };

  const before = added.some((x) => x.line) ? steelNow() : null;
  const lineBefore = new Map(before?.lines.map((l) => [l.id, l]));
  const stamp = { at: now.toISOString(), by };
  const fresh: Correction[] = [];
  const add = (c: Omit<Correction, "at" | "by">) => {
    const whole = { ...c, ...stamp };
    fresh.push(whole);
    apply(whole);
  };
  for (const x of added) {
    if (x.place) {
      add(newPlace(drafts, x));
      continue;
    }
    const id = x.line!;
    if (x.kind === "sections_undone") {
      const done = before?.compared.find((c) => c.id === id) ?? fail("These sections are not marked as compared");
      add({ kind: x.kind, line: id, changes: [], about: { sheet: done.sheet, page: null, floor: "", element: "other", mark: "", role: "", rule: "", note: done.evidence.slice(0, 300) }, reason: done.reason });
      continue;
    }
    const l = lineBefore.get(id) ?? fail("The corrected steel line is not on these drawings");
    // sections are closed by comparing them, and by nothing else; and comparing closes nothing else
    if ((x.kind === "sections") !== (l.check === "sections")) return fail("This cannot be done for this line");
    const own = { line: id, kind: x.kind, about: aboutLine(l), ...(isCounted(l) ? {} : { reason: l.reason }) };
    if (x.kind === "steel") {
      const fields = ["dia_mm", "times", ...FIELDS[l.kind]];
      const changes = Object.entries(x.set!).filter(([f, v]) => fields.includes(f) && v !== valueOf(l, f)).map(([field, to]) => ({ field, from: valueOf(l, field), to }));
      if (changes.length) add({ ...own, changes });
    } else if (x.kind === "undone") {
      const e = edits.get(id) ?? fail("This line was not corrected");
      const changed = Object.keys(e).filter((f) => f !== "leave_out" && e[f as keyof SteelEdit] !== undefined);
      add({ ...own, changes: changed.map((field) => ({ field, from: valueOf(l, field), to: null })) });
    } else add({ ...own, changes: [] });
  }

  const steel = steelNow();
  const lineAfter = new Map(steel?.lines.map((l) => [l.id, l]));
  for (const c of fresh) {
    if (!c.line || c.kind === "sections" || c.kind === "sections_undone") continue;
    const after = lineAfter.get(c.line);
    // in the total: an assumed line is not in it, before or after
    const inTotal = (l?: SteelLine) => (l && isCounted(l) ? l.kg : 0);
    c.kg = { from: inTotal(lineBefore.get(c.line)), to: inTotal(after) };
    // back to what was read, which is only known now
    if (c.kind === "undone" && after) for (const x of c.changes) x.to = valueOf(after, x.field);
  }
  return { drafts, corrections: [...saved, ...fresh], steel };
};
