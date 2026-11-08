#!/usr/bin/env python3
"""
Generate a dense, realistic A1 structural sheet with known quantities.

Content (A1 landscape, 841 x 594 mm):
  * drawing border and a title block (DRAWN BY / CHECKED BY / DRAWING NO ...)
  * GROUND FLOOR PLAN at 1:100
      - slab outline 20 m x 12 m drawn as loose line segments
      - walls W1 (10 m) and W2 (8 m), 200 thick, drawn as two parallel lines
        with end caps and diagonal hatch strokes inside
      - 3 filled columns C1 400x400, a 3 x 2 m stair void
      - dashed grid lines crossing the whole plan with grid bubbles
      - dimension chains with tick marks and values
  * SECTION A-A at 1:50 (hatched slab and wall in section - must NOT be measured)
  * DETAIL 1 at 1:20 (beam section 300x500 - must NOT be measured)
  * GENERAL NOTES block
  * WALL & COLUMN SCHEDULE and BAR SCHEDULE drawn as line tables

Expected plan quantities (hand-calculated):
  slab   (240 - 6) m2 x 0.200 m           = 46.800 m3
  walls  (2.0 + 1.6) m2 x 3.0 m           = 10.800 m3
  columns 3 x 0.16 m2 x 3.0 m             =  1.440 m3
  bar schedule: 12 x T16 x 3200, 48 x T10 x 1100

Usage: python3 make_dense_fixture.py out.pdf
"""

import math
import sys

try:
    import pymupdf as fitz
except ImportError:  # pragma: no cover
    import fitz  # type: ignore

MM = 72.0 / 25.4  # points per paper mm
BLACK = (0, 0, 0)
GREY = (0.45, 0.45, 0.45)


def main(out_path: str) -> None:
    doc = fitz.open()
    W, H = 841 * MM, 594 * MM
    page = doc.new_page(width=W, height=H)

    def line(p, q, width=0.25, color=BLACK, dashes=None):
        sh = page.new_shape()
        sh.draw_line(p, q)
        sh.finish(color=color, width=width, dashes=dashes)
        sh.commit()

    def text(x_mm, y_mm, s, size=7.0):
        page.insert_text(fitz.Point(x_mm * MM, y_mm * MM), s, fontsize=size)

    def table(x_mm, y_mm, col_w_mm, row_h_mm, rows):
        ncol, nrow = len(col_w_mm), len(rows)
        x0, y0 = x_mm * MM, y_mm * MM
        total_w = sum(col_w_mm) * MM
        for r in range(nrow + 1):
            y = y0 + r * row_h_mm * MM
            line(fitz.Point(x0, y), fitz.Point(x0 + total_w, y), 0.3)
        x = x0
        for c in range(ncol + 1):
            line(fitz.Point(x, y0), fitz.Point(x, y0 + nrow * row_h_mm * MM), 0.3)
            if c < ncol:
                x += col_w_mm[c] * MM
        for r, row in enumerate(rows):
            x = x0
            for c, cell in enumerate(row):
                page.insert_text(fitz.Point(x + 1.5 * MM, y0 + (r + 0.7) * row_h_mm * MM), cell, fontsize=6.5)
                x += col_w_mm[c] * MM

    # ---- border + title block ----
    page.draw_rect(fitz.Rect(10 * MM, 10 * MM, W - 10 * MM, H - 10 * MM), color=BLACK, width=0.8)
    tb = fitz.Rect(W - 190 * MM, H - 70 * MM, W - 10 * MM, H - 10 * MM)
    page.draw_rect(tb, color=BLACK, width=0.6)
    tb_lines = ["PROJECT: MEDICAL CENTRE - TEST", "CLIENT: EXAMPLE DEVELOPMENTS",
                "DRAWING TITLE: GROUND FLOOR GA", "DRAWN BY: AB    CHECKED BY: CD",
                "DRAWING NO: S-101    REV: A", "DATE: 01/10/2026", "SCALE: AS SHOWN @ A1"]
    for n, s in enumerate(tb_lines):
        text(841 - 185, 594 - 62 + n * 7, s, 7.5)

    # ---- GROUND FLOOR PLAN 1:100 ----
    s100 = 10 * MM  # points per metre at 1:100
    ox, oy = 60 * MM, 70 * MM

    def P(x, y):
        return fitz.Point(ox + x * s100, oy + y * s100)

    # slab outline as loose segments
    corners = [(0, 0), (20, 0), (20, 12), (0, 12)]
    for i in range(4):
        line(P(*corners[i]), P(*corners[(i + 1) % 4]), 0.5)

    # walls as parallel line pairs + end caps, with hatch strokes
    def wall(x0, y0, x1, y1):  # axis-aligned rectangle given by corners
        line(P(x0, y0), P(x1, y0), 0.35)
        line(P(x0, y1), P(x1, y1), 0.35)
        line(P(x0, y0), P(x0, y1), 0.35)
        line(P(x1, y0), P(x1, y1), 0.35)
        # 45 degree hatch strokes every 0.15 m, clipped to the wall
        sh = page.new_shape()
        w, h = x1 - x0, y1 - y0
        t = -h
        while t < w:
            a = (max(x0, x0 + t), y0 + (max(x0, x0 + t) - (x0 + t)))
            bx = min(x1, x0 + t + h)
            b = (bx, y0 + (bx - (x0 + t)))
            if b[0] - a[0] > 0.01:
                sh.draw_line(P(*a), P(*b))
            t += 0.15
        sh.finish(color=GREY, width=0.1)
        sh.commit()

    wall(0.5, 4.0, 10.5, 4.2)     # W1: 10 m x 0.2 m = 2.0 m2
    wall(15.0, 0.5, 15.2, 8.5)    # W2: 8 m x 0.2 m = 1.6 m2

    # columns 400x400 filled
    for cx, cy in [(5, 6), (10, 6), (5, 9)]:
        page.draw_rect(fitz.Rect(P(cx - 0.2, cy - 0.2), P(cx + 0.2, cy + 0.2)),
                       color=BLACK, fill=(0.25, 0.25, 0.25), width=0.25)

    # stair void 3 x 2 at (16, 9)
    page.draw_rect(fitz.Rect(P(16, 9), P(19, 11)), color=BLACK, width=0.35)
    line(P(16, 9), P(19, 11), 0.18)
    line(P(19, 9), P(16, 11), 0.18)

    # dashed grid lines across the plan, with bubbles
    for n, gx in enumerate([0, 5, 10, 15, 20]):
        line(P(gx, -1.5), P(gx, 13.5), 0.15, GREY, "[4 2] 0")
        page.draw_circle(P(gx, -2.1), 0.5 * s100, color=GREY, width=0.2)
        text((ox + gx * s100) / MM - 1, (oy + -2.0 * s100) / MM, str(n + 1), 6)
    for n, gy in enumerate([0, 6, 12]):
        line(P(-1.5, gy), P(21.5, gy), 0.15, GREY, "[4 2] 0")
        page.draw_circle(P(-2.1, gy), 0.5 * s100, color=GREY, width=0.2)
        text((ox - 2.2 * s100) / MM, (oy + gy * s100) / MM + 1, "ABC"[n], 6)

    # dimension chains (top and left) with ticks
    for x0, x1 in [(0, 5), (5, 10), (10, 15), (15, 20)]:
        line(P(x0, -3.2), P(x1, -3.2), 0.15)
        text((ox + (x0 + x1) / 2 * s100) / MM - 3, (oy - 3.4 * s100) / MM, "5000", 6)
    for x in [0, 5, 10, 15, 20]:
        line(P(x - 0.15, -3.35), P(x + 0.15, -3.05), 0.3)
    line(P(0, -4.2), P(20, -4.2), 0.15)
    text((ox + 10 * s100) / MM - 3, (oy - 4.4 * s100) / MM, "20000", 6)
    line(P(-3.2, 0), P(-3.2, 12), 0.15)
    text((ox - 3.9 * s100) / MM, (oy + 6 * s100) / MM, "12000", 6)

    # tags
    text((ox + 2 * s100) / MM, (oy + 2 * s100) / MM, "S1 (200)", 7)
    text((ox + 3 * s100) / MM, (oy + 3.8 * s100) / MM, "W1", 7)
    text((ox + 15.5 * s100) / MM, (oy + 3 * s100) / MM, "W2", 7)
    text((ox + 5.4 * s100) / MM, (oy + 6.6 * s100) / MM, "C1", 7)
    text((ox + 16.5 * s100) / MM, (oy + 10.2 * s100) / MM, "STAIR VOID", 6)
    text(60, 70 + 130 + 18, "GROUND FLOOR PLAN", 12)
    text(60, 70 + 130 + 24, "SCALE 1:100", 9)

    # ---- SECTION A-A 1:50 (hatched, must not be measured) ----
    s50 = 20 * MM
    sx, sy = 340 * MM, 80 * MM
    page.draw_rect(fitz.Rect(sx, sy, sx + 6 * s50, sy + 0.2 * s50), color=BLACK, width=0.4)
    page.draw_rect(fitz.Rect(sx + 2 * s50, sy + 0.2 * s50, sx + 2.2 * s50, sy + 3.2 * s50), color=BLACK, width=0.4)
    sh = page.new_shape()
    t = 0.0
    while t < 6:
        sh.draw_line(fitz.Point(sx + t * s50, sy + 0.2 * s50), fitz.Point(sx + (t + 0.2) * s50, sy))
        t += 0.1
    sh.finish(color=GREY, width=0.1)
    sh.commit()
    text(340, 80 + 75, "SECTION A-A", 12)
    text(340, 80 + 81, "SCALE 1:50", 9)

    # ---- DETAIL 1 1:20 ----
    s20 = 50 * MM
    dx, dy = 520 * MM, 80 * MM
    page.draw_rect(fitz.Rect(dx, dy, dx + 0.3 * s20, dy + 0.5 * s20), color=BLACK, width=0.4)
    for k in range(4):
        page.draw_circle(fitz.Point(dx + (0.05 + k * 0.066) * s20, dy + 0.45 * s20), 0.008 * s20, color=BLACK, fill=BLACK)
    text(520, 80 + 34, "DETAIL 1 - BEAM B1", 12)
    text(520, 80 + 40, "SCALE 1:20", 9)

    # ---- notes ----
    notes = ["GENERAL NOTES:", "1. ALL SLABS S1 200mm THICK UNLESS NOTED OTHERWISE.",
             "2. SLAB REINFORCEMENT T12@200 B1 & T1 BOTH WAYS.",
             "3. CONCRETE GRADE C32/40. COVER 30mm.",
             "4. DO NOT SCALE FROM THIS DRAWING."]
    for n, s in enumerate(notes):
        text(340, 330 + n * 6, s, 7)

    # ---- schedules drawn as tables ----
    text(340, 395, "WALL & COLUMN SCHEDULE", 9)
    table(340, 398, [22, 40, 26, 26], 7, [["MARK", "TYPE", "THK (mm)", "HEIGHT (mm)"],
                                          ["W1", "RC WALL", "200", "3000"],
                                          ["W2", "RC WALL", "200", "3000"],
                                          ["C1", "RC COLUMN 400x400", "-", "3000"]])
    text(500, 395, "BAR SCHEDULE", 9)
    table(500, 398, [18, 18, 18, 28, 30], 7, [["MARK", "DIA", "NO.", "LENGTH (mm)", "MEMBER"],
                                              ["01", "T16", "12", "3200", "C1 MAIN"],
                                              ["02", "T10", "48", "1100", "C1 LINKS"]])

    doc.save(out_path)
    doc.close()


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "dense_fixture.pdf"
    main(out)
    print(out)
