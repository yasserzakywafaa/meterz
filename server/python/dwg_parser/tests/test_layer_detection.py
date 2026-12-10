"""Layer material detection for NCS structural codes, and callouts inside blocks.

Run: cd server/python/dwg_parser && python3 -m unittest discover -s tests
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from dwg_parser import DWGQuantityExtractor  # noqa: E402
from rebar_annotations import flatten_inserts, takeoff_from_annotations  # noqa: E402
from test_rebar_annotations import add_bar_set, new_doc  # noqa: E402


def detect(name, override=None):
    ex = DWGQuantityExtractor.__new__(DWGQuantityExtractor)
    ex.layer_material_override = override or {}
    return ex.detect_material_from_layer(name)


class NcsStructuralCodesTest(unittest.TestCase):
    def test_abbreviated_majors(self):
        self.assertEqual(detect("S-FNDN"), "concrete")
        self.assertEqual(detect("S-FTNG"), "concrete")
        self.assertEqual(detect("S-PILE"), "concrete")
        self.assertEqual(detect("S-STRS"), "concrete")
        self.assertEqual(detect("S-STIR"), "steel")
        self.assertEqual(detect("S-REIN"), "steel")

    def test_annotation_and_outline_minors_stay_out(self):
        self.assertEqual(detect("S-FNDN-IDEN"), "annotation")
        self.assertEqual(detect("S-STRS-ANNO"), "annotation")
        self.assertNotEqual(detect("S-STRS-MBND"), "concrete")

    def test_existing_rules_unchanged(self):
        self.assertEqual(detect("S-BEAM"), "concrete")
        self.assertEqual(detect("S-SLAB"), "concrete")
        self.assertEqual(detect("A-FLOR"), "annotation")
        self.assertEqual(detect("REBAR-T16"), "steel")

    def test_user_override_wins(self):
        self.assertEqual(detect("S-FNDN", {"S-FNDN": {"material": "ignore"}}), "annotation")


class CalloutsInBlocksTest(unittest.TestCase):
    def test_bar_set_inside_block_is_measured(self):
        doc = new_doc()
        blk = doc.blocks.new("PLAN-RFT")
        add_bar_set(blk, 0, 0, "T12@200", 4000, 3000)
        msp = doc.modelspace()
        msp.add_blockref("PLAN-RFT", (10000, 0))

        top_level_only = takeoff_from_annotations([e for e in msp if e.dxftype() != "INSERT"])
        self.assertEqual(top_level_only.measured_kg, 0)

        res = takeoff_from_annotations(msp)
        self.assertGreater(res.measured_kg, 0)

    def test_layer0_inherits_reference_layer_and_depth_is_capped(self):
        doc = new_doc()
        inner = doc.blocks.new("INNER")
        inner.add_line((0, 0), (1, 0), dxfattribs={"layer": "0"})
        outer = doc.blocks.new("OUTER")
        outer.add_blockref("INNER", (0, 0), dxfattribs={"layer": "S-RFT"})
        doc.modelspace().add_blockref("OUTER", (0, 0), dxfattribs={"layer": "S-PLAN"})
        flat = list(flatten_inserts(doc.modelspace()))
        self.assertEqual([e.dxf.layer for e in flat], ["S-RFT"])

        # a self-referencing chain stops at the depth cap instead of looping
        loop = doc.blocks.new("LOOP")
        loop.add_blockref("LOOP", (0, 0))
        loop.add_line((0, 0), (1, 0))
        doc.modelspace().add_blockref("LOOP", (0, 0))
        self.assertLessEqual(len(list(flatten_inserts(doc.modelspace()))), 10)


if __name__ == "__main__":
    unittest.main()
