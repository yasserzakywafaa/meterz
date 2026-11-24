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
