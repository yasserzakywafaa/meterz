"""Tests for reading reinforcement from drawing callouts (synthetic DXF, no client drawings).

Run: cd server/python/dwg_parser && python3 -m unittest discover -s tests -v
"""

import math
import os
import sys
import tempfile
import unittest

import ezdxf

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

from rebar_annotations import parse_bar_spec, takeoff_from_annotations  # noqa: E402
from dwg_parser import DWGQuantityExtractor  # noqa: E402


def kg(dia, metres):
    return dia * dia / 162.2 * metres


def add_text(msp, text, x, y, layer="S-ANNO-NOTE"):
    m = msp.add_mtext(text, dxfattribs={"layer": layer, "char_height": 250})
    m.dxf.insert = (x, y)
    return m


def add_bar_set(msp, x, y, spec, length, spread):
    """A Revit-style bar-set tag: representative bar, spread line with end ticks and three texts."""
    msp.add_line((x - length / 2, y), (x + length / 2, y), dxfattribs={"layer": "A-DETL"})
    # spread runs perpendicular to the bar, ticks (500 long) at both ends
    y0, y1 = y - spread / 2, y + spread / 2
    for yy in (y0, y1):
        msp.add_line((x + 600 - 250, yy), (x + 600 + 250, yy), dxfattribs={"layer": "S-ANNO-NOTE"})
    add_text(msp, str(spread), x + 900, y)
    add_text(msp, spec, x - 400, y + 300)
    add_text(msp, f"L ={length}", x - 400, y - 100)


def slab_outline(msp, x0, y0, x1, y1, layer="A-FLOR"):
    pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    for a, b in zip(pts, pts[1:]):
        msp.add_line(a, b, dxfattribs={"layer": layer})


def new_doc():
    doc = ezdxf.new("R2018")
    doc.header["$INSUNITS"] = 4  # mm
    return doc


class ParseSpecTest(unittest.TestCase):
    def test_forms(self):
        cases = {
            "T12-150": (12, 150, None, None),
            "T12@150 B": (12, 150, None, "B"),
            "T10-150TOP": (10, 150, None, "T"),
            "T16-150BOT": (16, 150, None, "B"),
            "3T16T&B": (16, None, 3, "TB"),
            "20-T16": (16, None, 20, None),
            "5Ø12/m": (12, 200, None, None),
            "Ø10@200": (10, 200, None, None),
            "Y16 c/c 150": (16, 150, None, None),
        }
        for text, (dia, spacing, count, face) in cases.items():
            sp = parse_bar_spec(text)
            self.assertIsNotNone(sp, text)
            self.assertEqual((sp.dia, sp.spacing, sp.count, sp.face), (dia, spacing, count, face), text)

    def test_not_rebar(self):
        for text in ["L =4000", "B1 (250X700)", "X01", "ST-01-2ND&3RD-02", "1:100", "4000", "T.O.S.S"]:
            self.assertIsNone(parse_bar_spec(text), text)


class AnnotationTakeoffTest(unittest.TestCase):
    def test_bar_sets_use_spread_and_length(self):
        doc = new_doc()
        msp = doc.modelspace()
        add_bar_set(msp, 0, 0, "T16-150", 4000, 3500)       # 24 bars x 4.0 m
        add_bar_set(msp, 12000, 0, "T12-150", 6000, 7000)   # 47 bars x 6.0 m
        res = takeoff_from_annotations(msp, 1.0)
        sets = sorted((i for i in res.measured if i["kind"] == "bar_set"), key=lambda i: i["dia"])
        self.assertEqual([(i["dia"], i["count"], i["length_m"]) for i in sets], [(12, 47, 6.0), (16, 24, 4.0)])
        self.assertAlmostEqual(res.measured_kg, kg(16, 24 * 4.0) + kg(12, 47 * 6.0), places=3)
        self.assertEqual(res.estimated, [])

    def test_counted_bars_use_drawn_bar_and_top_and_bottom(self):
        doc = new_doc()
        msp = doc.modelspace()
        msp.add_line((0, 0), (3000, 0), dxfattribs={"layer": "A-DETL"})
        add_text(msp, "3T16T&B", 1000, 200, layer="G-ANNO-TEXT")
        res = takeoff_from_annotations(msp, 1.0)
        self.assertEqual(len(res.measured), 1)
        item = res.measured[0]
        self.assertEqual((item["count"], item["dia"]), (6, 16))
        self.assertAlmostEqual(item["weight_kg"], kg(16, 6 * 3.0), places=3)

    def test_counted_bar_without_drawn_bar_is_only_estimated(self):
        doc = new_doc()
        msp = doc.modelspace()
        add_text(msp, "4T20", 0, 0)
        res = takeoff_from_annotations(msp, 1.0)
        self.assertEqual(res.measured, [])
        self.assertEqual(len(res.estimated), 1)

    def test_mesh_over_slab_area_minus_voids_keeps_drop_panels(self):
        doc = new_doc()
        msp = doc.modelspace()
        slab_outline(msp, 0, 0, 20000, 10000)                 # 200 m2
        slab_outline(msp, 2000, 2000, 4000, 4000)             # 4 m2 void (no text)
        slab_outline(msp, 10000, 2000, 13000, 5000)           # 9 m2 drop panel, thickness tag
        add_text(msp, "400", 11000, 3000, layer="A-FLOR-IDEN")
        add_text(msp, "T12@150 B", 6000, 8000, layer="G-ANNO-TEXT")
        add_text(msp, "T10@150 T", 6000, 7600, layer="G-ANNO-TEXT")
        res = takeoff_from_annotations(msp, 1.0)
        mesh = {i["face"]: i for i in res.measured if i["kind"] == "mesh"}
        self.assertEqual(set(mesh), {"T", "B"})
        self.assertAlmostEqual(mesh["B"]["area_m2"], 196.0, places=1)
        self.assertEqual(mesh["B"]["directions"], 2)
        self.assertAlmostEqual(mesh["B"]["weight_kg"], 196.0 * 2 * kg(12, 1000 / 150), places=1)
        self.assertAlmostEqual(mesh["T"]["weight_kg"], 196.0 * 2 * kg(10, 1000 / 150), places=1)

    def test_zone_with_two_bottom_bars_is_one_way_each(self):
        doc = new_doc()
        msp = doc.modelspace()
        slab_outline(msp, 0, 0, 20000, 10000)
        slab_outline(msp, 14000, 6000, 20000, 10000)          # 24 m2 stair zone with its own labels
        add_text(msp, "T16-150BOT", 15000, 9000, layer="G-ANNO-TEXT")
        add_text(msp, "T12-150BOT", 15000, 7000, layer="G-ANNO-TEXT")
        add_text(msp, "T12@150 B", 3000, 3000, layer="G-ANNO-TEXT")
        res = takeoff_from_annotations(msp, 1.0)
        zone = sorted((i for i in res.measured if i.get("area_m2") == 24.0), key=lambda i: i["dia"])
        self.assertEqual([(i["dia"], i["directions"]) for i in zone], [(12, 1), (16, 1)])
        main = [i for i in res.measured if i.get("area_m2") == 176.0]
        self.assertEqual(len(main), 1)
        self.assertEqual(main[0]["directions"], 2)


class SpreadMatchingTest(unittest.TestCase):
    """Regressions found by the AI review of a real Revit sheet."""

    def test_diagonal_tick_pair_is_not_a_spread(self):
        doc = new_doc()
        msp = doc.modelspace()
        add_bar_set(msp, 0, 0, "T12-150", 6000, 7000)              # its own 7000 spread
        # two unrelated horizontal ticks 15 m apart diagonally, with a "15000" between them
        for x, y in ((-2000, 6000), (10000, -3000)):
            msp.add_line((x - 250, y), (x + 250, y), dxfattribs={"layer": "S-ANNO-NOTE"})
        add_text(msp, "15000", 4000, 1500)
        res = takeoff_from_annotations(msp, 1.0)
        self.assertEqual([i["spread_mm"] for i in res.measured], [7000])

    def test_thickness_tag_is_not_a_spread(self):
        doc = new_doc()
        msp = doc.modelspace()
        add_bar_set(msp, 0, 0, "T16-150", 3000, 3000)
        # a 400 mm column/thickness tag between two parallel ticks right next to the callout
        for y in (-200, 200):
            msp.add_line((-450, y), (-50, y), dxfattribs={"layer": "S-ANNO-NOTE"})
        add_text(msp, "400", -250, 0, layer="A-FLOR-IDEN")
        res = takeoff_from_annotations(msp, 1.0)
        self.assertEqual([i["spread_mm"] for i in res.measured], [3000])

    def test_long_spread_goes_to_the_callout_at_its_bar_marker(self):
        doc = new_doc()
        msp = doc.modelspace()
        # a 15 m spread line (vertical) whose bar marker is near callout B, while callout A is
        # closer to the line itself
        x = 0
        for y in (0, 15000):
            msp.add_line((x - 250, y), (x + 250, y), dxfattribs={"layer": "S-ANNO-NOTE"})
        add_text(msp, "15000", x + 300, 7500)
        msp.add_circle((x, 12000), 100, dxfattribs={"layer": "S-ANNO-NOTE"})
        # a 7 m spread for the other callout
        for y in (3000, 10000):
            msp.add_line((4000 - 250, y), (4000 + 250, y), dxfattribs={"layer": "S-ANNO-NOTE"})
        add_text(msp, "7000", 4300, 6500)
        msp.add_circle((4000, 6500), 100, dxfattribs={"layer": "S-ANNO-NOTE"})
        add_text(msp, "T12-150", 300, 6500)      # A: right beside the long line, nearer the 7 m marker
        add_text(msp, "L =6000", 300, 6100)
        add_text(msp, "T12-150", 1500, 12300)    # B: at the long spread's marker
        add_text(msp, "L =5000", 1500, 11900)
        res = takeoff_from_annotations(msp, 1.0)
        by_len = {i["length_m"]: i["spread_mm"] for i in res.measured}
        self.assertEqual(by_len, {5.0: 15000, 6.0: 7000})


class ExtractorIntegrationTest(unittest.TestCase):
    def _run(self, doc, text_mining=True):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "t.dxf")
            doc.saveas(path)
            ex = DWGQuantityExtractor(path, enable_text_mining=text_mining)
            self.assertTrue(ex.load_file())
            ex.extract_entities()
            return ex, ex.generate_report()

    def _plan(self):
        doc = new_doc()
        msp = doc.modelspace()
        slab_outline(msp, 0, 0, 20000, 10000)
        add_text(msp, "T12@150 B", 3000, 3000, layer="G-ANNO-TEXT")
        add_bar_set(msp, 10000, 5000, "T16-150", 4000, 3000)   # 21 bars x 4 m
        # concrete beam outline and architectural detail lines: never rebar
        for y in (8000, 8300):
            msp.add_line((0, y), (6000, y), dxfattribs={"layer": "S-BEAM"})
        msp.add_line((0, 9000), (3000, 9000), dxfattribs={"layer": "A-DETL"})
        return doc

    def test_callouts_measured_into_totals_with_slab_uplift(self):
        ex, report = self._run(self._plan())
        steel = report["summary"]["steel"]
        net = 200.0 * 2 * kg(12, 1000 / 150) + kg(16, 21 * 4.0)
        self.assertAlmostEqual(steel["text_weight_kg"], net, delta=0.5)
        self.assertEqual(steel["geometry_weight_kg"], 0)  # beam outline and A-DETL not counted
        uplift = ex.config.uplift_factors_by_element["slab"]
        self.assertAlmostEqual(steel["weight_kg"], net * (1 + uplift), delta=1.0)
        self.assertEqual(report["metadata"]["annotation_steel"]["callouts"], 2)

    def test_without_text_mining_lines_are_not_counted_as_bars(self):
        _, report = self._run(self._plan(), text_mining=False)
        self.assertEqual(report["summary"]["steel"]["weight_kg"], 0)

    def test_drawn_steel_layer_keeps_callouts_in_review(self):
        doc = self._plan()
        doc.modelspace().add_line((0, 0), (5000, 0), dxfattribs={"layer": "S-REBAR-T16"})
        _, report = self._run(doc)
        steel = report["summary"]["steel"]
        self.assertEqual(steel["text_weight_kg"], 0)
        self.assertGreater(steel["geometry_weight_kg"], 0)
        self.assertGreater(report["metadata"]["text_steel_pending_review"]["weight_kg"], 0)


class LayerClassificationTest(unittest.TestCase):
    def test_ncs_layers(self):
        ex = DWGQuantityExtractor("x.dxf")
        expect = {
            "A-DETL": "annotation",
            "A-DETL-GENF": "annotation",
            "A-WALL": "annotation",
            "A-FLOR": "annotation",
            "G-ANNO-TEXT": "annotation",
            "S-BEAM-IDEN": "annotation",
            "S-GRID": "annotation",
            "S-BEAM": "concrete",
            "S-COLS": "concrete",
            "S-REBAR-T16": "steel",
            "REBAR": "steel",
            "CONC-SLAB": "concrete",
        }
        for layer, mat in expect.items():
            self.assertEqual(ex.detect_material_from_layer(layer), mat, layer)


if __name__ == "__main__":
    unittest.main()
