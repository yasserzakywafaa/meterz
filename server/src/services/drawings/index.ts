/**
 * The uploaded drawings as the app shows them beside the quantities: one picture per plan (or per sheet when
 * it has no plan), and where each element is on it. Everything here is for looking at: no quantity is
 * calculated from a shape, and the pictures go to the browser once, with the first result.
 */

import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import type { PdfDraftPage, PdfDraftPolygon, PdfElementType, PdfPageExtraction } from "../../models/types/pdfTakeoff";
import type { Box, ReadSchedule, ReadView, SheetRebar } from "../steelTakeoff";

/** The elements a drawing can be looked through by. */
export type DrawingElement = "footing" | "tie_beam" | "column" | "wall" | "beam" | "slab" | "stair";
export type Point = [number, number];

export interface DrawingShape {
  element: DrawingElement;
  /** closed outline, in the units of the drawing's clip */
  points: Point[];
  /** a line, not an outline: a beam measured along its length */
  line?: boolean;
  holes?: Point[][];
  mark?: string;
  /** where its mark is printed: a steel line read there belongs to it */
  at?: Box;
  /** only the mark is known, not the outline: a place, not a size */
  place?: boolean;
  /** the schedule that describes the element, not the element itself */
  table?: boolean;
}

/** What was measured in this drawing when there are no steel lines with a place of their own (DWG, models). */
export interface DrawingRow {
  element: DrawingElement;
  title: string;
  concrete_m3: number;
  steel_kg: number;
  basis: string;
}

export interface Drawing {
  /** the uploaded file, and its short name on the page */
  file: string;
  sheet: string;
  page: number;
  view: string;
  title: string;
  /** the part of the sheet it shows; shapes are in the same units */
  clip: Box;
  /** the picture as data URLs, in one or more parts; empty for a plan drawn from a model */
  images: { src: string; clip: Box }[];
  shapes: DrawingShape[];
  rows?: DrawingRow[];
}

/** One picture of a part of a sheet, before the shapes are known. */
export type Picture = Omit<Drawing, "file" | "shapes" | "rows">;

export const pictureOf = async (jpeg: string, clip: Box) => ({ images: [{ src: await asDataUrl(jpeg), clip }], clip });

/** Pictures of one takeoff. */
export const MAX_DRAWINGS = 60;
const MAX_PICTURE_BYTES = 30e6;

/** The first drawings that are still light enough to send to a phone. */
export const lightEnough = (drawings: Drawing[]): Drawing[] => {
  let bytes = 0;
  return drawings.slice(0, MAX_DRAWINGS).filter((d) => (bytes += d.images.reduce((n, i) => n + i.src.length, 0)) <= MAX_PICTURE_BYTES);
};

const OVERLAY_SCRIPT = path.join(__dirname, "../../../python/pdf_takeoff/review_overlay.py");

/** A part of a PDF page as a JPEG, with outlines on it if asked. */
export const drawPage = async (pdfPath: string, pageIndex: number, spec: object, outPath: string): Promise<void> => {
  const specPath = `${outPath}.json`;
  await fs.promises.writeFile(specPath, JSON.stringify(spec));
  await new Promise<void>((resolve, reject) =>
    execFile("python3", [OVERLAY_SCRIPT, pdfPath, String(pageIndex), specPath, outPath], { timeout: 120_000 }, (e, _o, err) => (e ? reject(new Error(err || e.message)) : resolve())),
  );
};

export const asDataUrl = async (jpeg: string) => `data:image/jpeg;base64,${(await fs.promises.readFile(jpeg)).toString("base64")}`;

export const boxPoints = ([x0, y0, x1, y1]: number[]): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** What the AI or the reader calls an element, as a tab of the drawing. */
const OF_TYPE: Partial<Record<PdfElementType, DrawingElement>> = {
  slab: "slab", beam: "beam", column: "column", wall: "wall", footing: "footing", foundation: "footing", raft: "footing", pile: "footing",
};
const OF_SCHEDULE: Record<ReadSchedule["kind"], DrawingElement> = { beam: "beam", tie_beam: "tie_beam", slab: "slab", column: "column", footing: "footing", wall: "wall" };

/** The mark of every column: the nearest pairs first, each mark once, and none that is far away. */
const nearestMarks = <M extends { bbox: Box }>(columns: Box[], marks: M[]): (M | undefined)[] => {
  const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
  const pairs = columns.flatMap((c, i) => marks.map((m) => ({ i, m, d: gap(c, m.bbox) }))).filter((p) => p.d < 40).sort((a, b) => a.d - b.d);
  const out: (M | undefined)[] = columns.map(() => undefined);
  const used = new Set<M>();
  for (const { i, m } of pairs) {
    if (out[i] || used.has(m)) continue;
    out[i] = m;
    used.add(m);
  }
  return out;
};

/** Where the software found each element on a plan. */
export const shapesOfView = (v: ReadView): DrawingShape[] => {
  const out: DrawingShape[] = [];
  if (v.slab && v.slab.outline.length > 2) out.push({ element: "slab", points: v.slab.outline, ...(v.slab.openings.length ? { holes: v.slab.openings.map(boxPoints) } : {}) });
  for (const b of v.beams) {
    out.push({ element: b.tie ? "tie_beam" : "beam", points: boxPoints(b.strip ?? b.bbox), mark: b.mark, at: b.bbox, ...(b.strip ? {} : { place: true }) });
  }
  // tie beams without a mark
  if (!v.beams.some((b) => b.tie)) for (const s of v.strips ?? []) out.push({ element: "tie_beam", points: boxPoints(s.bbox) });
  const columns = v.columns ?? [];
  const markOf = nearestMarks(columns, v.marks.column);
  columns.forEach((c, i) => out.push({ element: "column", points: boxPoints(c), ...(markOf[i] ? { mark: markOf[i]!.mark, at: markOf[i]!.bbox } : {}) }));
  for (const m of v.marks.column) if (!markOf.includes(m)) out.push({ element: "column", points: boxPoints(m.bbox), mark: m.mark, at: m.bbox, place: true });
  // the outline of a footing stands for its mark when that is written inside it
  const area = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
  const pads = v.footprints?.length ? v.footprints : [...(v.pads ?? [])].sort((a, b) => area(a.bbox) - area(b.bbox));
  const inside = (b: Box, m: Box) => (m[0] + m[2]) / 2 > b[0] - 15 && (m[0] + m[2]) / 2 < b[2] + 15 && (m[1] + m[3]) / 2 > b[1] - 15 && (m[1] + m[3]) / 2 < b[3] + 15;
  const marked = new Set<unknown>();
  const taken: Box[] = [];
  for (const p of pads) {
    // a rectangle around another footing is the sides of several footings read as one
    if (v.marks.footing.length && taken.some((t) => (t[0] + t[2]) / 2 > p.bbox[0] && (t[0] + t[2]) / 2 < p.bbox[2] && (t[1] + t[3]) / 2 > p.bbox[1] && (t[1] + t[3]) / 2 < p.bbox[3])) continue;
    const mark = v.marks.footing.find((m) => !marked.has(m) && inside(p.bbox, m.bbox));
    // a rectangle without a mark on a plan that has marks is two neighbours read as one
    if (!mark && v.marks.footing.length) continue;
    marked.add(mark);
    taken.push(p.bbox);
    out.push({ element: "footing", points: boxPoints(p.bbox), ...(mark ? { mark: mark.mark, at: mark.bbox } : {}) });
  }
  for (const m of v.marks.footing) if (!marked.has(m)) out.push({ element: "footing", points: boxPoints(m.bbox), mark: m.mark, at: m.bbox, place: true });
  for (const m of v.marks.wall ?? []) out.push({ element: "wall", points: boxPoints(m.bbox), mark: m.mark, at: m.bbox, place: true });
  for (const s of v.stairs ?? []) out.push({ element: "stair", points: boxPoints(s) });
  return out;
};

const scheduleShapes = (rebar: SheetRebar | undefined): DrawingShape[] =>
  (rebar?.schedules ?? []).filter((s) => s.bbox?.length === 4).map((s) => ({ element: OF_SCHEDULE[s.kind], points: boxPoints(s.bbox), table: true }));

/** A long outline with fewer corners: shapes are looked at, not measured. */
const light = (points: number[][]): Point[] => {
  const step = Math.ceil(points.length / 400);
  return points.filter((_, i) => i % step === 0).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
};

/** What is counted from the AI's labels: the outlines it pointed at. */
const labelledShapes = (page: PdfDraftPage): (DrawingShape & { view: string | null })[] => {
  const byId = new Map<string, PdfDraftPolygon>(page.polygons.map((p) => [p.id, p]));
  return page.elements.flatMap((e) => {
    const polygon = byId.get(e.polygonId);
    const element = OF_TYPE[e.elementType];
    if (!polygon || !element || !e.include || polygon.points.length < 2) return [];
    return [{ element, points: light(polygon.points), ...(polygon.kind === "line" ? { line: true } : {}), view: e.viewId ?? polygon.viewId, ...(e.tag ? { mark: e.tag } : {}) }];
  });
};

const centre = (points: number[][]): Point => [points.reduce((a, p) => a + p[0], 0) / points.length, points.reduce((a, p) => a + p[1], 0) / points.length];
const within = (clip: Box, [x, y]: Point) => x >= clip[0] && x <= clip[2] && y >= clip[1] && y <= clip[3];

/** The shapes that belong to one picture. What the software found takes the place of what the AI labelled for the same element. */
export const shapesForPicture = (page: PdfDraftPage | undefined, picture: Picture): DrawingShape[] => {
  if (!page) return [];
  const view = page.rebar?.views.find((v) => v.view_id === picture.view);
  // a picture of the whole sheet shows every plan on it
  const code = (view ? [view] : picture.view ? [] : page.rebar?.views ?? []).flatMap(shapesOfView);
  const found = new Set(code.map((s) => s.element));
  const labelled = labelledShapes(page)
    .filter((s) => !found.has(s.element) && (!picture.view || s.view === picture.view))
    .map(({ view: _view, ...s }) => s);
  return [...code, ...labelled, ...scheduleShapes(page.rebar)].filter((s) => within(picture.clip, centre(s.points)));
};

/** What to picture on a sheet besides the plans with bars, which already have a picture. */
export const picturesFor = (page: PdfPageExtraction, draft: PdfDraftPage | undefined, have: Picture[]): { view: string; title: string; clip: Box }[] => {
  const plans = (draft?.views ?? []).filter((v) => v.measure && v.kind === "plan" && !have.some((p) => p.view === v.id) && draft!.elements.some((e) => e.include && e.viewId === v.id));
  if (plans.length) return plans.map((v) => ({ view: v.id, title: v.title ?? "", clip: v.bbox as Box }));
  return have.length || (!page.polygons.length && page.text_chars < 20 && !page.image_cover_ratio) ? [] : [{ view: "", title: draft?.title ?? "", clip: [0, 0, page.width_pt, page.height_pt] }];
};
