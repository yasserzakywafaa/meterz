"""Tests for the hybrid takeoff package: views (incl. plans inside blocks), text rows, tag counts,
layer measures, callout steel and tiles (synthetic DXF only).

Run: cd server/python/dwg_parser && python3 -m unittest discover -s tests -v
"""

import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

from dwg_parser import DWGQuantityExtractor  # noqa: E402
from test_dwg_review import plan  # noqa: E402
from test_rebar_annotations import add_text, new_doc  # noqa: E402


def package(doc, render=False):
    from dwg_hybrid import build_hybrid_package

    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "t.dxf")
        doc.saveas(path)
        ex = DWGQuantityExtractor(path)
        assert ex.load_file()
        ex.extract_entities()
        out = os.path.join(tmp, "hyb")
        summary = build_hybrid_package(ex, out, render=render)
        pkg = json.load(open(os.path.join(out, "hybrid.json")))
        tiles_exist = all(os.path.exists(t) for v in pkg["views"] for t in v["tiles"])
        return summary, pkg, tiles_exist


def area(layer):
    return max(layer["closed_m2"], layer.get("lines_area_m2", 0))


def schedule(msp, ox, oy):
    rows = [("F1", "2650", "2200", "500"), ("F2", "2300", "2100", "500")]
    add_text(msp, "ISOLATED FOOTINGS", ox, oy + 600, layer="S-TABLE")
    for i, row in enumerate(rows):
        for j, cell in enumerate(row):
            add_text(msp, cell, ox + j * 1500, oy - i * 400, layer="S-TABLE")


class HybridPackageTest(unittest.TestCase):
    def test_views_layers_texts(self):
        doc = new_doc()
        msp = doc.modelspace()
        plan(msp, 0)
        schedule(msp, 60000, 5000)
        _, pkg, _ = package(doc)
        self.assertEqual(len(pkg["views"]), 2)
        slab_view = next(v for v in pkg["views"] if any(area(l) >= 199 for l in v["layers"]))
        table_view = next(v for v in pkg["views"] if v is not slab_view)
        # the slab outline (drawn as four lines) is measured, in m2
        self.assertTrue(any(abs(l["lines_area_m2"] - 200.0) < 0.5 for l in slab_view["layers"]))
        # the beam line is measured, in m
        beam = next(l for l in slab_view["layers"] if l["layer"] == "S-BEAM")
        self.assertAlmostEqual(beam["open_m"], 7.0, places=1)
        # schedule text comes back row by row, cells left to right
        self.assertIn("F1 | 2650 | 2200 | 500", table_view["texts"])
        self.assertIn("F2 | 2300 | 2100 | 500", table_view["texts"])
        # bars measured from callouts are reported per view
        self.assertGreater(slab_view["callout_kg"], 0)
        self.assertEqual(table_view["callout_kg"], 0)

    def test_plans_inside_blocks_are_found(self):
        doc = new_doc()
        blk = doc.blocks.new("FLOOR")
        plan(blk, 0)
        msp = doc.modelspace()
        msp.add_blockref("FLOOR", (0, 0))
        msp.add_blockref("FLOOR", (80000, 0))
        add_text(msp, "C3", 1000, 1000)
        add_text(msp, "C3", 5000, 1000)
        _, pkg, _ = package(doc)
        self.assertEqual(len(pkg["views"]), 2)
        for v in pkg["views"]:
            self.assertTrue(any(abs(area(l) - 200.0) < 0.5 for l in v["layers"]))
        self.assertIn("C3 x2", pkg["views"][0]["tags"] + pkg["views"][1]["tags"])

    def test_tiles_are_rendered(self):
        doc = new_doc()
        plan(doc.modelspace(), 0)
        summary, pkg, exist = package(doc, render=True)
        self.assertGreaterEqual(summary["tiles"], 1)
        self.assertTrue(exist)

    def test_the_picture_says_where_each_layer_and_tag_is(self):
        doc = new_doc()
        plan(doc.modelspace(), 0)
        add_text(doc.modelspace(), "C3", 1000, 1000)
        _, pkg, _ = package(doc, render=True)
        v = pkg["views"][0]
        self.assertTrue(v["pictures"])
        w, h = v["size_m"]
        for s in v["shapes"].values():
            for p in [p for o in s["outlines"] for p in o["points"]] + [p for l in s["lines"] for p in l]:
                self.assertTrue(-5 <= p[0] <= 2000 * min(1, w / h) + 5 and -5 <= p[1] <= 2000 * min(1, h / w) + 5)
        self.assertTrue(any(s["outlines"] for s in v["shapes"].values()))
        self.assertIn("C3", [t["tag"] for t in v["tag_places"]])

    def test_parser_flag_writes_package(self):
        doc = new_doc()
        plan(doc.modelspace(), 0)
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "t.dxf")
            doc.saveas(path)
            ex = DWGQuantityExtractor(path)
            assert ex.load_file()
            ex.extract_entities()
            before = ex.generate_report()["summary"]
            ex.build_hybrid(os.path.join(tmp, "h"), 2)
            report = ex.generate_report()
            self.assertTrue(os.path.exists(report["metadata"]["hybrid_package"]["path"]))
            # the regular takeoff is unchanged
            self.assertEqual(report["summary"], before)


if __name__ == "__main__":
    unittest.main()


def footings_with_tie_beam(msp, y0=0.0):
    """Two footings (RC 1.2 m inside PC 1.6 m, mm units) 6 m apart, joined by a 300 mm tie beam
    drawn over them: the footing edges stop at the beam edges (hidden lines), and the endpoints
    differ in the tenth decimal, as exported CAD often does."""
    def rect_with_gap(cx, cy, half, gap_y0, gap_y1):
        x0, x1, ya, yb = cx - half, cx + half, cy - half, cy + half
        e = 1e-9
        msp.add_line((x0, ya), (x1, ya + e), dxfattribs={"layer": "S-FNDN"})
        msp.add_line((x0, yb), (x1 + e, yb), dxfattribs={"layer": "S-FNDN"})
        for x in (x0, x1):  # vertical edges broken where the beam passes
            msp.add_line((x, ya), (x, gap_y0), dxfattribs={"layer": "S-FNDN"})
            msp.add_line((x, gap_y1), (x + e, yb), dxfattribs={"layer": "S-FNDN"})
    for cx in (0.0, 6000.0):
        rect_with_gap(cx, y0, 600, y0 - 150, y0 + 150)   # RC 1.2 x 1.2
        rect_with_gap(cx, y0, 800, y0 - 150, y0 + 150)   # PC 1.6 x 1.6
    for y in (y0 - 150, y0 + 150):                        # beam edges run through both footings
        msp.add_line((-1000, y), (7000, y), dxfattribs={"layer": "S-BEAM"})


class OutlineTest(unittest.TestCase):
    def test_gaps_under_beams_are_bridged(self):
        from dwg_hybrid import collect_geometry, layer_measures

        doc = new_doc()
        footings_with_tie_beam(doc.modelspace())
        closed, open_ = collect_geometry(doc.modelspace())
        rows = {r["layer"]: r for r in layer_measures((-5000, -5000, 12000, 5000), closed, open_, 0.001)}
        fn = rows["S-FNDN"]
        self.assertEqual(fn["lines_area_m2"], 0.0)          # nothing closes without bridging
        self.assertEqual(fn["outline_n"], 2)                 # two footings
        self.assertAlmostEqual(fn["outline_m2"], 2 * 1.6 * 1.6, places=2)
        self.assertAlmostEqual(fn["inner_m2"], 2 * 1.2 * 1.2, places=2)
        out = {o["layer"]: o for o in rows["S-BEAM"]["outside"]}["S-FNDN"]
        # 8 m beam (-1 to 7 m), footings at 0 and 6 m: per edge line 0.4 + 4.8 + 0.4 m outside the
        # RC (±0.6 m) and 0.2 + 4.4 + 0.2 m outside the plain concrete (±0.8 m)
        self.assertAlmostEqual(out["inner_m"], 2 * 5.6, places=1)
        self.assertAlmostEqual(out["outer_m"], 2 * 4.8, places=1)

    def test_grid_does_not_cut(self):
        from dwg_hybrid import collect_geometry, layer_measures

        doc = new_doc()
        msp = doc.modelspace()
        for i in range(4):  # a 3 x 3 grid: one connected patch of cells
            msp.add_line((i * 4000, 0), (i * 4000, 12000), dxfattribs={"layer": "S-GRID"})
            msp.add_line((0, i * 4000), (12000, i * 4000), dxfattribs={"layer": "S-GRID"})
        msp.add_line((-500, 2000), (12500, 2000), dxfattribs={"layer": "S-BEAM"})
        closed, open_ = collect_geometry(msp)
        rows = {r["layer"]: r for r in layer_measures((-1000, -1000, 13000, 13000), closed, open_, 0.001)}
        self.assertNotIn("outside", rows["S-BEAM"])
