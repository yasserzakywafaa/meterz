/** The drawings beside the quantities, without React: which element is on which drawing, and what was counted there. */

import type { PdfElementType, PdfTakeoffBlock } from "src/shared/types/pdfTakeoff";
import type { Drawing, DrawingBox, DrawingElement, DrawingRow, DrawingShape } from "src/shared/types/drawing";
import type { SteelBox, SteelLine, SteelTakeoff } from "src/shared/types/steel";
import { barsOf, headOf, stepOf } from "../PdfReviewStep/steel/steelSteps";

/** The tabs, from the ground up. */
export const DRAWING_ELEMENTS: DrawingElement[] = ["footing", "tie_beam", "column", "wall", "beam", "slab", "stair"];

export const drawingKey = (d: Pick<Drawing, "file" | "sheet" | "page" | "view">) => `${d.file}|${d.sheet}|${d.page}|${d.view}`;

const isElement = (e: string): e is DrawingElement => (DRAWING_ELEMENTS as string[]).includes(e);

/** The drawing a steel line was read on: its plan, else the picture of its whole sheet. */
const drawingOfLine = (drawings: Drawing[], l: Pick<SteelLine, "sheet" | "page" | "view">) =>
  drawings.find((d) => d.sheet === l.sheet && d.page === l.page && d.view === (l.view ?? "")) ?? drawings.find((d) => d.sheet === l.sheet && d.page === l.page && !d.view);

/** All drawings of a takeoff: those with a picture, and a place for lines whose plan has none, so that no line is out of reach. */
export const allDrawings = (drawings: Drawing[], steel?: Pick<SteelTakeoff, "lines"> | null): Drawing[] => {
  const all = [...drawings];
  for (const l of steel?.lines ?? [])
    if (isElement(l.element) && !drawingOfLine(all, l))
      all.push({ file: l.sheet, sheet: l.sheet, page: l.page ?? 1, view: l.view ?? "", title: l.floor, clip: [0, 0, 1, 1], images: [], shapes: [] });
  return all;
};

/** One member on the drawing: a beam, or a column or footing mark with all its places. */
export interface Member {
  key: string;
  title: string;
  lines: SteelLine[];
  places: SteelBox[];
}
/** Members with the same mark, or slab bars of one kind. */
export interface MarkGroup {
  key: string;
  /** the mark; empty for slab bars, which are named by their kind */
  mark: string;
  kind: "mark" | "mesh" | "additional";
  /** how many there are of it on the drawing */
  count: number;
  members: Member[];
}

/** The steel lines of one element on one drawing, by mark and then by member. */
export const markGroups = (lines: SteelLine[]): MarkGroup[] => {
  const groups = new Map<string, MarkGroup>();
  for (const l of lines) {
    const many = l.element === "column" || l.element === "footing" || l.element === "wall";
    const kind = l.element === "slab" ? (stepOf(l) === "mesh" ? "mesh" : "additional") : "mark";
    const key = kind === "mark" ? l.mark : kind;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, mark: kind === "mark" ? l.mark : "", kind, count: 0, members: [] }));
    const memberKey = `${l.at ? l.at.join() : l.id}|${l.mark}`;
    let m = g.members.find((x) => x.key === memberKey);
    if (!m) {
      m = { key: memberKey, title: "", lines: [], places: l.at ? [l.at, ...(l.also ?? [])] : [] };
      g.members.push(m);
    }
    m.lines.push(l);
    if (many) g.count = Math.max(g.count, l.times);
  }
  for (const g of groups.values()) {
    if (!g.count) g.count = g.members.length;
    for (const m of g.members) {
      const [first] = m.lines;
      m.title = first.rule === "MESH" ? [first.mark, [...new Set(m.lines.map(barsOf))].join(" / ")].filter(Boolean).join(" ") : m.lines.length === 1 ? first.evidence || first.mark : headOf(first) || first.mark;
    }
  }
  const weight = (g: MarkGroup) => g.members.reduce((a, m) => a + m.lines.reduce((b, l) => b + l.kg, 0), 0);
  return [...groups.values()].sort((a, b) => a.mark.localeCompare(b.mark, "en", { numeric: true }) || weight(b) - weight(a));
};

/** Concrete of a PDF plan, by mark and size. */
export interface ConcreteRow {
  key: string;
  mark: string;
  count: number;
  volumeM3: number;
  /** not counted, because this value is not on the drawings */
  needs?: "height" | "size";
}

const OF_TYPE: Partial<Record<PdfElementType, DrawingElement>> = { slab: "slab", beam: "beam", column: "column", wall: "wall", foundation: "footing", footing: "footing", raft: "footing", pile: "footing" };

const concreteRows = (drawing: Drawing, block: PdfTakeoffBlock | null | undefined, element: DrawingElement): ConcreteRow[] => {
  const file = block?.files.find((f) => f.fileName === drawing.file);
  const page = file?.draft.pages.find((p) => p.pageNumber === drawing.page);
  if (!file || !page) return [];
  const ticked = new Set(page.elements.filter((e) => e.include).map((e) => e.polygonId));
  const rows = new Map<string, ConcreteRow>();
  for (const e of file.elements) {
    if (e.pageIndex !== page.pageIndex || (drawing.view && e.viewId !== drawing.view)) continue;
    if ((e.polygonId.startsWith("code:tie_beam") ? "tie_beam" : OF_TYPE[e.elementType]) !== element) continue;
    const needs = e.needs && ticked.has(e.polygonId) ? e.needs : undefined;
    if (!needs && !(e.included && e.volumeM3 > 0)) continue;
    const mark = e.tag ?? (element === "slab" && e.dimensionMm ? `${Math.round(e.dimensionMm)} mm` : "");
    const key = `${mark}|${needs ?? ""}`;
    const row = rows.get(key) ?? { key, mark, count: 0, volumeM3: 0, ...(needs ? { needs } : {}) };
    row.count += e.count ?? 1;
    if (!needs) row.volumeM3 += e.volumeM3;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.mark.localeCompare(b.mark, "en", { numeric: true }));
};

export interface ElementOnDrawing {
  element: DrawingElement;
  shapes: DrawingShape[];
  lines: SteelLine[];
  concrete: ConcreteRow[];
  rows: DrawingRow[];
  /** something was counted here, not only seen */
  counted: boolean;
}

/** What one drawing shows and counts, per element. Elements that are not on it are left out. */
export const elementsOf = (drawing: Drawing, drawings: Drawing[], steel?: Pick<SteelTakeoff, "lines"> | null, block?: PdfTakeoffBlock | null): ElementOnDrawing[] => {
  const lines = (steel?.lines ?? []).filter((l) => drawingOfLine(drawings, l) === drawing);
  return DRAWING_ELEMENTS.flatMap((element) => {
    const on = {
      element,
      shapes: drawing.shapes.filter((s) => s.element === element),
      lines: lines.filter((l) => l.element === element),
      concrete: concreteRows(drawing, block, element),
      rows: (drawing.rows ?? []).filter((r) => r.element === element),
    };
    const counted = on.lines.length > 0 || on.concrete.length > 0 || on.rows.length > 0;
    return counted || on.shapes.length ? [{ ...on, counted }] : [];
  });
};

const inside = ([x0, y0, x1, y1]: DrawingBox, [x, y]: readonly [number, number]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
export const boxOf = (points: readonly (readonly [number, number])[]): DrawingBox => {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** The shape a place belongs to: by its printed mark, else the smallest one around it. Slabs are one shape, so bars in them keep their own place. */
export const shapeAt = (shapes: DrawingShape[], place: SteelBox): DrawingShape | undefined => {
  const exact = shapes.find((s) => s.at?.join() === place.join());
  if (exact) return exact;
  const middle = [(place[0] + place[2]) / 2, (place[1] + place[3]) / 2] as const;
  const area = (s: DrawingShape) => { const [a, b, c, d] = boxOf(s.points); return (c - a) * (d - b); };
  return shapes.filter((s) => s.element !== "slab" && s.element !== "stair" && !s.table && inside(boxOf(s.points), middle)).sort((a, b) => area(a) - area(b))[0];
};

/** The name of each drawing and what stands below it. `title` is as printed; without one it is the file, or a number. */
export const drawingNames = (drawings: Drawing[]): { title: string | null; number: { of: "sheet" | "drawing"; n: number } | null; sheet: string | null; page: number | null }[] => {
  const files = new Set(drawings.map((d) => d.file)).size;
  const sheets = new Set(drawings.map((d) => `${d.file}|${d.page}`)).size;
  const several = new Set(drawings.map((d) => d.file + d.page).filter((k, i, all) => all.indexOf(k) !== i));
  return drawings.map((d, i) => {
    const alone = !several.has(d.file + d.page);
    const title = d.title || (files > 1 && alone && d.sheet) || null;
    return {
      title,
      number: title ? null : alone ? { of: "sheet", n: d.page } : { of: "drawing", n: i + 1 },
      sheet: files > 1 && title !== d.sheet ? d.sheet || d.file : null,
      page: files === 1 && sheets > 1 && title ? d.page : null,
    };
  });
};

/** The drawing to open with: the first one that shows much. A model can start with a level that holds one wall. */
export const firstDrawing = (drawings: Drawing[]): number => {
  const most = Math.max(0, ...drawings.map((d) => d.shapes.length));
  return Math.max(0, drawings.findIndex((d) => d.shapes.length * 3 >= most));
};
