#!/usr/bin/env python3
"""
Draw a computed takeoff over its PDF sheet for the AI review pass.

Usage: review_overlay.py <pdf> <page_index> <spec.json> <out.jpg>

spec.json: {"clip": [x0, y0, x1, y1] | null,
            "items": [{"points": [[x, y], ...], "kind": "shape"|"line",
                       "color": [r, g, b], "label": "12 slab S1"}],
            "long_side": 2000, "quality": 75, "outline_only": false}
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
    if page.rotation:  # same coordinate space as the extractor (see pdf_extractor.open_pdf)
        try:
            page.remove_rotation()
        except Exception:  # pragma: no cover
            pass
    clip = spec.get("clip")
    rect = fitz.Rect(clip) & page.rect if clip else page.rect
    zoom = float(spec.get("long_side") or LONG_SIDE_PX) / max(rect.width, rect.height)
    font = 13.0 / zoom  # ~13 px labels in the output image, readable at any sheet size
    shape = page.new_shape()
    labels = []
    for item in spec.get("items", []):
        pts = [fitz.Point(p[0], p[1]) for p in item.get("points", [])]
        if len(pts) < 2:
            continue
        color = tuple(item.get("color", [1, 0, 0]))
        if item.get("kind") == "line":
            shape.draw_polyline(pts)
            shape.finish(color=color, width=2.5 / zoom * 2, stroke_opacity=0.9)
        else:
            shape.draw_polyline(pts + [pts[0]])
            shape.finish(color=color, fill=color, width=1.5 / zoom * 2, stroke_opacity=0.9,
                         fill_opacity=0 if spec.get("outline_only") else 0.25)
        label = item.get("label")
        if label:
            xs = [p.x for p in pts]
            ys = [p.y for p in pts]
            labels.append((fitz.Point(sum(xs) / len(xs), sum(ys) / len(ys)), str(label)[:40], color))
    # stack labels that land on the same spot (a pad and its column share a centre)
    taken = []
    stacked = []
    for at, text, color in labels:
        w = font * 0.55 * len(text)
        r = fitz.Rect(at.x, at.y - font, at.x + w, at.y + font * 0.25)
        while any(r.intersects(t) for t in taken):
            r = r + (0, font * 1.3, 0, font * 1.3)
        taken.append(r)
        stacked.append((fitz.Point(r.x0, r.y1 - font * 0.25), text, color))
    labels = stacked
    # white boxes behind the ids so they stay readable over hatching
    for at, text, color in labels:
        w = font * 0.55 * len(text)
        shape.draw_rect(fitz.Rect(at.x, at.y - font, at.x + w, at.y + font * 0.25))
    if labels:
        shape.finish(color=None, fill=(1, 1, 1), fill_opacity=0.8)
    for at, text, color in labels:
        shape.insert_text(at, text, fontsize=font, color=color)
    shape.commit(overlay=True)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=rect, alpha=False)
    pix.save(out_path, jpg_quality=int(spec.get("quality") or 75))
    doc.close()
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 5:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]))
