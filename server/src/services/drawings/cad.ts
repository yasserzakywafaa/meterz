/** Drawings of a DWG / DXF upload, and floor plans drawn from a model (see index.ts). For looking at only. */

import path from "path";
import { floorKey, type HybridLine } from "../dwgHybrid/calculator";
import { isPlanView, pickViews, type HybridPackage, type HybridPackageView, type HybridTakeoff } from "../dwgHybrid";
import type { ElementType } from "../dwgHybrid/schema";
import { asDataUrl, boxPoints, lightEnough, MAX_DRAWINGS, type Drawing, type DrawingElement, type DrawingRow, type DrawingShape, type Point } from ".";

const OF_TYPE: Partial<Record<string, DrawingElement>> = {
  footing: "footing", combined_footing: "footing", strip_footing: "footing", raft: "footing", blinding: "footing",
  tie_beam: "tie_beam", slab: "slab", slab_on_grade: "slab", drop_panel: "slab", beam: "beam", column: "column", wall: "wall", core_wall: "wall", stair: "stair",
};

/** Layers that hold no member, whatever else their name says. */
const NO_MEMBER = /\b(text|txt|dim\w*|anno\w*|hatch|axis|axes|grid|rebar|rft|steel|tag|symb\w*)\b/i;
/** What a layer holds, by its name; the first match counts ("TIE BEAM" before "BEAM"). */
const LAYER_NAMES: [RegExp, DrawingElement][] = [
  [/tie.?beam|ground.?beam|grade.?beam|\bT\.?B\b|\bGB\b|smell|semel/i, "tie_beam"],
  [/foot|\bftg|\bfdn|found|raft|\bpile|\bRC.?F\b/i, "footing"],
  [/col(umn)?s?\b|\bclmn/i, "column"],
  [/stair/i, "stair"],
  [/wall|\bSW\b|\bcore\b/i, "wall"],
  [/beam|girder|\bbm\b/i, "beam"],
  [/slab|\bdeck\b/i, "slab"],
];
export const layerElement = (layer: string): DrawingElement | null => {
  const name = layer.replace(/[_\-$|.]+/g, " ");
  return NO_MEMBER.test(name) ? null : LAYER_NAMES.find(([re]) => re.test(name))?.[1] ?? null;
};

const rowsOf = (lines: HybridLine[]): DrawingRow[] =>
  lines.flatMap((l) => {
    const element = OF_TYPE[l.type];
    return element ? [{ element, title: l.description, concrete_m3: l.concrete_m3, steel_kg: l.steel_kg, basis: l.basis }] : [];
  });

const shapesOnLayer = (view: HybridPackageView, layer: string, element: DrawingElement, along: boolean): DrawingShape[] => {
  const found = view.shapes?.[layer];
  if (!found) return [];
  const outlines = found.outlines.map((o): DrawingShape => ({ element, points: o.points as Point[], ...(o.holes.length ? { holes: o.holes as Point[][] } : {}) }));
  const lines = found.lines.map((l): DrawingShape => ({ element, points: l as Point[], line: true }));
  return along ? [...outlines, ...lines] : outlines.length ? outlines : lines;
};

/** Where the elements of the takeoff are in one view: the layers they were measured on, else layers named after them, else their tags. */
export const shapesOfCadView = (view: HybridPackageView, lines: HybridLine[], ref: string): DrawingShape[] => {
  const out: DrawingShape[] = [];
  const done = new Set<DrawingElement>();
  const used = new Set<string>();
  for (const l of lines) {
    const element = OF_TYPE[l.type];
    if (!element || l.plain || l.on?.ref !== ref || used.has(`${element}|${l.on.layer}`)) continue;
    used.add(`${element}|${l.on.layer}`);
    const shapes = shapesOnLayer(view, l.on.layer, element, element === "beam" || element === "tie_beam");
    if (shapes.length) done.add(element);
    out.push(...shapes);
  }
  const named = new Set<DrawingElement>();
  for (const layer of Object.keys(view.shapes ?? {})) {
    const element = layerElement(layer);
    if (!element || done.has(element)) continue;
    const shapes = shapesOnLayer(view, layer, element, false);
    if (shapes.length) named.add(element);
    out.push(...shapes);
  }
  const byTag = new Map(lines.filter((l) => l.tag && OF_TYPE[l.type] && !l.plain).map((l) => [l.tag.toUpperCase(), OF_TYPE[l.type]!]));
  for (const t of view.tag_places ?? []) {
    const mark = t.tag.split(/\s/)[0];
    const element = byTag.get(t.tag.toUpperCase()) ?? byTag.get(mark.toUpperCase());
    if (element && !done.has(element) && !named.has(element)) out.push({ element, points: boxPoints(t.at), mark, place: true });
  }
  return out;
};

/** The plans of the upload with the quantities of their floor; a file without a plan shows its views as they are. */
export const drawingsOfPackages = async (pkgs: HybridPackage[], takeoff: HybridTakeoff | null | undefined): Promise<Drawing[]> => {
  const { read } = pickViews(pkgs, MAX_DRAWINGS);
  const lines = takeoff?.lines ?? [];
  const out = await Promise.all(read.filter(({ pkg, view }) => view.pictures?.length && (isPlanView(view, pkg.views) || !pkg.views.some((v) => isPlanView(v, pkg.views)))).map(async ({ pkg, view }): Promise<Drawing> => {
    const ref = `${pkg.file}#${view.id}`;
    const read = takeoff?.views.find((v) => v.ref === ref);
    const floor = floorKey(read?.floor || "");
    const [w, h] = view.size_m;
    const k = 2000 / Math.max(w, h);
    return {
      file: pkg.file,
      sheet: pkg.file.replace(/\.(dwg|dxf)$/i, ""),
      page: 1,
      view: view.id,
      title: read?.title || (/^view \d+$/i.test(view.title) ? "" : view.title),
      clip: [0, 0, w * k, h * k],
      images: await Promise.all(view.pictures!.map(async (p) => ({ src: await asDataUrl(p.path), clip: p.clip }))),
      shapes: shapesOfCadView(view, lines, ref),
      rows: rowsOf(lines.filter((l) => (l.on ? l.on.ref === ref : !!floor && floorKey(l.floor) === floor))),
    };
  }));
  return lightEnough(out);
};

interface ModelElement { category: ElementType | "excluded"; floor: string; level: string; tag: string; x: number; y: number; z: number; bbox: number[]; rotation_deg?: number; exact_profile: boolean }

const ORDER: DrawingElement[] = ["slab", "footing", "tie_beam", "beam", "wall", "column", "stair"];

/** A plan of every floor of a model, from the place and size of its elements. It has no picture: the app draws the shapes. */
export const plansOfModel = (file: string, elements: ModelElement[], lines: HybridLine[]): Drawing[] => {
  const floors = new Map<string, ModelElement[]>();
  for (const e of elements) {
    if (!OF_TYPE[e.category] || !(e.bbox?.[0] > 0) || !(e.bbox[1] > 0)) continue;
    const floor = e.floor || e.level || "";
    floors.set(floor, [...(floors.get(floor) ?? []), e]);
  }
  const all = [...floors.values()].flat();
  if (!all.length) return [];
  // the same frame for every floor, so that a column stays where it is when the floor changes
  const x0 = Math.min(...all.map((e) => e.x - e.bbox[0] / 2)), x1 = Math.max(...all.map((e) => e.x + e.bbox[0] / 2));
  const y0 = Math.min(...all.map((e) => e.y - e.bbox[1] / 2)), y1 = Math.max(...all.map((e) => e.y + e.bbox[1] / 2));
  const k = 1900 / Math.max(x1 - x0, y1 - y0);
  const at = (x: number, y: number): Point => [Math.round(((x - x0) * k + 50) * 10) / 10, Math.round(((y1 - y) * k + 50) * 10) / 10];
  const height = (es: ModelElement[]) => es.reduce((s, e) => s + e.z, 0) / es.length;
  return [...floors].sort((a, b) => height(a[1]) - height(b[1])).map(([floor, es]): Drawing => ({
    file,
    sheet: path.basename(file).replace(/\.(rvt|ifc|ifczip)$/i, ""),
    page: 1,
    view: floor,
    title: floor,
    clip: [0, 0, (x1 - x0) * k + 100, (y1 - y0) * k + 100],
    images: [],
    shapes: es
      .filter((e) => e.category !== "blinding")
      .map((e): DrawingShape => {
        const [w, d] = [e.bbox[0] / 2, e.bbox[1] / 2];
        const points = [at(e.x - w, e.y + d), at(e.x + w, e.y + d), at(e.x + w, e.y - d), at(e.x - w, e.y - d)];
        // the outline of a slab in a Revit file is only the box around it
        return { element: OF_TYPE[e.category]!, points, ...(e.tag ? { mark: e.tag } : {}), ...(OF_TYPE[e.category] === "slab" && !e.exact_profile ? { place: true } : {}) };
      })
      .sort((a, b) => ORDER.indexOf(a.element) - ORDER.indexOf(b.element)),
    rows: rowsOf(lines.filter((l) => l.floor === floor)),
  }));
};
