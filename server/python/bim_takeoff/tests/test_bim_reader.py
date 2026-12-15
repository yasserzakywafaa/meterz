"""Tests for the BIM model reader (synthetic data only: client models stay out of the repository).

Run: cd server/python/bim_takeoff && python3 -m unittest discover -s tests -v
"""

import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import bim_reader as R  # noqa: E402


def el(category, tag, x=0.0, y=0.0, z=0.0, bbox=(1.0, 1.0, 0.5), **kw):
    e = {"id": f"{tag}-{x}-{y}", "category": category, "tag": tag, "type_name": tag, "x": x, "y": y, "z": z,
         "bbox": list(bbox), "length": max(bbox[0], bbox[1]), "width": min(bbox[0], bbox[1]), "depth": bbox[2],
         "height": 0.0, "floor": kw.pop("floor", "00-FOUNDATION"), "bars": kw.pop("bars", [])}
    e.update(kw)
    return e


class BarsTest(unittest.TestCase):
    def test_notation(self):
        b = R.parse_bars([("Bottom RFT. D", "10T12"), ("Top", "---"), ("Mesh", "T12-200")], "footing")
        self.assertEqual([(x["role"], x["dia_mm"], x["count"], x["spacing_mm"]) for x in b],
                         [("mesh_count", 12, 10, 0), ("mesh", 12, 0, 200)])
        b = R.parse_bars([("TOP I", "4T16"), ("BOTTOM H", "4T16"), ("STIRRUPS K", "T10-200"), ("F1", "T10-200"), ("E", "2X2T10")], "beam")
        self.assertEqual([(x["role"], x["count"] or x["spacing_mm"]) for x in b],
                         [("longitudinal", 4), ("longitudinal", 4), ("links", 200), ("longitudinal", 4)])

    def test_family_defaults_are_dropped(self):
        same = R.parse_bars([("A1", "5T25"), ("C1", "4T20")], "beam")
        model = {"warnings": [], "elements": [
            el("beam", "B250X600", bbox=(5, 0.25, 0.6), bars=list(same)),
            el("beam", "B120X600", bbox=(4, 0.12, 0.6), bars=list(same)),
            el("beam", "B250X1000", bbox=(6, 0.25, 1.0), bars=list(same)),
            el("tie_beam", "TB300X800", bbox=(6, 0.3, 0.8), bars=R.parse_bars([("TOP", "4T16")], "beam")),
        ]}
        R.drop_placeholder_bars(model)
        self.assertEqual([len(e["bars"]) for e in model["elements"]], [0, 0, 0, 1])
        self.assertTrue(any("family's defaults" in w for w in model["warnings"]))


class ChecksTest(unittest.TestCase):
    def test_floor_on_top_of_another_is_left_out(self):
        model = {"warnings": [], "elements": [
            el("slab", "S220", x=6, y=-9, z=103.63, bbox=(13.75, 19.12, 0.22), floor="FIRST"),
            el("slab", "S100", x=8.8, y=-7.4, z=103.85, bbox=(8.11, 16.18, 0.10), floor="FIRST"),
            el("slab", "S160", x=2.4, y=-9.4, z=103.63, bbox=(3.45, 5.66, 0.16), floor="FIRST"),
        ]}
        R.check_overlaps(model)
        self.assertEqual([e["category"] for e in model["elements"]], ["slab", "excluded", "slab"])

    def test_tie_beam_typed_on_an_upper_floor_is_a_beam(self):
        model = {"warnings": [], "levels": [{"name": "00-FOUNDATION LEVEL", "elevation_m": 98.5}, {"name": "01-GROUND FFL", "elevation_m": 100.45},
                                            {"name": "03-ROOF", "elevation_m": 107.35}],
                 "elements": [el("tie_beam", "TB1", z=98.8, bbox=(6, 0.3, 0.8)), el("tie_beam", "B4", z=106.35, bbox=(4, 0.25, 1.0))]}
        R.fix_tie_beams(model)
        self.assertEqual([(e["category"], e.get("floor")) for e in model["elements"]],
                         [("tie_beam", "00-FOUNDATION"), ("beam", "03-ROOF")])

    def test_tie_beam_between_footings(self):
        model = {"elements": [
            el("footing", "F1", x=0, y=0, bbox=(2, 2, 0.5)), el("footing", "F1", x=6, y=0, bbox=(2, 2, 0.5)),
            el("blinding", "F1", x=0, y=0, bbox=(2.4, 2.4, 0.1)), el("blinding", "F1", x=6, y=0, bbox=(2.4, 2.4, 0.1)),
            el("tie_beam", "TB1", x=3, y=0, bbox=(6, 0.3, 0.6)),
        ]}
        self.assertEqual(R.tie_beam_clips(model), {"TB1": {"total": 6.0, "inner": 4.0, "outer": 3.6}})


class IfcTest(unittest.TestCase):
    def test_reads_generated_model(self):
        try:
            import ifcopenshell  # noqa: F401
        except ImportError:
            self.skipTest("ifcopenshell not installed")
        from make_ifc import main as make

        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "villa.ifc")
            make(path)
            m = R.read_model(path)
        self.assertEqual(m["counts"], {"blinding": 4, "footing": 4, "column": 4, "tie_beam": 1, "beam": 1, "slab": 1, "wall": 1, "excluded": 1})
        by = {}
        for e in m["elements"]:
            by.setdefault((e["category"], e["tag"]), []).append(e)
        self.assertAlmostEqual(sum(e["volume"] for e in by[("footing", "F1")]), 8.0, places=3)
        slab = by[("slab", "S1")][0]
        self.assertAlmostEqual(slab["area"], 24.0, places=2)      # the L shape, not its 30 m2 box
        self.assertAlmostEqual(slab["volume"], 4.8, places=3)
        self.assertAlmostEqual(by[("wall", "RC Parapet")][0]["volume"], 1.2, places=3)
        self.assertEqual(m["tie_beam_clips"]["TB1"], {"total": 6.0, "inner": 4.0, "outer": 3.6})


class RevitNamingTest(unittest.TestCase):
    """Conventions of Revit offices that name types by size (SLAB 25, RAFT 90, RW1 35, 240 mm)."""

    def test_thickness_from_name(self):
        self.assertEqual(R.thickness_from_name("SLAB 25"), 0.25)
        self.assertEqual(R.thickness_from_name("RAFT-PC-10"), 0.10)
        self.assertEqual(R.thickness_from_name("240 mm"), 0.24)
        self.assertEqual(R.thickness_from_name("Generic floor"), 0.0)
        # a bare number above 100 is millimetres, not centimetres
        self.assertEqual(R.thickness_from_name("SLAB 200"), 0.20)
        self.assertEqual(R.thickness_from_name("FLOOR 150"), 0.15)
        self.assertEqual(R.thickness_from_name("Topping 7.5 cm"), 0.075)
        # a bare number is read the way nearer the model's thickness
        self.assertEqual(R.thickness_from_name("FLOOR 100", 0.1), 0.10)
        self.assertEqual(R.thickness_from_name("SLAB 25", 0.25), 0.25)
        self.assertEqual(R.thickness_from_name("RAFT-PC-10", 0.8), 0.10)

    def test_retaining_and_shear_walls_are_concrete(self):
        for name in ("RW1 35", "RW3-30", "SW1 30", "SW-1", "RAMP-25"):
            self.assertTrue(R.RC_WALL_RE.search(name), name)
        self.assertFalse(R.RC_WALL_RE.search("Block 20"))
        # shear / core walls go to "Core walls", like their rebar schedules
        for name in ("SW1 30", "SHEAR WALL 25", "CORE-30"):
            self.assertTrue(R.CORE_WALL_RE.search(name), name)
        for name in ("RW1 35", "RC WALL 20"):
            self.assertFalse(R.CORE_WALL_RE.search(name), name)

    def test_thickening_inside_raft_counts_only_its_extra_depth(self):
        base = el("raft", "RAFT 70", x=0, y=0, z=-5.2, bbox=(60.0, 50.0, 0.7))
        thick = el("raft", "RAFT 90", x=5, y=5, z=-5.2, bbox=(3.0, 3.0, 0.9))
        pit = el("raft", "RAFT 100", x=8, y=8, z=-6.5, bbox=(2.0, 4.0, 1.0))  # below the base raft: all of it
        m = {"elements": [base, thick, pit], "warnings": []}
        R.deduct_stacked_pieces(m)
        self.assertAlmostEqual(base["depth"], 0.7)
        self.assertAlmostEqual(thick["depth"], 0.2)
        self.assertAlmostEqual(pit["depth"], 1.0)

    def test_floor_without_outline_is_listed_not_measured(self):
        s = el("slab", "SLAB 35", bbox=(0.0, 0.0, 0.35), floor="FIRST SLAB")
        m = {"elements": [s], "warnings": []}
        R.drop_unmeasurable_floors(m)
        self.assertEqual(s["category"], "excluded")
        self.assertIn("1 floor(s) have no readable outline", m["warnings"][0])

    def test_overhanging_piece_keeps_depth_outside_the_raft(self):
        base = el("raft", "RAFT 70", x=0, y=0, z=-5.2, bbox=(10.0, 10.0, 0.7))
        # 4 x 4 m piece, 3.2 m of its 4 m width over the base raft (80%), same 0.7 m height
        edge = el("raft", "RAFT 70", x=3.8, y=0, z=-5.2, bbox=(4.0, 4.0, 0.7))
        m = {"elements": [base, edge], "warnings": []}
        R.deduct_stacked_pieces(m)
        self.assertAlmostEqual(edge["depth"], 0.7 * 0.2, places=3)  # only the 20% outside is new concrete

    def test_ifc_floor_with_quantities_is_kept(self):
        s = el("slab", "SLAB 25", bbox=(0.0, 0.0, 0.0))
        s["volume"] = 12.5
        m = {"elements": [s], "warnings": []}
        R.drop_unmeasurable_floors(m)
        self.assertEqual(s["category"], "slab")
        self.assertEqual(m["warnings"], [])


if __name__ == "__main__":
    unittest.main()
