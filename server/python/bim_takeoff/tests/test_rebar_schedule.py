"""Tests for the rebar schedule reader (synthetic schedules only: client files stay out of the repository).

Run: cd server/python/bim_takeoff && python3 -m unittest discover -s tests -v
"""

import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import rebar_schedule as S  # noqa: E402

HDR = ["Partition", "Rebar Number", "Comments", "Mark", "Quantity", "Bar Diameter", "Bar Length", "NUMBERS OF RFT", "W-TOTAL"]


def xlsx(path, title, header, rows, total=None):
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append([title])
    ws.append(header)
    for r in rows:
        ws.append(r)
    if total is not None:
        ws.append(["Grand total: %d" % len(rows)] + [None] * (len(header) - 2) + [total])
    wb.save(path)


class ScheduleTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()

    def p(self, n):
        return os.path.join(self.d, n)

    def test_weights_groups_floors(self):
        # weight given → used as is; grouped rows (length "<varies>") keep their weight
        xlsx(self.p("raft.xlsx"), "حصر حديد اللبشة", HDR, [
            ["RAFT", 1, "B1", "", 60, 16, 12, 1, 1136.16],
            ["RAFT", 2, "B1", "", 10, 10, "<varies>", 1, 50.0],
        ], total=1186.16)
        xlsx(self.p("cols.xlsx"), "حصر حديد اعمدة الارضي", HDR, [
            ["COLS2", 3, "", "C1", 4, 16, 3, 2, ""],  # no weight: 4 × 3 m × 2 members × 1.578 kg/m
        ])
        out = S.combine([S.read_schedule(self.p("raft.xlsx")), S.read_schedule(self.p("cols.xlsx"))])
        lines = {(l["group"], l["floor"]): l["kg"] for l in out["lines"]}
        self.assertAlmostEqual(lines[("Raft", "Foundation")], 1186.2, places=1)
        self.assertAlmostEqual(lines[("Columns", "Ground floor")], 4 * 3 * 2 * 16 * 16 / 162.2, places=1)

    def test_copies_and_summaries_not_counted_twice(self):
        rows = [["WALL-ST", i, "", "", 22, 10, 12, 1, 162.9] for i in range(10)]
        xlsx(self.p("walls.xlsx"), "حصر حديد اشاير حوائط سانده البدروم", HDR, rows)
        # a bending schedule of the same bars, without weights
        xlsx(self.p("walls_bbs.xlsx"), "حصر حديد اشاير حوائط سانده البدروم BBS",
             ["Partition", "Rebar Number", "Quantity", "Bar Diameter", "Bar Length", "Bending Detail"],
             [["WALL-ST", i, 22, 10, 12, "Bending Detail"] for i in range(10)])
        # a summary across members: partition and mark "<varies>"
        xlsx(self.p("all.xlsx"), "حصر حديد الحوائط كل الادوار", HDR,
             [["<varies>", "<varies>", "", "<varies>", "<varies>", 10, "<varies>", 1, 1629.0],
              ["<varies>", "<varies>", "", "<varies>", "<varies>", 12, "<varies>", 1, 10.0]])
        out = S.combine([S.read_schedule(self.p(n)) for n in ("walls.xlsx", "walls_bbs.xlsx", "all.xlsx")])
        kinds = {s["file"]: s["kind"] for s in out["schedules"]}
        self.assertEqual(kinds, {"walls.xlsx": "detail", "walls_bbs.xlsx": "copy", "all.xlsx": "summary"})
        self.assertAlmostEqual(out["total_kg"], 1629.0, places=1)
        self.assertEqual(out["checks"][0]["detail_kg"], 1629.0)

    def test_identical_exports_count_once_and_other_floors_stay(self):
        rows = [["COLS", i, "", "C1", 4, 16, 3, 1, 18.9] for i in range(6)]
        xlsx(self.p("cols_gf.xlsx"), "حصر حديد اعمدة الارضي", HDR, rows)
        xlsx(self.p("cols_gf_copy.xlsx"), "حصر حديد اعمدة الارضي", HDR, rows)
        # the first floor repeats the same bar sets: not a copy of the ground floor
        xlsx(self.p("cols_1f.xlsx"), "حصر حديد اعمدة الاول", HDR, rows[:4])
        out = S.combine([S.read_schedule(self.p(n)) for n in ("cols_gf.xlsx", "cols_gf_copy.xlsx", "cols_1f.xlsx")])
        kinds = {s["file"]: s["kind"] for s in out["schedules"]}
        self.assertEqual(kinds, {"cols_gf.xlsx": "detail", "cols_gf_copy.xlsx": "copy", "cols_1f.xlsx": "detail"})
        self.assertAlmostEqual(out["total_kg"], 10 * 18.9, places=1)

    def test_every_sheet_of_a_workbook(self):
        import openpyxl
        wb = openpyxl.Workbook()
        cover = wb.active
        cover.title = "Cover"
        cover.append(["Project ARX", "Steel take-off"])
        for title, kg in (("GF columns", 100.0), ("1F columns", 80.0)):
            ws = wb.create_sheet(title)
            ws.append([title])
            ws.append(HDR)
            ws.append(["COLS", 1, "", "C1", 4, 16, 3, 1, kg])
        wb.save(self.p("cols.xlsx"))
        scheds = S.read_schedules(self.p("cols.xlsx"))
        self.assertEqual([s["file"] for s in scheds], ["cols.xlsx › GF columns", "cols.xlsx › 1F columns"])
        out = S.combine(scheds)
        self.assertAlmostEqual(out["total_kg"], 180.0, places=1)
        self.assertEqual({l["floor"] for l in out["lines"]}, {"Ground floor", "First floor"})

    def test_total_bar_length_is_not_multiplied_again(self):
        xlsx(self.p("beams.xlsx"), "Beams schedule", ["Mark", "Quantity", "Bar Diameter", "Total Bar Length"],
             [["B1", 5, 16, 20]])
        s = S.read_schedule(self.p("beams.xlsx"))
        self.assertAlmostEqual(s["kg"], 20 * 16 * 16 / 162.2, places=1)

    def test_explicit_length_units_win_over_the_size_rule(self):
        # metres in the header: 800 m of 16 mm bar, not 0.8 m
        xlsx(self.p("raft.xlsx"), "Raft schedule", ["Mark", "Bar Diameter", "Total Bar Length (m)"], [["R1", 16, 800], ["R2", 16, 900]])
        self.assertAlmostEqual(S.read_schedule(self.p("raft.xlsx"))["kg"], 1700 * 16 * 16 / 162.2, places=0)
        # millimetres in the cells
        xlsx(self.p("cols.xlsx"), "Columns", ["Mark", "Quantity", "Bar Diameter", "Bar Length"], [["C1", 4, 16, "50 mm"], ["C2", 4, 16, "40 mm"]])
        self.assertAlmostEqual(S.read_schedule(self.p("cols.xlsx"))["kg"], 4 * 0.09 * 16 * 16 / 162.2, places=2)

    def test_basements_are_not_copies_of_each_other(self):
        rows = [["WALLS", i, "", "RW1", 4, 16, 3, 1, 18.9] for i in range(5)]
        xlsx(self.p("b1.xlsx"), "BASEMENT 1 RETAINING WALLS", HDR, rows)
        xlsx(self.p("b2.xlsx"), "BASEMENT 2 RETAINING WALLS", HDR, rows)
        out = S.combine([S.read_schedule(self.p(n)) for n in ("b1.xlsx", "b2.xlsx")])
        self.assertEqual([s["kind"] for s in out["schedules"]], ["detail", "detail"])
        self.assertAlmostEqual(out["total_kg"], 10 * 18.9, places=1)
        self.assertEqual([l["floor"] for l in out["lines"]], ["Basement"])

    def test_csv_with_a_title_the_sniffer_cannot_read(self):
        with open(self.p("slab.csv"), "w", encoding="utf-8") as f:
            f.write("Slab schedule, level 2: typical\nBar Mark;Bar Diameter;Quantity;Bar Length\nS1;12;10;5\n")
        s = S.read_schedule(self.p("slab.csv"))
        self.assertAlmostEqual(s["kg"], 10 * 5 * 12 * 12 / 162.2, places=1)

    def test_unweighed_rows_are_counted_on_the_line(self):
        xlsx(self.p("beams.xlsx"), "Beams", ["Mark", "Quantity", "Bar Diameter", "Bar Length"], [["B1", 4, 16, 6], ["B2", None, 16, None]])
        out = S.combine([S.read_schedule(self.p("beams.xlsx"))])
        self.assertEqual(out["lines"][0]["unmeasured_rows"], 1)

    def test_weights_in_tonnes(self):
        xlsx(self.p("raft.xlsx"), "Raft", ["Mark", "Bar Diameter", "Total Weight (t)"], [["R1", 16, 30], ["R2", 18, 2.5]])
        self.assertAlmostEqual(S.read_schedule(self.p("raft.xlsx"))["kg"], 32500, places=0)

    def test_one_sheet_of_several_partitions(self):
        xlsx(self.p("gf.xlsx"), "Ground floor", HDR, [["BEAMS", 1, "", "B1", 4, 16, 6, 1, 40.0],
                                                     ["COLUMNS", 2, "", "C1", 4, 16, 3, 1, 20.0],
                                                     ["COLUMNS", 3, "", "C2", 4, 16, 3, 1, 20.0]])
        out = S.combine(S.read_schedules(self.p("gf.xlsx")))
        self.assertEqual({(l["group"], l["kg"]) for l in out["lines"]}, {("Beams", 40.0), ("Columns", 40.0)})

    def test_a_copys_own_bars_still_count(self):
        rows = [["SLAB", i, "", "S1", 4, 12, 5, 1, 17.8] for i in range(30)]
        xlsx(self.p("slab.xlsx"), "Ground floor slab", HDR, rows)
        # an extras sheet: 18 bars cut out of the floor's schedule plus 2 of its own
        xlsx(self.p("extra.xlsx"), "Ground floor slab extras", HDR, rows[:18] + [["SLAB", 90, "", "S9", 2, 16, 4, 1, 12.6], ["SLAB", 91, "", "S9", 2, 16, 4, 1, 12.6]])
        out = S.combine([S.read_schedule(self.p(n)) for n in ("slab.xlsx", "extra.xlsx")])
        extra = [s for s in out["schedules"] if s["file"] == "extra.xlsx"][0]
        self.assertEqual(extra["kind"], "copy")
        self.assertAlmostEqual(out["total_kg"], 30 * 17.8 + 2 * 12.6, places=1)

    def test_slab_on_grade_is_its_own_group(self):
        self.assertEqual(S._match(S.GROUPS, "SLAB ON GRADE", ""), "Slab on grade")
        self.assertEqual(S._match(S.GROUPS, "SOG-1", ""), "Slab on grade")
        # a ground floor slab is suspended over the basement
        self.assertEqual(S._match(S.GROUPS, "حصر حديد سقف الارضي GROUND SLAB", ""), "Suspended slabs")

    def test_specific_groups_first(self):
        for title, group in (("CORE WALLS", "Core walls"), ("SHEAR WALL SW1", "Core walls"),
                             ("TIE BEAMS", "Tie beams"), ("حصر حديد الميد", "Tie beams"),
                             ("RETAINING WALLS", "Walls"), ("BEAMS GF", "Beams")):
            self.assertEqual(S._match(S.GROUPS, title, ""), group, title)

    def test_different_members_with_the_same_bars_are_not_copies(self):
        xlsx(self.p("c1.xlsx"), "اعمدة الارضي C1", HDR, [["COLS", i, "", "C1", 4, 16, 3, 1, 18.9] for i in range(5)])
        xlsx(self.p("c2.xlsx"), "اعمدة الارضي C2", HDR, [["COLS", 10 + i, "", "C2", 4, 16, 3, 1, 18.9] for i in range(5)])
        out = S.combine([S.read_schedule(self.p(n)) for n in ("c1.xlsx", "c2.xlsx")])
        self.assertEqual([s["kind"] for s in out["schedules"]], ["detail", "detail"])
        # the same bars under the same bar numbers, relabelled: a sheet cut out of the other
        xlsx(self.p("extra.xlsx"), "اضافيات اعمدة الارضي", HDR, [["COLS", i, "", "PART01", 4, 16, 3, 1, 18.9] for i in range(2)])
        out = S.combine([S.read_schedule(self.p(n)) for n in ("c1.xlsx", "extra.xlsx")])
        extra = [s for s in out["schedules"] if s["file"] == "extra.xlsx"][0]
        self.assertEqual(extra["kind"], "copy")
        self.assertIn("under other member marks", extra["notes"][0])

    def test_csv_and_mm_lengths(self):
        with open(self.p("beams.csv"), "w", encoding="utf-8") as f:
            f.write("Bar Mark,Bar Diameter,Quantity,Bar Length,Members\nB1,20,4,6000,3\n")
        out = S.combine([S.read_schedule(self.p("beams.csv"))])
        self.assertAlmostEqual(out["total_kg"], 4 * 6 * 3 * 20 * 20 / 162.2, places=0)
        self.assertEqual(out["lines"][0]["group"], "Beams")

    def test_members_of_one_sheet_go_to_their_own_element(self):
        # a Revit "columns" schedule also holds the cores (by mark), the stairs and the mesh layers (by comment)
        xlsx(self.p("cols.xlsx"), "حصر حديد اعمدة البدروم", HDR, [
            ["COLS1", 1, "COLS-STARTER", "C1", 4, 16, 3, 1, 20.0], ["COLS1", 2, "COLS-STARTER", "C2", 4, 8, 2, 1, 3.0],
            ["COLS1", 3, "COLS-STARTER", "CORE-5", 4, 16, 3, 1, 30.0], ["COLS1", 4, "COLS-STARTER", "SW01", 4, 12, 3, 1, 5.0],
            ["COLS1", 5, "STAIRS-BSM", "", 4, 10, 3, 1, 7.0], ["COLS1", 6, "T1", "", 52, 10, 12, 1, 385.0], ["COLS1", 7, "BOTTOM", "", 4, 16, 3, 1, 9.0], ["COLS1", 8, "B1", "ADD-B-X", 4, 16, 3, 1, 10.0]], total=469.0)
        xlsx(self.p("slab.xlsx"), "حصر حديد سقف الارضي", HDR[:3] + HDR[4:] + ["LABEL"], [
            ["SLAB", 1, "B1", 4, 16, 3, 1, 50.0, "B1-1"], ["SLAB", 2, "GROUND-BEAMS-RFT", 4, 16, 3, 1, 60.0, "GROUND-BEAMS-RFT-2"],
            ["SLAB", 3, "B2-DROP", 4, 16, 3, 1, 10.0, "B2-DROP-3"]])
        out = S.combine(S.read_schedules(self.p("cols.xlsx")) + S.read_schedules(self.p("slab.xlsx")))
        self.assertEqual({(l["group"], l["floor"]): l["kg"] for l in out["lines"]}, {
            ("Columns", "Basement"): 23.0, ("Core walls", "Basement"): 35.0, ("Stairs", "Basement"): 7.0,
            ("Other reinforcement", "Basement"): 404.0, ("Suspended slabs", "Ground floor"): 60.0, ("Beams", "Ground floor"): 60.0})
        # all of it is the sheet's own total: nothing to report
        self.assertEqual([n for s in out["schedules"] for n in s["notes"]], [])

    def test_rows_without_weight_are_calculated_and_reported(self):
        xlsx(self.p("slab.xlsx"), "حصر حديد سقف البدروم", HDR, [
            ["SLAB", 1, "B1", "", 10, 10, 12, 1, 74.0], ["SLAB", 2, "B1", "", 10, 10, 12, None, None],
            ["SLAB", 3, "B1", "", 1, 10, 0.4, 0, 0]], total=74.0)  # a set with 0 members has no steel
        s = S.read_schedule(self.p("slab.xlsx"))
        calc = 10 * 12 * 100 / 162.2
        self.assertEqual(s["calculated_rows"], 1)
        self.assertAlmostEqual(s["calculated_kg"], calc, places=1)
        self.assertAlmostEqual(s["kg"], 74.0 + calc, places=1)
        # the difference to the sheet's own total is explained by it
        self.assertEqual(s["notes"], [])

    def test_a_summary_is_checked_against_its_own_bars_by_size(self):
        xlsx(self.p("c1.xlsx"), "اعمدة الارضي", HDR, [["COLS2", 1, "STARTER", "C1", 4, 16, 3, 1, 100.0], ["COLS2", 2, "STARTER", "CORE-1", 4, 8, 3, 1, 10.0],
                                                     ["COLS2", 3, "STAIRS", "", 4, 16, 3, 1, 40.0]])
        xlsx(self.p("c2.xlsx"), "اعمدة الاول", HDR, [["COLS3", 1, "STARTER", "C1", 4, 8, 3, 1, 10.0], ["COLS3", 2, "STARTER", "CORE-1", 4, 8, 3, 1, 5.0]])
        # the bars standing out of the raft, listed apart without weights: their partition is the comment of the others
        xlsx(self.p("c0.xlsx"), "اشاير اعمدة البدروم", ["Partition", "Rebar Number", "Mark", "Quantity", "Bar Diameter", "Bar Length", "NUMBERS OF RFT"], [["STARTER", 9, "C1", 1, 16, 10, 1]])
        xlsx(self.p("all.xlsx"), "الاعمدة كل الادوار", HDR, [["<varies>", "<varies>", "STARTER", "<varies>", "<varies>", 8, "<varies>", 1, 25.0],
                                                         ["<varies>", "<varies>", "STARTER", "<varies>", "<varies>", 16, "<varies>", 1, 200.0]])
        out = S.combine([t for n in ("c0", "c1", "c2", "all") for t in S.read_schedules(self.p(n + ".xlsx"))])
        starter = 10 * 256 / 162.2
        c = out["checks"][0]
        # the stairs in the first file are not in the summary, so they do not hide what is missing
        self.assertAlmostEqual(c["detail_kg"], 125.0 + starter, places=1)
        self.assertEqual(list(c["gap_by_dia"]), ["16"])
        self.assertAlmostEqual(c["gap_by_dia"]["16"], 100.0 - starter, places=1)
        self.assertEqual(c["detail_files"], ["c0.xlsx", "c1.xlsx", "c2.xlsx"])
        # the first floor lists links only
        self.assertEqual([(x["group"], x["floor"], x["max_dia"]) for x in out["links_only"]], [("Columns", "First floor", 8)])

    def test_csv_as_revit_writes_it(self):
        # Revit's own schedule export is UTF-16 with tabs
        with open(self.p("beams.csv"), "w", encoding="utf-16") as f:
            f.write("Beams GF\nBar Mark\tBar Diameter\tQuantity\tBar Length\nB1\t20\t4\t6000\n")
        self.assertAlmostEqual(S.read_schedule(self.p("beams.csv"))["kg"], 4 * 6 * 400 / 162.2, places=1)

    def test_not_a_schedule(self):
        with open(self.p("notes.csv"), "w") as f:
            f.write("Item,Description\n1,Excavation\n")
        s = S.read_schedule(self.p("notes.csv"))
        self.assertEqual(s["kind"], "not_a_schedule")


if __name__ == "__main__":
    unittest.main()
