"""Tests for the DWG review package: views, overlay tiles and QS checks (synthetic DXF only).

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
from test_rebar_annotations import add_bar_set, add_text, new_doc, slab_outline  # noqa: E402


def plan(msp, ox=0.0, width=20000, beams=True, bars_by_beam=False):
    """One floor: a 20 x 10 m slab (or narrower), a mesh, a bar set and a tagged beam."""
    slab_outline(msp, ox, 0, ox + width, 10000)
    add_text(msp, "T12@150 B", ox + 3000, 3000, layer="G-ANNO-TEXT")
    add_bar_set(msp, ox + 10000, 5000, "T16-150", 4000, 3000)
    if beams:
        add_text(msp, "B1 (250X700)", ox + 15000, 8000, layer="S-BEAM-IDEN")
        msp.add_line((ox + 12000, 8500), (ox + 19000, 8500), dxfattribs={"layer": "S-BEAM"})
    if bars_by_beam:
        msp.add_line((ox + 14000, 8300), (ox + 17000, 8300), dxfattribs={"layer": "A-DETL"})
        add_text(msp, "3T16T&B", ox + 15000, 8250, layer="G-ANNO-TEXT")


def run(doc, review_dir=None):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "t.dxf")
        doc.saveas(path)
        ex = DWGQuantityExtractor(path, enable_text_mining=True)
        assert ex.load_file()
        ex.extract_entities()
        ex.build_review(review_dir)
        return ex, ex.generate_report()


def codes(report):
    return [c["code"] for c in report["metadata"].get("qs_checks", [])]


class ViewsTest(unittest.TestCase):
    def test_model_space_plans_split_at_gap(self):
        doc = new_doc()
        msp = doc.modelspace()
        plan(msp, 0)
        plan(msp, 60000)
        with tempfile.TemporaryDirectory() as out:
            _, report = run(doc, out)
            table = json.load(open(os.path.join(out, "review.json")))
        self.assertEqual(len(table["views"]), 2)
        self.assertEqual([v["slab_m2"] for v in table["views"]], [200.0, 200.0])

    def test_viewports_give_views_and_titles(self):
        doc = new_doc()
        msp = doc.modelspace()
        plan(msp, 0)
        plan(msp, 60000)
        ps = doc.layouts.new("Sheet")
        for i, cx in enumerate((10000, 70000)):
            ps.add_viewport(center=(150, 300 - i * 150), size=(250, 125), view_center_point=(cx, 5000),
                            view_height=12500)
            t = ps.add_text(["SECOND FLOOR PLAN", "THIRD FLOOR PLAN"][i], dxfattribs={"height": 5})
            t.dxf.insert = (40, 245 - i * 150)
        with tempfile.TemporaryDirectory() as out:
            run(doc, out)
            table = json.load(open(os.path.join(out, "review.json")))
        self.assertEqual([v["title"] for v in table["views"]], ["SECOND FLOOR PLAN", "THIRD FLOOR PLAN"])
        self.assertTrue(all(v["source"].startswith("viewport") for v in table["views"]))


class OverlayTest(unittest.TestCase):
    def test_tiles_rendered_with_ids_from_table(self):
        doc = new_doc()
        plan(doc.modelspace(), 0)
        with tempfile.TemporaryDirectory() as out:
            _, report = run(doc, out)
            pkg = report["metadata"]["review_package"]
            table = json.load(open(pkg["table_path"]))
            ids = {i["id"] for i in table["items"]}
            self.assertEqual(ids, {"S1", "M1"})
            self.assertGreaterEqual(pkg["tiles"], 1)
            tiles = [t for v in table["views"] for t in v["tiles"]]
            for t in tiles:
                self.assertTrue(os.path.getsize(t["path"]) > 5000)
                self.assertTrue(os.path.exists(t["preview"]))
                self.assertTrue(set(t["ids"]) <= ids)
            self.assertEqual({i for t in tiles for i in t["ids"]}, ids)
        # quantities are untouched by the review
        self.assertAlmostEqual(table["totals"]["measured_kg"], report["summary"]["steel"]["text_weight_kg"], delta=0.5)


class ChecksTest(unittest.TestCase):
    def test_clean_plan_raises_nothing(self):
        doc = new_doc()
        plan(doc.modelspace(), 0, beams=True, bars_by_beam=True)
        _, report = run(doc)
        self.assertEqual(codes(report), [])

    def test_repeated_plan_with_smaller_slab(self):
        doc = new_doc()
        msp = doc.modelspace()
        plan(msp, 0, beams=False)
        plan(msp, 60000, width=18000, beams=False)   # same callouts, 180 m2 instead of 200 m2
        _, report = run(doc)
        checks = [c for c in report["metadata"]["qs_checks"] if c["code"] == "repeated_plan_area"]
        self.assertEqual(len(checks), 1)
        self.assertIn("180 m² vs 200 m²", checks[0]["message"])

    def test_mesh_outside_outline_and_open_edge(self):
        doc = new_doc()
        msp = doc.modelspace()
        plan(msp, 0, beams=False)
        # a second slab whose outline has a gap: no closed region, its mesh is not measured
        for a, b in [((40000, 0), (60000, 0)), ((60000, 0), (60000, 10000)), ((60000, 10000), (40000, 10000)),
                     ((40000, 10000), (40000, 6000))]:
            msp.add_line(a, b, dxfattribs={"layer": "A-FLOR"})
        add_text(msp, "T10@200 B", 45000, 3000, layer="G-ANNO-TEXT")
        _, report = run(doc)
        c = codes(report)
        self.assertIn("slab_outline_missing", c)
        self.assertIn("slab_outline_open", c)
        err = [x for x in report["metadata"]["qs_checks"] if x["severity"] == "error"]
        self.assertEqual(len(err), 1)

    def test_beam_tag_without_bars(self):
        doc = new_doc()
        plan(doc.modelspace(), 0, beams=True)
        _, report = run(doc)
        checks = [x for x in report["metadata"]["qs_checks"] if x["code"] == "undetailed_members"]
        self.assertEqual(len(checks), 1)
        self.assertIn("B1", checks[0]["message"])

    def test_steel_rate_band(self):
        doc = new_doc()
        msp = doc.modelspace()
        slab_outline(msp, 0, 0, 20000, 10000)
        add_text(msp, "T25@100 B", 3000, 3000, layer="G-ANNO-TEXT")
        add_text(msp, "T25@100 T", 3000, 2500, layer="G-ANNO-TEXT")
        _, report = run(doc)
        self.assertIn("steel_rate", codes(report))

    def test_review_never_runs_without_text_mining(self):
        doc = new_doc()
        plan(doc.modelspace(), 0)
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "t.dxf")
            doc.saveas(path)
            ex = DWGQuantityExtractor(path, enable_text_mining=False)
            ex.load_file()
            ex.extract_entities()
            ex.build_review(None)
            self.assertNotIn("qs_checks", ex.generate_report()["metadata"])


if __name__ == "__main__":
    unittest.main()
