"""
A foundation plan with three footings F1, and a footing schedule on a second sheet whose cells are
only text: no table lines, so the software does not recognise it. Invented values.

Usage: python3 make_copied_schedule_fixture.py out.pdf
"""
import sys

import pymupdf as fitz

from test_rebar_reader import Plan

ROWS = [
    ["TYPE", "RC LENGTH", "RC WIDTH", "RC DEPTH", "BOTTOM", "BOTTOM"],
    ["F1", "1400", "1200", "400", "T12-200", "T12-150"],
    ["F2", "2000", "1800", "500", "T16-200", "T16-200"],
]


def main(out: str) -> None:
    d = Plan()
    for x in (0, 3000, 9000):
        d.rect(x - 700, 2000, x + 700, 3200)
        d.text(x, 2400, "F1")
    for a, b, y in ((0, 3000, -1400), (3000, 9000, -1400), (0, 9000, -2000)):
        d.dimension(a, b, y)
    d.dimension(0, 6000, -1400, vertical=True)
    d.text(4500, 8200, "FOUNDATION PLAN", 14)
    d.text(4500, 8800, "1 : 100", 9)
    p = d.doc.new_page(width=900, height=700)
    p.insert_text((100, 80), "FOOTING SCHEDULE", fontsize=14)
    for i, row in enumerate(ROWS):
        for j, cell in enumerate(row):
            p.insert_text((100 + j * 110, 120 + i * 30), cell, fontsize=9)
    d.doc.save(out)


if __name__ == "__main__":
    main(sys.argv[1])
