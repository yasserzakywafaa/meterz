#!/usr/bin/env python3
"""
Imperial (US) foundation plan with a hidden grade beam, for testing imperial
scales, dashed-line runs and the downstand rule.

Sheet: ARCH D 36" x 24". Plan at 1/8" = 1'-0" (1:96), so 1 ft = 9 pt.
  * Slab on grade 80' x 40', outline drawn as 4 separate lines; note 8" thick
  * Grade beam GB1 24" deep x 12" wide along the middle, under the slab,
    drawn as two parallel DASHED lines exported as separate short strokes
    (how Revit/AutoCAD PDFs usually look)
  * Dash-dot grid lines A-B / 1-2 running past the slab (must not be beams)
  * Title "FOUNDATION PLAN" with "SCALE: 1/8" = 1'-0"" under it
  * A detail at 3/4" = 1'-0" and a note "1 : 6 MAX SLOPE" (a slope, not a scale)

Expected (hand-calculated):
  slab  80' x 40' x 8"                     = 2133.33 ft3 = 79.012 CY
  GB1   80' x 12" x (24" - 8" slab) below  =  106.67 ft3 =  3.951 CY
  total                                                    = 82.963 CY
  (the two edge lines of GB1 are counted once)

Usage: python3 make_imperial_fixture.py out.pdf
"""

import sys

try:
    import pymupdf as fitz
except ImportError:  # pragma: no cover
    import fitz  # type: ignore

FT = 9.0  # points per real foot at 1/8" = 1'-0"


def dashed(page, a, b, dash=6.0, gap=3.0, color=(0, 0, 0), width=0.5, dot=False):
    """Draw a dashed line as separate short strokes (exploded dashes)."""
    (x0, y0), (x1, y1) = a, b
    length = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    t = 0.0
    while t < length:
        e = min(length, t + dash)
        page.draw_line((x0 + ux * t, y0 + uy * t), (x0 + ux * e, y0 + uy * e), color=color, width=width)
        t = e + gap
        if dot and t < length:
            d = min(length, t + 1.0)
            page.draw_line((x0 + ux * t, y0 + uy * t), (x0 + ux * d, y0 + uy * d), color=color, width=width)
            t = d + gap


def main(out_path: str) -> None:
    doc = fitz.open()
    page = doc.new_page(width=36 * 72, height=24 * 72)
    ox, oy = 300.0, 300.0
    w, h = 80 * FT, 40 * FT

    # slab outline: 4 separate lines
    for a, b in [((ox, oy), (ox + w, oy)), ((ox + w, oy), (ox + w, oy + h)),
                 ((ox + w, oy + h), (ox, oy + h)), ((ox, oy + h), (ox, oy))]:
        page.draw_line(a, b, color=(0, 0, 0), width=1.2)

    # grade beam GB1: two dashed edge lines 12" (= 1 ft) apart along the middle
    yb = oy + h / 2
    dashed(page, (ox, yb - FT / 2), (ox + w, yb - FT / 2))
    dashed(page, (ox, yb + FT / 2), (ox + w, yb + FT / 2))
    page.insert_text((ox + 20 * FT, yb - FT), 'GB1 24" DEEP x 12" WIDE', fontsize=7)

    # grids (dash-dot, grey, past the slab)
    grey = (0.5, 0.5, 0.5)
    for gx, name in [(ox + 10 * FT, "A"), (ox + 70 * FT, "B")]:
        dashed(page, (gx, oy - 60), (gx, oy + h + 60), dash=18, gap=4, color=grey, width=0.3, dot=True)
        page.draw_circle((gx, oy - 72), 10, color=grey, width=0.3)
        page.insert_text((gx - 3, oy - 69), name, fontsize=9)
    for gy, name in [(oy + 5 * FT, "1"), (oy + 35 * FT, "2")]:
        dashed(page, (ox - 60, gy), (ox + w + 60, gy), dash=18, gap=4, color=grey, width=0.3, dot=True)
        page.draw_circle((ox - 72, gy), 10, color=grey, width=0.3)
        page.insert_text((ox - 75, gy + 3), name, fontsize=9)

    page.insert_text((ox + 30 * FT, oy + 10 * FT), 'SLAB ON GRADE: 8" THICK', fontsize=8)
    page.insert_text((ox + 30 * FT, oy + 30 * FT), "1 : 6 MAX SLOPE AT RAMP", fontsize=7)

    # view title + imperial scale
    page.insert_text((ox + 25 * FT, oy + h + 110), "FOUNDATION PLAN", fontsize=18)
    page.insert_text((ox + 25 * FT, oy + h + 128), "SCALE: 1/8\" = 1'-0\"", fontsize=9)

    # a detail at 3/4" = 1'-0" (54 pt per foot), not measured
    dx, dy = 1700.0, 300.0
    page.draw_rect(fitz.Rect(dx, dy, dx + 2 * 54, dy + 1.5 * 54), color=(0, 0, 0), width=1)
    page.insert_text((dx, dy + 1.5 * 54 + 40), "DETAIL 1", fontsize=14)
    page.insert_text((dx, dy + 1.5 * 54 + 56), "SCALE: 3/4\" = 1'-0\"", fontsize=9)

    doc.save(out_path)


if __name__ == "__main__":
    main(sys.argv[1])
