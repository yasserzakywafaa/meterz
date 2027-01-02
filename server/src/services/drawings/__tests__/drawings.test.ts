import { describe, expect, it } from "vitest";
import type { PdfDraftPage, PdfPageExtraction } from "../../../models/types/pdfTakeoff";
import type { ReadView } from "../../steelTakeoff";
import type { HybridLine } from "../../dwgHybrid/calculator";
import type { HybridPackageView } from "../../dwgHybrid";
import { lightEnough, picturesFor, shapesForPicture, shapesOfView, type Drawing } from "..";
import { layerElement, plansOfModel, shapesOfCadView } from "../cad";

const view = (v: object) => ({ view_id: "v1", title: "PLAN", beams: [], sets: [], counted: [], mesh: [], marks: { footing: [], column: [], slab: [] }, ...v }) as unknown as ReadView;
const picture = { sheet: "S", page: 1, view: "v1", title: "", clip: [0, 0, 1000, 1000] as [number, number, number, number], images: [] };
const line = (l: Partial<HybridLine>) => ({ type: "footing", tag: "", floor: "", description: "", plain: false, concrete_m3: 1, area_m2: 0, depth_m: 0, steel_kg: 0, basis: "", evidence: "", warnings: [], ...l }) as HybridLine;

const boxOf = (p: number[][]) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];

describe("where the elements are on a PDF plan", () => {
  it("keeps tie beams apart from beams, and shows a mark without an outline as a place", () => {
    const shapes = shapesOfView(view({
      beams: [{ mark: "TB1", tie: true, bbox: [0, 0, 5, 5], strip: [0, 0, 100, 10] }, { mark: "B1", tie: false, bbox: [200, 0, 220, 8] }],
    }));
    expect(shapes.map((s) => [s.element, s.mark, !!s.place])).toEqual([["tie_beam", "TB1", false], ["beam", "B1", true]]);
  });

  it("gives every footing its outline, and leaves out an outline between two footings", () => {
    const shapes = shapesOfView(view({
      marks: { footing: [{ mark: "F1", bbox: [40, 40, 50, 48] }, { mark: "F2", bbox: [300, 300, 310, 308] }], column: [], slab: [] },
      pads: [{ bbox: [0, 0, 100, 100] }, { bbox: [120, 0, 180, 100] }],
    }));
    expect(shapes).toEqual([
      { element: "footing", mark: "F1", at: [40, 40, 50, 48], points: [[0, 0], [100, 0], [100, 100], [0, 100]] },
      { element: "footing", mark: "F2", at: [300, 300, 310, 308], points: [[300, 300], [310, 300], [310, 308], [300, 308]], place: true },
    ]);
  });

  it("does not take the sides of several footings for one footing", () => {
    const shapes = shapesOfView(view({
      pads: [{ bbox: [0, 0, 200, 160] }, { bbox: [0, 0, 30, 30] }, { bbox: [170, 130, 200, 160] }],
      marks: { footing: [{ mark: "F1", bbox: [2, 2, 12, 10] }, { mark: "F1", bbox: [172, 132, 182, 140] }, { mark: "F2", bbox: [60, 2, 70, 10] }], slab: [], column: [] },
    }));
    expect(shapes.map((s) => [s.mark, boxOf(s.points)[2], !!s.place])).toEqual([["F1", 30, false], ["F1", 200, false], ["F2", 70, true]]);
  });

  it("gives a column the mark beside it, once", () => {
    const shapes = shapesOfView(view({
      columns: [[0, 0, 10, 10], [100, 0, 110, 10]],
      marks: { footing: [], slab: [], column: [{ mark: "C1", bbox: [12, 0, 20, 6] }, { mark: "C2", bbox: [500, 0, 510, 6] }] },
    }));
    expect(shapes.map((s) => [s.mark, !!s.place])).toEqual([["C1", false], [undefined, false], ["C2", true]]);
  });

  it("prefers what the software read to what the AI labelled for the same element", () => {
    const polygon = (id: string, x: number) => ({ id, points: [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]], viewId: "v1", kind: "shape" });
    const page = {
      rebar: { views: [view({ columns: [[500, 500, 510, 510]] })], schedules: [] },
      polygons: [polygon("a", 0), polygon("b", 50), polygon("c", 90)],
      elements: [
        { polygonId: "a", viewId: "v1", elementType: "column", tag: "C1", include: true },
        { polygonId: "b", viewId: "v1", elementType: "wall", tag: "W1", include: true },
        { polygonId: "c", viewId: "v1", elementType: "wall", tag: "W2", include: false },
      ],
    } as unknown as PdfDraftPage;
    expect(shapesForPicture(page, picture).map((s) => s.element + (s.mark ?? ""))).toEqual(["column", "wallW1"]);
  });

  it("pictures a sheet without a plan as a whole, and a blank one not at all", () => {
    const sheet = { polygons: [{}], text_chars: 500, width_pt: 800, height_pt: 600 } as unknown as PdfPageExtraction;
    expect(picturesFor(sheet, undefined, [])).toEqual([{ view: "", title: "", clip: [0, 0, 800, 600] }]);
    expect(picturesFor(sheet, undefined, [picture])).toEqual([]);
    expect(picturesFor({ ...sheet, polygons: [], text_chars: 0 } as PdfPageExtraction, undefined, [])).toEqual([]);
  });

  it("stops before the pictures are too heavy for a phone", () => {
    const d = { ...picture, file: "a.pdf", shapes: [], images: [{ src: "x".repeat(11e6), clip: picture.clip }] } as Drawing;
    expect(lightEnough([d, d, d])).toHaveLength(2);
  });
});

describe("where the elements are in a DWG view", () => {
  it("reads what a layer holds from its name", () => {
    expect(["S-TIE-BEAM", "S-BEAM", "S_FTG", "COLUMNS", "RC WALL", "S-SLAB", "STAIR", "S-COLUMN-TEXT", "A-DOOR"].map(layerElement))
      .toEqual(["tie_beam", "beam", "footing", "column", "wall", "slab", "stair", null, null]);
  });

  const cad = {
    id: "V1", title: "", size_m: [10, 5], tiles: [], tags: [], texts: [], layers: [],
    shapes: {
      X1: { outlines: [{ points: [[0, 0], [9, 0], [9, 9]], holes: [] }], lines: [[[0, 0], [50, 0]]] },
      "S-COLUMN": { outlines: [{ points: [[1, 1], [2, 1], [2, 2]], holes: [] }], lines: [] },
    },
    tag_places: [{ tag: "F1 2000x2000", at: [5, 5, 9, 9] }, { tag: "N4", at: [5, 5, 9, 9] }],
  } as unknown as HybridPackageView;

  it("shows the layer an element was measured on, whatever it is called, then layers by name, then marks", () => {
    const shapes = shapesOfCadView(cad, [line({ type: "slab", on: { ref: "a#V1", layer: "X1" } }), line({ tag: "F1" })], "a#V1");
    expect(shapes.map((s) => [s.element, !!s.place])).toEqual([["slab", false], ["column", false], ["footing", true]]);
  });

  it("shows beams along their lines", () => {
    expect(shapesOfCadView(cad, [line({ type: "beam", on: { ref: "a#V1", layer: "X1" } })], "a#V1").filter((s) => s.line)).toHaveLength(1);
  });
});

describe("a plan drawn from a model", () => {
  const el = (e: object) => ({ category: "column", floor: "GF", level: "GF", tag: "C1", x: 0, y: 0, z: 0, bbox: [1, 1, 3], exact_profile: true, ...e }) as Parameters<typeof plansOfModel>[1][number];
  it("has one plan per floor from the ground up, all in the same frame", () => {
    const plans = plansOfModel("m.ifc", [el({ floor: "1F", z: 3 }), el({}), el({ x: 9, category: "footing", tag: "F1" }), el({ category: "blinding" })], [line({ floor: "GF", description: "Footings F1" })]);
    expect(plans.map((p) => [p.title, p.shapes.length, p.rows?.length])).toEqual([["GF", 2, 1], ["1F", 1, 0]]);
    expect(plans[0].clip).toEqual(plans[1].clip);
    expect(plans[0].shapes.find((s) => s.element === "column")!.points).toEqual(plans[1].shapes[0].points);
  });
  it("says that the outline of a slab is not known when the model only gives its box", () => {
    expect(plansOfModel("m.rvt", [el({ category: "slab", exact_profile: false })], [])[0].shapes[0].place).toBe(true);
  });
});
