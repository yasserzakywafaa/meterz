#!/usr/bin/env python3
"""
Draw a computed takeoff over its PDF sheet for the AI review pass.

Usage: review_overlay.py <pdf> <page_index> <spec.json> <out.jpg>

spec.json: {"clip": [x0, y0, x1, y1] | null,
            "items": [{"points": [[x, y], ...], "kind": "shape"|"line",
                       "color": [r, g, b], "label": "12 slab S1"}]}
Coordinates are PDF points (origin top-left), as in pdf_extractor.py output.
"""

import json
import sys

try:
    import pymupdf as fitz
except ImportError:  # pragma: no cover
    import fitz  # type: ignore

LONG_SIDE_PX = 2000


def main(pdf_path: str, page_index: int, spec_path: str, out_path: str) -> int:
    with open(spec_path, encoding="utf-8") as fh:
        spec = json.load(fh)
    doc = fitz.open(pdf_path)
    page = doc[page_index]
    for item in spec.get("items", []):
        pts = [fitz.Point(p[0], p[1]) for p in item.get("points", [])]
        if len(pts) < 2:
            continue
        color = tuple(item.get("color", [1, 0, 0]))
        if item.get("kind") == "line":
            page.draw_polyline(pts, color=color, width=2.5, stroke_opacity=0.9)
        else:
            page.draw_polyline(pts + [pts[0]], color=color, fill=color, width=1.2, fill_opacity=0.25, stroke_opacity=0.9)
        label = item.get("label")
        if label:
            xs = [p.x for p in pts]
            ys = [p.y for p in pts]
            at = fitz.Point(sum(xs) / len(xs), sum(ys) / len(ys))
            page.insert_text(at, str(label)[:40], fontsize=6, color=color)
    clip = spec.get("clip")
    rect = fitz.Rect(clip) & page.rect if clip else page.rect
    zoom = LONG_SIDE_PX / max(rect.width, rect.height)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=rect, alpha=False)
    pix.save(out_path, jpg_quality=75)
    doc.close()
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 5:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]))
