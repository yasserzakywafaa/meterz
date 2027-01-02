"""
Reader tests on a drawing made here, with invented values. Run:
  cd server/python/pdf_takeoff && python3 -m unittest discover -s tests
"""

import os
import sys
import tempfile
import unittest

import pymupdf as fitz

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import rebar_reader as R  # noqa: E402
from foundations import find_strips  # noqa: E402
from page_text import _with_sign  # noqa: E402
from pdf_extractor import extract_tables, extract_text_lines, open_pdf  # noqa: E402

RATIO = 110  # the title says 1:100, the sheet is printed smaller
K = 72 / 25.4 / RATIO
X0, Y0 = 150.0, 150.0
BLACK = (0, 0, 0)


class Plan:
    """Draws in mm from the corner of the first column."""

    def __init__(self):
        self.doc = fitz.open()
        self.page = self.doc.new_page(width=900, height=700)

    def at(self, x, y):
        return fitz.Point(X0 + x * K, Y0 + y * K)

    def line(self, x0, y0, x1, y1, width=0.36, dashes=None):
        self.page.draw_line(self.at(x0, y0), self.at(x1, y1), color=BLACK, width=width, dashes=dashes)

    def rect(self, x0, y0, x1, y1, width=0.36, fill=None):
        self.page.draw_rect(fitz.Rect(self.at(x0, y0), self.at(x1, y1)), color=BLACK, width=width, fill=fill)

    def text(self, x, y, s, size=7, vertical=False):
        """Centred on x, y."""
        w = fitz.get_text_length(s, fontsize=size)
        p = self.at(x, y)
        if vertical:
            self.page.insert_text(fitz.Point(p.x + size * 0.35, p.y + w / 2), s, fontsize=size, rotate=90)
        else:
            self.page.insert_text(fitz.Point(p.x - w / 2, p.y + size * 0.35), s, fontsize=size)

    def dimension(self, a, b, c, vertical=False):
        """A dimension line from a to b at c, with end marks and its number in the middle."""
        n = str(round(b - a))
        if vertical:
            self.line(c, a, c, b, 0.24)
            for v in (a, b):
                self.line(c - 150, v, c + 150, v, 0.24)
            self.text(c - 200, (a + b) / 2, n, vertical=True)
        else:
            self.line(a, c, b, c, 0.24)
            for v in (a, b):
                self.line(v, c - 150, v, c + 150, 0.24)
            self.text((a + b) / 2, c - 200, n)

    def bar(self, x, y, note, length, width, vertical=False, cloud=False):
        """An additional bar at x, y: its line between "T12-200" and "L =2400", and the crossing arrow."""
        half, off = length / 2, 190
        if vertical:
            self.line(x, y - half, x, y + half, 0.84)
            self.text(x - off, y, note, 6, True)
            self.text(x + off, y, f"L ={length}", 6, True)
            self.line(x - width / 2, y + half * 0.6, x + width / 2, y + half * 0.6, 0.6)
            for v in () if cloud else (x - width / 2, x + width / 2):  # the cloud hides the end marks too
                self.line(v, y + half * 0.6 - 120, v, y + half * 0.6 + 120, 0.6)
            self.text(x + width * 0.2, y + half * 0.6 + 180, str(width), 6)
        else:
            self.line(x - half, y, x + half, y, 0.84)
            self.text(x, y - off, note, 6)
            self.text(x, y + off, f"L ={length}", 6)
            self.line(x + half * 0.6, y - width / 2, x + half * 0.6, y + width / 2, 0.6)
            for v in (y - width / 2, y + width / 2):
                self.line(x + half * 0.6 - 120, v, x + half * 0.6 + 120, v, 0.6)
            self.text(x + half * 0.6 + 180, y + width * 0.2, str(width), 6, True)
        if cloud:  # a revision cloud drawn over the number
            p = self.at(x + width * 0.2, y + half * 0.6 + 180) if vertical else self.at(x + half * 0.6 + 180, y + width * 0.2)
            self.page.draw_circle(p, 12, color=BLACK, fill=BLACK, width=4)


def floor_plan(rotation=0, ledge=False) -> str:
    """9.25 × 6.25 m over the beams, a beam at 3 m, an opening, a counted bar and four sets."""
    d = Plan()
    for x in (0, 3000, 9000):
        for y in (0, 6000):
            d.rect(x - 150, y - 150, x + 150, y + 150, 1.2, (0.75, 0.75, 0.75))
    for y in (0, 6000):  # beams between the columns
        for a, b in ((150, 2850), (3150, 8850)):
            d.line(a, y - 125, b, y - 125)
            d.line(a, y + 125, b, y + 125)
    for x in (0, 3000, 9000):
        d.line(x - 125, 150, x - 125, 5850)
        d.line(x + 125, 150, x + 125, 5850)
    for y in (4375, 4625):  # a secondary beam from beam to beam
        d.line(125, y, 2875, y)
    d.text(1500, 4050, "B6 (250X400)")
    d.text(1500, -420, "B1 (250X500)")
    d.text(6000, -420, "B2 (250X600)")
    d.text(1500, 6420, "B1 (250X500)")
    d.text(6000, 6420, "B3 (120/250X1000)")
    d.text(-420, 3000, "B4 (250X500)", vertical=True)
    d.text(3420, 1400, "B5 (250X600)", vertical=True)
    d.text(9420, 3000, "B4 (250X500)", vertical=True)
    d.rect(7600, 400, 8600, 1200)  # opening
    d.line(7600, 400, 8600, 1200, 0.24)
    d.line(7600, 1200, 8600, 400, 0.24)
    d.text(1000, 1000, "S1", 9)
    for x, y, n in ((1900, 1900, "150"), (5200, 800, "200")):
        d.text(x, y, n)
        d.page.draw_circle(d.at(x, y), 11, color=BLACK, width=0.6)
    d.text(6500, 1500, "T10-200 TOP")
    d.text(6500, 1850, "T12-200 BOT")
    d.text(5200, 1300, "TOC( 103.850 )")
    # a crossed pair, a bar close to it, and one with its width under a cloud
    d.bar(4700, 3200, "T12-200", 2400, 2000)
    d.bar(4700, 3200, "T16-150", 2000, 3000, vertical=True)
    d.bar(5500, 4900, "T12-400", 2200, 1400)
    d.bar(7600, 4000, "T18-200", 2600, 2200, vertical=True, cloud=True)
    d.line(6400, 2100, 6400, 5400, 0.84)  # a counted bar, drawn double
    d.line(6460, 2100, 6460, 5400, 0.84)
    d.text(6150, 2600, "3T12 T&B", 6, True)
    d.text(8300, 2200, "T10-200", 6)  # no length: must stay open
    if ledge:  # outside the last beam, with its own bars in both faces
        d.line(9125, 3900, 9900, 3900)
        d.line(9125, 5700, 9900, 5700)
        d.line(9900, 3900, 9900, 5700)
        d.text(9500, 4800, "T10-200 T&B", 6, True)
    for a, b in ((0, 3000), (3000, 9000)):
        d.dimension(a, b, -1400)
    d.dimension(0, 9000, -2000)
    d.dimension(0, 6000, -1400, vertical=True)
    d.text(4500, 8200, "FIRST FLOOR PLAN", 14)
    d.text(4500, 8800, "1 : 100", 9)
    if rotation:
        d.page.set_rotation(rotation)
    path = tempfile.mktemp(suffix=".pdf")
    d.doc.save(path)
    return path


def read(path: str, title: str = "FIRST FLOOR PLAN") -> dict:
    page = open_pdf(path)[0]
    view = {"id": "v1", "title": title, "bbox": list(page.rect)}
    r = R.read_page(page, page.get_drawings(), [view], [], [{"ratio": 100}])
    os.unlink(path)
    return r["views"][0]


class FloorPlan(unittest.TestCase):
    rotation = 0

    @classmethod
    def setUpClass(cls):
        cls.v = read(floor_plan(cls.rotation))

    def test_scale_comes_from_the_dimensions_not_the_title(self):
        self.assertAlmostEqual(self.v["scale"]["ratio"], RATIO, delta=0.6)
        self.assertEqual(self.v["scale"]["stated"], 100)
        self.assertTrue(self.v["scale"]["differs"])

    def test_additional_bars(self):
        got = sorted((s["text"], s["length_mm"], s["width_mm"]) for s in self.v["sets"] if s["length_mm"])
        self.assertEqual(got, [("T12-200", 2400, 2000), ("T12-400", 2200, 1400), ("T16-150", 2000, 3000),
                               ("T18-200", 2600, 2200)])

    def test_how_each_width_was_found(self):
        got = {s["text"]: s["width_from"] for s in self.v["sets"] if s["length_mm"]}
        self.assertEqual(got, {"T12-200": "text and arrow", "T12-400": "text and arrow", "T16-150": "text and arrow", "T18-200": "text"})

    def test_a_bar_without_a_length_is_reported_as_such(self):
        self.assertEqual([(s["text"], s["width_mm"]) for s in self.v["sets"] if not s["length_mm"]], [("T10-200", None)])

    def test_counted_bar_is_measured_on_its_line(self):
        c, = self.v["counted"]
        self.assertEqual((c["count"], c["dia"], c["faces"]), (3, 12, 2))
        self.assertAlmostEqual(c["length_mm"], 3300, delta=40)

    def test_beams(self):
        beams = sorted((b["mark"], b["b_mm"], b["h_mm"], b["stepped"]) for b in self.v["beams"])
        self.assertEqual(beams, [("B1", 250, 500, False)] * 2 + [("B2", 250, 600, False), ("B3", 250, 1000, True)]
                         + [("B4", 250, 500, False)] * 2 + [("B5", 250, 600, False), ("B6", 250, 400, False)])
        want = {"B1": (2700, 3000), "B2": (5700, 6000), "B3": (5700, 6000), "B4": (5700, 6000), "B5": (5700, 6000), "B6": (2750, 3000)}
        for b in self.v["beams"]:
            clear, centre = want[b["mark"]]
            self.assertAlmostEqual(b["length_clear_mm"], clear, delta=40, msg=b["text"])
            self.assertAlmostEqual(b["length_centre_mm"], centre, delta=40, msg=b["text"])
        self.assertEqual({b["mark"]: sum(b["continues"]) for b in self.v["beams"]}, {"B1": 1, "B2": 1, "B3": 1, "B4": 0, "B5": 0, "B6": 0})
        self.assertEqual([b["ends"] for b in self.v["beams"] if b["mark"] == "B6"], [["beam", "beam"]])

    def test_slab_areas(self):
        s = self.v["slab"]
        # beams and columns included: the columns stand 25 mm out of the beams
        self.assertAlmostEqual(s["gross_m2"], 9.25 * 6.25, delta=0.25)
        self.assertAlmostEqual(s["openings_m2"], 0.8, delta=0.02)
        panel, = s["panels"]
        self.assertEqual(panel["mark"], "S1")
        self.assertAlmostEqual(panel["area_m2"], 2.75 * 4.25, delta=0.1)
        self.assertAlmostEqual(s["mesh_m2"], s["gross_m2"] - s["openings_m2"] - panel["area_m2"], delta=0.02)

    def test_mesh_thickness_and_level(self):
        m, = self.v["mesh"]
        self.assertEqual((m["top"]["dia"], m["bottom"]["dia"], m["top"]["spacing"]), (10, 12, 200))
        self.assertEqual(sorted(t["mm"] for t in self.v["thickness"]), [150, 200])
        self.assertEqual(self.v["levels"], [103.85])

    def test_what_the_ai_may_point_at(self):
        """Every printed note or number that is not used already; nothing that is."""
        got = [t["text"] for t in self.v["texts"]]
        self.assertEqual(sorted(got), sorted(["3000", "6000", "9000", "6000"]))
        self.assertEqual({t["kind"] for t in self.v["texts"]}, {"length"})
        rooms = self.v["slab"]["rooms"]
        self.assertEqual([z["id"] for z in rooms], [f"Z{i + 1}" for i in range(len(rooms))])
        # between the beams, without the marked panel: the two other panels, less the opening
        self.assertAlmostEqual(sum(z["area_m2"] for z in rooms), 2.75 * 1.25 + 5.75 * 5.75 - 0.8, delta=0.15)

    def test_nothing_was_left_unread(self):
        self.assertEqual(self.v["unread"], [])


class RotatedFloorPlan(FloorPlan):
    rotation = 90


class LedgeWithItsOwnBars(unittest.TestCase):
    def test_the_general_mesh_is_not_counted_there_as_well(self):
        plain, v = read(floor_plan())["slab"], read(floor_plan(ledge=True))
        s, own = v["slab"], v["slab"]["own_bars"]
        self.assertEqual([o["text"] for o in own], ["T10-200 T&B"])
        self.assertAlmostEqual(own[0]["area_m2"], 0.775 * 1.8, delta=0.05)
        self.assertAlmostEqual(s["gross_m2"], plain["gross_m2"] + 0.775 * 1.8, delta=0.05)
        self.assertAlmostEqual(s["mesh_m2"], plain["mesh_m2"], delta=0.05)
        self.assertEqual([x["own_area_m2"] for x in v["sets"] if x.get("own_area_m2")], [own[0]["area_m2"]])
        self.assertEqual(plain["own_bars"], [])


class TwoLabelsOnOneBeam(unittest.TestCase):
    """The beam's lines run on past the column at 6 m; the second label stands at that column."""

    def beams(self, end):
        d = Plan()
        for x in (0, 6000):
            d.rect(x - 150, -150, x + 150, 150, 1.2, (0.75, 0.75, 0.75))
        for y in (-125, 125):
            d.line(150, y, end, y)
        d.text(3000, -420, "B1 (250X500)")
        d.text(6000, -420, "B1 (250X500)")
        for a, b, c in ((0, 6000, -1400), (0, 9000, -2000), (0, 3000, -2600)):
            d.dimension(a, b, c)
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        return [b for b in read(path)["beams"] if not b.get("same_as")]

    def test_a_piece_past_the_column_is_open_and_the_span_is_counted_once(self):
        for end in (6700, 7500):
            lengths = sorted((b["length_clear_mm"] for b in self.beams(end)), key=lambda v: v or 0)
            self.assertEqual(len(lengths), 2, end)
            self.assertIsNone(lengths[0], end)
            self.assertAlmostEqual(lengths[1], 5700, delta=40)


class BarsWithoutAPrintedLength(unittest.TestCase):
    """The drawing leaves the length out: the reader reports what is drawn, and the rules decide."""

    def sets(self, draw):
        d = Plan()
        for a, b, c in ((0, 3000, -1400), (3000, 9000, -1400), (0, 9000, -2000)):
            d.dimension(a, b, c)
        draw(d)
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        return read(path)["sets"]

    def test_the_bar_beside_the_note_and_the_width_on_the_arrow_it_meets(self):
        def draw(d):
            d.line(3000, 3000, 5400, 3000, 0.84)
            d.text(4000, 2810, "T12-200", 6)
            d.line(4900, 2000, 4900, 4000, 0.6)
            for y in (2000, 4000):
                d.line(4780, y, 5020, y, 0.6)
            d.text(5080, 3500, "2000", 6, True)
        s, = self.sets(draw)
        self.assertIsNone(s["length_mm"])
        self.assertAlmostEqual(s["drawn_length_mm"], 2400, delta=30)
        self.assertEqual(s["drawn_width_mm"], 2000)

    def test_no_arrow_no_width_and_no_line_no_length(self):
        s, = self.sets(lambda d: (d.line(3000, 3000, 5400, 3000, 0.84), d.text(4000, 2810, "T12-200", 6)))
        self.assertNotIn("drawn_length_mm", s)
        s, = self.sets(lambda d: d.text(4000, 2810, "T12-200", 6))
        self.assertNotIn("drawn_length_mm", s)

    def test_stair_starters_are_counted_by_their_crosses(self):
        s, = self.sets(lambda d: (d.text(4000, 2800, "T12-200", 6), d.text(4000, 3200, "STAIR STARTER", 6), d.text(4000, 3600, "+ + + + +", 6)))
        self.assertEqual((s["starter"], s["drawn_count"]), (True, 5))


class WhatElseIsOnAPlan(unittest.TestCase):
    """Anything here sends the plan to the AI, so nothing it shows is lost."""

    def other(self, draw=lambda d: None):
        d = Plan()
        for a, b, c in ((0, 3000, -1400), (3000, 9000, -1400), (0, 9000, -2000)):
            d.dimension(a, b, c)
        d.rect(-150, -150, 150, 150, 1.2, (0.75, 0.75, 0.75))
        d.text(7000, 5000, "T12-200", 6)  # without bars it is no plan for this reader
        draw(d)
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        return read(path)["other_elements"]

    def test_a_plan_of_columns_has_nothing_else(self):
        self.assertEqual(self.other(), [])

    def test_words_marks_and_long_filled_shapes(self):
        for word in ("RETAINING WALL", "RAFT 500 THK", "TYPICAL FLOOR PLAN", "SW1"):
            self.assertEqual(self.other(lambda d: d.text(4000, 3000, word)), [word])
        self.assertEqual(self.other(lambda d: d.rect(2000, 2000, 2250, 6000, 1.2, (0.75, 0.75, 0.75))), ["a filled shape as long as a wall"])


class SlabThicknesses(unittest.TestCase):
    def test_each_part_takes_the_figure_printed_in_it(self):
        v = read(floor_plan())
        zones = {(z["mm"], z["split"]): z["area_m2"] for z in v["slab"]["by_thickness"]}
        self.assertEqual({mm for mm, _ in zones}, {150, 200})
        self.assertGreater(zones[(200, False)], zones[(150, False)])
        # the slab over the beams and columns is not in it: that concrete is the beam's
        self.assertLessEqual(sum(zones.values()), v["slab"]["gross_m2"] - v["slab"]["openings_m2"] + 0.1)


class SectionBars(unittest.TestCase):
    def test_bars_outside_plans_and_tables_are_reported(self):
        d = Plan()
        d.text(2000, 2000, "SECTION (1-1)")
        d.text(2000, 1000, "2T10")
        d.text(2000, 1400, "T12-200")
        d.text(9000, 2000, "SECTION (2-2)")  # no bars beside it
        d.text(2000, 12000, "4T16")  # a cell of a schedule
        r = R.read_page(d.page, [], [], [{"id": "t1", "bbox": [0, 400, 900, 700], "rows": [["A", "B"]]}])
        got = r["section_bars"]
        self.assertEqual((got["sections"], got["bars"], got["notes"]), (["SECTION (1-1)"], ["2T10", "T12-200"], 2))

    def test_bars_on_a_plan_are_not_section_bars(self):
        path = floor_plan()
        page = open_pdf(path)[0]
        view = {"id": "v1", "title": "FIRST FLOOR PLAN", "bbox": list(page.rect)}
        self.assertIsNone(R.read_page(page, page.get_drawings(), [view], [])["section_bars"])
        os.unlink(path)


class TwiceTheSame(unittest.TestCase):
    def test_same_file_same_facts(self):
        self.assertEqual(read(floor_plan()), read(floor_plan()))


class NoScale(unittest.TestCase):
    def test_without_dimensions_nothing_is_measured(self):
        d = Plan()
        d.text(1000, 1000, "B2 (250X600)")
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        v = read(path)
        self.assertIsNone(v["scale"])
        self.assertEqual(v["beams"], [])
        self.assertEqual([u["what"] for u in v["unread"]], ["scale"])


def table(page, x, y, rows, widths, skip_first_border=False):
    """A ruled table. `skip_first_border`: the first column is text only, outside the grid."""
    h = 16
    xs = [x]
    for w in widths:
        xs.append(xs[-1] + w)
    left = 1 if skip_first_border else 0
    for i in range(len(rows) + 1):
        page.draw_line((xs[left], y + i * h), (xs[-1], y + i * h), width=0.5)
    for v in xs[left:]:
        page.draw_line((v, y), (v, y + len(rows) * h), width=0.5)
    for i, r in enumerate(rows):
        for j, c in enumerate(r):
            page.insert_text((xs[j] + 3, y + i * h + 11), c, fontsize=7)


class Schedules(unittest.TestCase):
    def read(self, title, rows, widths, outside=False):
        doc = fitz.open()
        page = doc.new_page(width=900, height=500)
        page.insert_text((120, 80), title, fontsize=12)
        table(page, 100, 100, rows, widths, outside)
        lines = extract_text_lines(page, 1000)
        tables = extract_tables(page, lines=lines)
        self.assertEqual(len(tables), 1)
        return R.read_schedule(tables[0], R.read_texts(page))

    def test_beam_schedule(self):
        s = self.read("BEAMS REINFORCEMENT SCHEDULE", [
            ["TYPE", "A1", "A2", "C1", "C2/C3/C4", "C6", "F1", "G1"],
            ["B1", "3T12", "-", "-", "2T16", "-", "R8-200", "R8-200"],
            ["B2", "2T16+2T12", "1T12", "3T16", "-", "2T12", "R8-125", "R8-200"],
        ], [50, 70, 50, 50, 70, 50, 60, 60])
        self.assertEqual(s["kind"], "beam")
        b1, b2 = s["rows"]
        notes = lambda row, key: [b["text"] for b in row.get(key, [])]
        self.assertEqual((notes(b1, "bottom"), notes(b1, "top"), notes(b1, "top_external"), notes(b1, "hangers")),
                         (["3T12"], ["2T16"], [], []))
        self.assertEqual((notes(b2, "bottom"), notes(b2, "top_external"), notes(b2, "links_ends"), notes(b2, "links_middle")),
                         (["2T16", "2T12", "1T12"], ["3T16"], ["R8-125"], ["R8-200"]))

    def test_marks_drawn_outside_the_table_are_put_back(self):
        s = self.read("FOOTINGS REINFORCEMENT SCHEDULE", [
            ["TYPE", "RC LENGTH", "RC WIDTH", "RC DEPTH", "BOTTOM", "BOTTOM"],
            ["F1", "1500", "1200", "400", "T12-200", "T12-150"],
            ["F2", "2000", "1800", "500", "T16-200", "T16-200"],
        ], [40, 70, 70, 70, 70, 70], outside=True)
        self.assertEqual(s["kind"], "footing")
        self.assertEqual([(r["mark"], r["rc_mm"]) for r in s["rows"]], [("F1", [1500, 1200, 400]), ("F2", [2000, 1800, 500])])
        self.assertEqual([b["text"] for b in s["rows"][0]["bottom"]], ["T12-200", "T12-150"])

    def test_columns_named_in_words(self):
        s = self.read("BEAMS SCHEDULE", [
            ["BEAM", "BOTTOM", "", "TOP", "", "", "STIRRUPS", ""],
            ["", "MAIN", "ADD", "HANGERS", "LEFT", "RIGHT", "ZONE (A)", "ZONE (B)"],
            ["B1", "3T16", "2T12", "2T12", "3T18", "4T18", "T8@100", "T8@200"],
        ], [50, 60, 60, 60, 60, 60, 60, 60])
        row = s["rows"][0]
        notes = lambda key: [b["text"] for b in row.get(key, [])]
        self.assertEqual((notes("bottom"), notes("hangers"), notes("top_left"), notes("top_right"), notes("links_ends"), notes("links_middle")),
                         (["3T16", "2T12"], ["2T12"], ["3T18"], ["4T18"], ["T8@100"], ["T8@200"]))

    def test_bars_per_metre_and_sets_of_links(self):
        bars, unread = R.parse_bars("7T12/m'")
        self.assertEqual(([(b["dia"], b["count"], b["spacing"]) for b in bars], unread), ([(12, None, 142.86)], []))
        bars, _ = R.parse_bars("3*6R8/m'")
        self.assertEqual([(b["dia"], b["count"], b["spacing"]) for b in bars], [(8, 3, 166.67)])
        self.assertEqual(R.parse_bars("13T99"), ([], ["13T99"]))

    def test_cells_that_are_not_bars_are_listed(self):
        bars, unread = R.parse_bars("3T16 + see note")
        self.assertEqual([b["text"] for b in bars], ["3T16"])
        self.assertEqual(unread, ["see note"])


class FoundationsWithoutMarks(unittest.TestCase):
    def read(self, draw):
        d = Plan()
        draw(d)
        for a, b in ((0, 3000), (3000, 9000), (0, 9000)):
            d.dimension(a, b, -1400 if b - a < 9000 else -2000)
        d.dimension(0, 6000, -1400, vertical=True)
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        page = open_pdf(path)[0]
        view = {"id": "v1", "title": "FOUNDATION PLAN", "kind_hint": "plan", "bbox": list(page.rect)}
        r = R.read_page(page, page.get_drawings(), [view], [], [{"ratio": 100}])
        os.unlink(path)
        return r["views"][0]

    def test_reinforced_inside_plain_concrete(self):
        def draw(d):
            for x in (0, 6000):
                d.rect(x - 1000, 2000, x + 1000, 3600)
                d.rect(x - 1200, 1800, x + 1200, 3800)
        v = self.read(draw)
        self.assertEqual([(sorted(round(s, -1) for s in f["size_mm"]), round(f["plain_mm"], -1), f["corners"]) for f in v["footprints"][:2]], [([1600, 2000], 200, 4)] * 2)
        # the outline around both may be listed too, after them: no type of the schedule has its size
        self.assertTrue(all(max(f["size_mm"]) > 7000 for f in v["footprints"][2:]))

    def test_with_marks_the_outlines_are_only_for_the_picture(self):
        def draw(d):
            for x in (0, 6000):
                d.rect(x - 1000, 2000, x + 1000, 3600)
                d.rect(x - 1200, 1800, x + 1200, 3800)
                d.text(x - 300, 2500, "F1")
        v = self.read(draw)
        self.assertEqual(len(v["marks"]["footing"]), 2)
        self.assertNotIn("footprints", v)
        self.assertGreaterEqual(len(v["pads"]), 2)
        self.assertEqual(set(v["pads"][0]), {"bbox"})

    def test_tie_beams_are_two_parallel_lines(self):
        pair = [(0, 0, 3600, 0), (0, 300, 3600, 300)]
        found = find_strips(pair + [(0, 2000, 3600, 2000), (0, 2900, 3600, 2900), (5000, 0, 5000, 400)], None, 1)
        self.assertEqual([(s["width_mm"], s["length_mm"]) for s in found], [(300, 3600)])
        # a rectangle around another: the edges of a footing and of the plain concrete under it
        self.assertEqual(find_strips([(0, 0, 3000, 0), (300, 300, 2700, 300)], None, 1), [])

    def test_a_single_rectangle_is_no_footing(self):
        v = self.read(lambda d: d.rect(0, 2000, 2000, 3600))
        self.assertEqual(v.get("footprints", []), [])


class FramesInCentimetres(unittest.TestCase):
    """A floor drawn in centimetres, its beams named after their frames, its mesh drawn out once."""

    @classmethod
    def setUpClass(cls):
        d = Plan()
        d.dimension = lambda a, b, c, vertical=False: Plan.dimension(CmPlan(d), a, b, c, vertical)
        xs, ys = (0, 4400, 8800), (0, 5300)
        for x in xs:
            for y in ys:
                d.rect(x - 200, y - 275, x + 200, y + 275, 1.2, (0.75, 0.75, 0.75))
        for y in ys:
            d.line(-900, y, 9700, y, 0.24)  # an axis drawn as a plain line
            for a, b in ((200, 4200), (4600, 8600)):
                d.line(a, y - 200, b, y - 200)
                d.line(a, y + 200, b, y + 200)
                d.text((a + b) / 2, y, "F-1")
        for x in xs:
            d.line(x, -1200, x, 6500, 0.24)
            d.line(x - 200, 275, x - 200, 5025)
            d.line(x + 200, 275, x + 200, 5025)
            d.text(x, 2000, "F-2", vertical=True)
        d.text(2200, 9000, "SLAB THICKNESS 15cm")
        d.text(2200, 3300, "Both Dir \u00d812@18cm c/c")
        for x0, x1, note in ((-100, 4700, "\u00d812X480@18cm"), (4300, 8900, "\u00d812X460@18cm")):  # one after the other, lapping
            d.line(x0, 1500, x1, 1500, 0.84)
            d.text((x0 + x1) / 2, 1310, note, 6)
        for a, b in ((0, 4400), (4400, 8800)):
            d.dimension(a, b, -1900)
            d.dimension(a, b, 7300)
        d.dimension(0, 8800, -2500)
        d.dimension(0, 5300, -1900, vertical=True)
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        cls.v = read(path)

    def test_centimetres_are_read_as_mm(self):
        self.assertAlmostEqual(self.v["scale"]["ratio"], RATIO, delta=0.6)
        self.assertEqual([(m["bottom"] or m["top"])["spacing"] for m in self.v["mesh"]], [180])

    def test_marks_on_beams_are_frames_not_footings(self):
        self.assertEqual(self.v["marks"]["footing"], [])
        spans = sorted((b["mark"], round((b["length_clear_mm"] or 0) / 50) * 50) for b in self.v["beams"])
        self.assertEqual(spans, [("F1", 4000)] * 4 + [("F2", 4750)] * 3)
        self.assertTrue(all(abs(b["width_drawn_mm"] - 400) < 15 for b in self.v["beams"]))

    def test_the_mesh_drawn_out_is_not_counted_beside_the_mesh(self):
        self.assertEqual(self.v["sets"], [])
        self.assertEqual([b["length_mm"] for b in self.v["mesh_bars"]], [4800, 4600])

    def test_a_written_slab_thickness_is_for_the_whole_floor(self):
        self.assertEqual([(t["mm"], t["split"]) for t in self.v["slab"]["by_thickness"]], [(150, False)])

    def test_the_slab_reaches_the_outside_of_the_beams(self):
        self.assertAlmostEqual(self.v["slab"]["gross_m2"], 9.2 * 5.7, delta=0.6)


class FoundationBars(unittest.TestCase):
    """Bars of strip foundations: the distances across them are laps and columns, never their width."""

    def read(self, title):
        d = Plan()
        d.dimension = lambda a, b, c, vertical=False: Plan.dimension(CmPlan(d), a, b, c, vertical)
        for a, b in ((0, 4400), (4400, 8800)):
            d.dimension(a, b, -1900)
            d.dimension(a, b, 7300)
        d.dimension(0, 8800, -2500)
        d.dimension(0, 5300, -1900, vertical=True)
        for y in (0, 1500, 4000, 5300):
            d.line(0, y, 8800, y)
        d.line(500, 2600, 6000, 2600, 0.84)
        d.text(3000, 2400, "\u00d820X550@15cm")
        d.text(3900, 3200, "100.0", 7, vertical=True)
        d.text(2000, 700, "4\u00d816X160cm")
        path = tempfile.mktemp(suffix=".pdf")
        d.doc.save(path)
        return read(path, title)

    def test_no_width_without_its_own_arrow(self):
        v = self.read("FOUNDATION BOTTOM REINFORCEMENT")
        self.assertEqual([(s["length_mm"], s["width_mm"]) for s in v["sets"]], [(5500, None)])

    def test_a_printed_length_of_counted_bars_is_used(self):
        v = self.read("FOUNDATION BOTTOM REINFORCEMENT")
        self.assertEqual([(c["count"], c["length_mm"], c.get("printed")) for c in v["counted"]], [(4, 1600, True)])


class CmPlan:
    """Writes the numbers of a plan in centimetres."""

    def __init__(self, plan):
        self.plan, self.line = plan, plan.line

    def text(self, x, y, s, size=7, vertical=False):
        self.plan.text(x, y, f"{int(s) / 10:.1f}", size, vertical)


class CrookedFrameSchedule(unittest.TestCase):
    """Plotted a third of a degree off, in centimetres, the closer stirrups first."""

    def test_every_cell_is_read(self):
        rows = [["FRAME TYPE", "B (Cm)", "D (Cm)", "BOTTOM REINF.", "TOP REINF.", "TOP EXTRA REINF.", "STIRRUPS T1", "STIRRUPS T2"],
                ["F-1", "40", "50", "4\u00d818", "5\u00d818", "2\u00d818", "\u00d810@10cmc/c", "\u00d810@15cmc/c"],
                ["F-2", "40", "60", "3\u00d818", "3\u00d818", "0", "\u00d810@10cmc/c", "\u00d810@15cmc/c"]]
        doc = fitz.open()
        page = doc.new_page(width=900, height=400)
        wide, high, tilt = 100, 28, 0.006
        for r in range(len(rows) + 1):
            for c in range(8):
                x, y = 50 + c * wide, 100 + r * high
                page.draw_line((x, y + tilt * x), (x + wide, y + tilt * (x + wide)))
        for c in range(9):
            page.draw_line((50 + c * wide, 100 + tilt * (50 + c * wide)), (50 + c * wide, 100 + 3 * high + tilt * (50 + c * wide)))
        for r, row in enumerate(rows):
            for c, cell in enumerate(row):
                page.insert_text((54 + c * wide, 118 + r * high + tilt * (54 + c * wide)), cell, fontsize=8)
        t, = extract_tables(page, drawings=page.get_drawings(), lines=extract_text_lines(page, 1000))
        sch = R.read_schedule(t, R.read_texts(page))
        self.assertEqual(sch["kind"], "beam")
        a, b = sch["rows"]
        bars = lambda key, row: [(x["count"], x["dia"], x["spacing"]) for x in row.get(key, [])]
        self.assertEqual((a["mark"], a["b_mm"], a["h_mm"], b["h_mm"]), ("F1", 400, 500, 600))
        self.assertEqual((bars("bottom", a), bars("hangers", a), bars("top_inner", a)), ([(4, 18, None)], [(5, 18, None)], [(2, 18, None)]))
        self.assertEqual((bars("links_ends", a), bars("links_middle", a)), ([(None, 10, 100)], [(None, 10, 150)]))
        self.assertEqual((bars("top_inner", b), a["unread"], b["unread"]), ([], [], []))

    def test_the_diameter_sign_autocad_leaves_out(self):
        self.assertEqual([_with_sign(x) for x in ("4 18", " 10@10cmc/c", "4 17", "50", "A - A")], ["4\u00d818", "\u00d810@10cmc/c", "4 17", "50", "A - A"])


class Notes(unittest.TestCase):
    def test_levels_named_by_their_floor(self):
        at = lambda s, x, y: R.Text(s, (x, y, x + 30, y + 8), True, 0)
        found = R.find_named_levels([at("+7.90", 100, 100), at("SF", 110, 110), at("+4.10", 100, 300), at("7.90", 400, 100), at("SF", 400, 110)])
        self.assertEqual([x["levels"] for x in found], [[7.9]])

    def test_arabic_digits_stored_backwards(self):
        self.assertEqual(R.western_digits("-٠٠٣"), "-300")
        self.assertEqual(R.western_digits("٠٥١"), "150")
        self.assertEqual(R.western_digits("١٥"), "15")

    def test_side_bar_rule(self):
        parts = [("2- SIDE BARS 2T10", (10, 10, 90, 18)), ("-٠٠٣FOR BEAMS WITH DEPTH GRATER THAN 600 mm BELOW SLAB.", (91, 10, 300, 18))]
        n = R.read_notes(R.note_lines([R.Text(t, b, True, i) for i, (t, b) in enumerate(parts)]))
        self.assertEqual({k: n["side_bars"][k] for k in ("count", "dia", "spacing", "over_depth_mm")},
                         {"count": 2, "dia": 10, "spacing": 300, "over_depth_mm": 600})


if __name__ == "__main__":
    unittest.main()
