#!/usr/bin/env python3
"""
Generate a synthetic vector PDF slab plan with known quantities, for testing
the PDF takeoff pipeline end to end.

Sheet: A3 landscape, drawn at 1:100 (1 m real = 10 mm on paper).
  * Slab outline 12 m x 8 m, drawn as separate line segments (tests chain joining)
  * Stair void 2 m x 3 m inside the slab
  * 6 columns 400 x 400 (filled rectangles), height 3000
  * 1 wall 6000 x 200 (filled rectangle), height 3000
  * Slab thickness note 200 mm, mesh note T12@200 B1 & T1 both ways
  * Bar schedule: 01 T16 x24 @ 3200, 02 T10 x96 @ 1100

Expected (hand-calculated):
  slab   (96 - 6) m2 x 0.200 m        = 18.000 m3
  columns 6 x 0.16 m2 x 3.0 m         =  2.880 m3
  wall    1.2 m2 x 3.0 m              =  3.600 m3
  schedule steel 121.363 + 65.185 kg  = 186.548 kg
  mesh    90 m2 x 4 x 5 m/m2 x 0.8889 = 1600 kg (+ uplift)

Usage: python3 make_fixture.py out.pdf [--paper-note A3]
"""

import sys

try:
    import pymupdf as fitz
except ImportError:  # pragma: no cover
    import fitz  # type: ignore

MM = 72.0 / 25.4          # points per paper mm
M = 10 * MM               # points per real metre at 1:100


def main(out_path: str, paper_note: str = "A3") -> None:
    doc = fitz.open()
    page = doc.new_page(width=420 * MM, height=297 * MM)  # A3 landscape

    ox, oy = 40 * MM, 60 * MM  # slab origin on paper

    def P(x_m, y_m):
        return fitz.Point(ox + x_m * M, oy + y_m * M)

    # Slab outline as four independent line paths (exploded polyline)
    corners = [(0, 0), (12, 0), (12, 8), (0, 8)]
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        sh = page.new_shape()
        sh.draw_line(P(*a), P(*b))
        sh.finish(color=(0, 0, 0), width=0.7)
        sh.commit()

    # Stair void 2 x 3 at (8, 1)
    page.draw_rect(fitz.Rect(P(8, 1), P(10, 4)), color=(0, 0, 0), width=0.5)
    page.draw_line(P(8, 1), P(10, 4), color=(0, 0, 0), width=0.3)
    page.draw_line(P(10, 1), P(8, 4), color=(0, 0, 0), width=0.3)

    # Columns 0.4 x 0.4
    for (cx, cy) in [(0, 0), (6, 0), (11.6, 0), (0, 7.6), (6, 7.6), (11.6, 7.6)]:
        page.draw_rect(fitz.Rect(P(cx, cy), P(cx + 0.4, cy + 0.4)),
                       color=(0, 0, 0), fill=(0.3, 0.3, 0.3), width=0.3)

    # Wall 6.0 x 0.2 along y = 5
    page.draw_rect(fitz.Rect(P(0.4, 5), P(6.4, 5.2)),
                   color=(0, 0, 0), fill=(0.6, 0.6, 0.6), width=0.3)

    # Text
    def T(x_mm, y_mm, text, size=9):
        page.insert_text(fitz.Point(x_mm * MM, y_mm * MM), text, fontsize=size)

    T(40, 25, "GROUND FLOOR SLAB - GENERAL ARRANGEMENT", 14)
    T(40, 35, f"SCALE 1:100 @ {paper_note}", 10)
    T(95, 57, "12000")                               # top dimension
    T(25, 100, "8000")                               # side dimension
    T(40, 155, "NOTES:")
    T(40, 161, "1. SLAB S1 THICKNESS 200mm, C32/40 CONCRETE")
    T(40, 167, "2. SLAB REINFORCEMENT T12@200 B1 & T1 BOTH WAYS")
    T(40, 173, "3. COLUMNS C1 400x400, STOREY HEIGHT 3000mm")
    T(40, 179, "4. WALL W1 200mm THK, HEIGHT 3000mm")
    T(40, 185, "5. HATCHED AREA = STAIR VOID")
    T(80 + 8 * 10, 60 + 2.5 * 10, "VOID")

    T(200, 155, "BAR SCHEDULE - COLUMNS / WALL", 10)
    T(200, 162, "MARK   TYPE&DIA   NO.   LENGTH(mm)   MEMBER")
    T(200, 168, "01     T16        24    3200         C1 COLUMNS")
    T(200, 174, "02     T10        96    1100         C1 LINKS")

    doc.save(out_path)
    doc.close()


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "fixture_slab_plan.pdf"
    note = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--paper-note" else "A3"
    main(out, note)
    print(out)
