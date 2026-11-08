#!/usr/bin/env python3
"""
Vector PDF extractor for AI-assisted quantity takeoff.

Deterministic first stage of the PDF -> BOQ pipeline:
  * closed polygons (rectangles, quads, closed polylines, joined chains) in PDF points
  * text lines with positions (dimensions, notes, schedules, title block)
  * drawing-scale candidates ("SCALE 1:100 @ A1") and a paper-size reprint check
  * optional-content (OCG) layer names, which CAD exports often preserve
  * a rendered PNG per page with numbered polygon labels ("set-of-marks") so a
    vision model can refer to geometry by id instead of guessing coordinates

The LLM never measures anything: it labels polygons and reads text.
All arithmetic happens downstream in deterministic code.

Usage:
  python3 pdf_extractor.py drawing.pdf --out-dir /tmp/x [--dpi 110] [--max-pages 30]

Output: JSON printed between QTO_JSON_START / QTO_JSON_END markers.
"""

import argparse
import json
import math
import os
import re
import sys
from typing import Dict, List, Optional, Tuple

try:
    import pymupdf as fitz  # PyMuPDF >= 1.24
except ImportError:  # pragma: no cover
    import fitz  # type: ignore

PT_TO_MM = 25.4 / 72.0

# ISO 216 sheet sizes in mm (short side, long side)
PAPER_SIZES_MM = {
    "A0": (841, 1189),
    "A1": (594, 841),
    "A2": (420, 594),
    "A3": (297, 420),
    "A4": (210, 297),
}

SCALE_RE = re.compile(r"(?<![\d.])1\s*[:/]\s*(\d{1,4})(?![\d.])")
PAPER_RE = re.compile(r"(?:@|\bat\b|\bon\b)\s*(A[0-4])\b", re.IGNORECASE)

DEFAULT_MAX_POLYGONS = 200
DEFAULT_MAX_TEXT_LINES = 800
MIN_POLYGON_AREA_PT2 = 6.0      # drops hatch specks and glyph-like shapes
JOIN_TOL_PT = 0.75              # endpoint snapping tolerance for chain joining
MAX_IMAGE_LONG_SIDE_PX = 2400   # keep images usable by vision models


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _pt(p) -> Tuple[float, float]:
    return (float(p.x), float(p.y))


def _close(a: Tuple[float, float], b: Tuple[float, float], tol: float = JOIN_TOL_PT) -> bool:
    return abs(a[0] - b[0]) <= tol and abs(a[1] - b[1]) <= tol


def polygon_area(points: List[Tuple[float, float]]) -> float:
    """Shoelace formula (absolute area)."""
    n = len(points)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def polygon_perimeter(points: List[Tuple[float, float]]) -> float:
    n = len(points)
    return sum(math.dist(points[i], points[(i + 1) % n]) for i in range(n))


def polygon_centroid(points: List[Tuple[float, float]]) -> Tuple[float, float]:
    """Area centroid; falls back to vertex mean for degenerate shapes."""
    n = len(points)
    a = 0.0
    cx = cy = 0.0
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        cross = x1 * y2 - x2 * y1
        a += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    if abs(a) < 1e-9:
        return (sum(p[0] for p in points) / n, sum(p[1] for p in points) / n)
    a *= 0.5
    return (cx / (6 * a), cy / (6 * a))


def bbox_of(points: List[Tuple[float, float]]) -> List[float]:
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def remove_backtracks(points: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
    """
    Drop retraced vertices. Many CAD exporters stroke a segment as A->B->A, which
    would otherwise look like a closed zero-area loop and block chain joining.
    """
    out: List[Tuple[float, float]] = []
    for p in points:
        if out and _close(out[-1], p, 0.05):
            continue
        if len(out) >= 2 and _close(out[-2], p, 0.05):
            continue  # going back over the previous segment
        out.append(p)
    return out


def dedupe_vertices(points: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
    out: List[Tuple[float, float]] = []
    for p in points:
        if not out or not _close(out[-1], p, 0.05):
            out.append(p)
    if len(out) > 1 and _close(out[0], out[-1], JOIN_TOL_PT):
        out.pop()
    return out


# ---------------------------------------------------------------------------
# Polygon extraction from PDF vector paths
# ---------------------------------------------------------------------------

def _style_key(path: dict) -> str:
    color = path.get("color") or path.get("fill") or ()
    width = round(float(path.get("width") or 0), 2)
    return f"{tuple(round(c, 3) for c in color)}|{width}|{path.get('layer') or ''}"


def extract_polygons(page) -> Tuple[List[dict], Dict[str, float]]:
    """
    Return closed polygons and some stats.

    Closed shapes come from:
      * 're' (rectangle) and 'qu' (quad) items
      * line/curve chains inside one path that return to their start
      * open chains from different paths with the same style whose endpoints
        meet (CAD exports often split a polyline into several paths)
    """
    polygons: List[dict] = []
    open_chains: List[dict] = []
    stats = {"paths": 0, "open_segments": 0, "open_length_pt": 0.0}

    for path in page.get_drawings():
        stats["paths"] += 1
        layer = path.get("layer") or None
        stroke = path.get("color")
        fill = path.get("fill")
        style = _style_key(path)

        current: List[Tuple[float, float]] = []

        def flush_chain(closed_flag: bool):
            nonlocal current
            pts = remove_backtracks(current)
            current = []
            if len(pts) < 2:
                return
            if closed_flag or (len(pts) >= 4 and _close(pts[0], pts[-1])):
                verts = dedupe_vertices(pts)
                if len(verts) >= 3:
                    polygons.append({"points": verts, "layer": layer, "stroke": stroke,
                                     "fill": fill, "source": "path"})
            else:
                open_chains.append({"points": pts, "layer": layer, "stroke": stroke,
                                    "fill": fill, "style": style})

        for item in path.get("items", []):
            kind = item[0]
            if kind == "re":
                flush_chain(False)
                r = item[1]
                pts = [(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)]
                polygons.append({"points": pts, "layer": layer, "stroke": stroke,
                                 "fill": fill, "source": "rect"})
            elif kind == "qu":
                flush_chain(False)
                q = item[1]
                pts = [_pt(q.ul), _pt(q.ur), _pt(q.lr), _pt(q.ll)]
                polygons.append({"points": pts, "layer": layer, "stroke": stroke,
                                 "fill": fill, "source": "quad"})
            elif kind in ("l", "c"):
                start = _pt(item[1])
                end = _pt(item[-1])
                if current and not _close(current[-1], start):
                    flush_chain(False)
                if not current:
                    current.append(start)
                if kind == "c":
                    # approximate the bezier by its control polygon midpoints
                    c1, c2 = _pt(item[2]), _pt(item[3])
                    current.append(((start[0] + 3 * c1[0] + 3 * c2[0] + end[0]) / 8,
                                    (start[1] + 3 * c1[1] + 3 * c2[1] + end[1]) / 8))
                current.append(end)
        # a filled path is implicitly closed
        flush_chain(bool(path.get("closePath")) or (fill is not None and len(current) >= 3))

    # Greedy join of open chains with matching style
    joined = _join_open_chains(open_chains)
    for chain in joined:
        pts = chain["points"]
        if len(pts) >= 4 and _close(pts[0], pts[-1]):
            verts = dedupe_vertices(pts)
            if len(verts) >= 3:
                polygons.append({"points": verts, "layer": chain["layer"],
                                 "stroke": chain["stroke"], "fill": chain["fill"],
                                 "source": "joined"})
                continue
        stats["open_segments"] += len(pts) - 1
        stats["open_length_pt"] += sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))

    return polygons, stats


def _join_open_chains(chains: List[dict]) -> List[dict]:
    by_style: Dict[str, List[dict]] = {}
    for c in chains:
        by_style.setdefault(c["style"], []).append(c)

    result: List[dict] = []
    for group in by_style.values():
        pending = [dict(c, points=list(c["points"])) for c in group]
        if len(pending) > 4000:  # avoid quadratic blow-up on huge sheets
            result.extend(pending)
            continue
        while pending:
            chain = pending.pop()
            extended = True
            while extended and not (len(chain["points"]) >= 4 and _close(chain["points"][0], chain["points"][-1])):
                extended = False
                head, tail = chain["points"][0], chain["points"][-1]
                for i, other in enumerate(pending):
                    o = other["points"]
                    if _close(tail, o[0]):
                        chain["points"] += o[1:]
                    elif _close(tail, o[-1]):
                        chain["points"] += list(reversed(o))[1:]
                    elif _close(head, o[-1]):
                        chain["points"] = o[:-1] + chain["points"]
                    elif _close(head, o[0]):
                        chain["points"] = list(reversed(o))[:-1] + chain["points"]
                    else:
                        continue
                    pending.pop(i)
                    extended = True
                    break
            result.append(chain)
    return result


def finalize_polygons(raw: List[dict], page_rect, page_index: int,
                      max_polygons: int) -> Tuple[List[dict], int]:
    page_area = page_rect.width * page_rect.height
    seen = set()
    cleaned = []
    for poly in raw:
        pts = poly["points"]
        area = polygon_area(pts)
        if area < MIN_POLYGON_AREA_PT2 or area > 0.9 * page_area:
            continue
        bb = bbox_of(pts)
        key = (round(bb[0]), round(bb[1]), round(bb[2]), round(bb[3]), round(area))
        if key in seen:  # fill + stroke duplicates
            continue
        seen.add(key)
        cleaned.append((area, poly, bb))

    total = len(cleaned)
    cleaned.sort(key=lambda t: t[0], reverse=True)
    out = []
    for n, (area, poly, bb) in enumerate(cleaned[:max_polygons], start=1):
        pts = poly["points"]
        cx, cy = polygon_centroid(pts)
        out.append({
            "id": f"p{page_index + 1}-{n}",
            "label": str(n),
            "points": [[round(x, 2), round(y, 2)] for x, y in pts],
            "area_pt2": round(area, 3),
            "perimeter_pt": round(polygon_perimeter(pts), 3),
            "bbox": [round(v, 2) for v in bb],
            "centroid": [round(cx, 2), round(cy, 2)],
            "vertex_count": len(pts),
            "layer": poly.get("layer"),
            "filled": poly.get("fill") is not None,
            "source": poly.get("source"),
        })
    return out, total


# ---------------------------------------------------------------------------
# Text, scale and paper size
# ---------------------------------------------------------------------------

def extract_text_lines(page, max_lines: int) -> List[dict]:
    lines = []
    data = page.get_text("dict")
    for block in data.get("blocks", []):
        for line in block.get("lines", []):
            text = "".join(span.get("text", "") for span in line.get("spans", [])).strip()
            if not text:
                continue
            size = max((span.get("size", 0) for span in line.get("spans", [])), default=0)
            lines.append({
                "text": text,
                "bbox": [round(v, 1) for v in line.get("bbox", (0, 0, 0, 0))],
                "size": round(size, 1),
            })
    if len(lines) > max_lines:
        # keep the largest text first (titles, scales, schedule headers), then the rest
        lines.sort(key=lambda l: l["size"], reverse=True)
        lines = lines[:max_lines]
    return lines


def find_scale_candidates(lines: List[dict]) -> List[dict]:
    out = []
    for line in lines:
        text = line["text"]
        for m in SCALE_RE.finditer(text):
            ratio = int(m.group(1))
            if not 1 <= ratio <= 5000:
                continue
            paper = PAPER_RE.search(text)
            out.append({
                "text": text,
                "ratio": ratio,
                "stated_paper": paper.group(1).upper() if paper else None,
                "has_scale_word": "scale" in text.lower(),
                "bbox": line["bbox"],
            })
    # explicit "SCALE" mentions first
    out.sort(key=lambda c: (not c["has_scale_word"], c["ratio"]))
    return out


def detect_paper_size(width_pt: float, height_pt: float) -> Optional[str]:
    w_mm, h_mm = sorted((width_pt * PT_TO_MM, height_pt * PT_TO_MM))
    for name, (a, b) in PAPER_SIZES_MM.items():
        if abs(w_mm - a) / a < 0.03 and abs(h_mm - b) / b < 0.03:
            return name
    return None


# ---------------------------------------------------------------------------
# Rendering with numbered labels
# ---------------------------------------------------------------------------

def render_overlay(doc_path: str, page_index: int, polygons: List[dict], out_path: str,
                   dpi: int) -> Tuple[int, int, float]:
    """Render the page with polygon outlines and id labels drawn on top."""
    doc = fitz.open(doc_path)
    page = doc[page_index]
    rect = page.rect
    long_side_pt = max(rect.width, rect.height)
    zoom = dpi / 72.0
    if long_side_pt * zoom > MAX_IMAGE_LONG_SIDE_PX:
        zoom = MAX_IMAGE_LONG_SIDE_PX / long_side_pt
    px_per_pt = zoom
    font_pt = max(4.0, 13.0 / px_per_pt)  # ~13 px tall labels after rendering

    shape = page.new_shape()
    for poly in polygons:
        pts = [fitz.Point(x, y) for x, y in poly["points"]]
        if len(pts) >= 3:
            shape.draw_polyline(pts + [pts[0]])
    shape.finish(color=(0.85, 0.1, 0.1), width=max(0.3, 1.2 / px_per_pt), stroke_opacity=0.7)
    shape.commit(overlay=True)

    for poly in polygons:
        cx, cy = poly["centroid"]
        label = poly["label"]
        w = font_pt * 0.62 * len(label) + font_pt * 0.4
        h = font_pt * 1.2
        box = fitz.Rect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
        page.draw_rect(box, color=(0.85, 0.1, 0.1), fill=(1, 1, 1), width=0.3, overlay=True)
        page.insert_text(fitz.Point(box.x0 + font_pt * 0.2, box.y1 - font_pt * 0.3), label,
                         fontsize=font_pt, color=(0.85, 0.1, 0.1), overlay=True)

    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    pix.save(out_path)
    w, h = pix.width, pix.height
    doc.close()
    return w, h, px_per_pt


def render_plain(doc, page_index: int, out_path: str, max_side_px: int = 1600) -> Tuple[int, int, float]:
    """Plain render (no labels) for the client review UI."""
    page = doc[page_index]
    long_side_pt = max(page.rect.width, page.rect.height)
    zoom = max_side_px / long_side_pt
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    if out_path.lower().endswith((".jpg", ".jpeg")):
        pix.save(out_path, jpg_quality=70)
    else:
        pix.save(out_path)
    return pix.width, pix.height, zoom


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def analyse_pdf(path: str, out_dir: str, dpi: int, max_pages: int,
                max_polygons: int, max_text_lines: int) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    doc = fitz.open(path)
    result = {
        "file": os.path.basename(path),
        "page_count": doc.page_count,
        "pages_analysed": min(doc.page_count, max_pages),
        "pages": [],
        "warnings": [],
    }
    if doc.is_encrypted:
        result["warnings"].append("PDF is encrypted; cannot extract geometry.")
        return result
    if doc.page_count > max_pages:
        result["warnings"].append(
            f"Only the first {max_pages} of {doc.page_count} pages were analysed.")

    for i in range(min(doc.page_count, max_pages)):
        page = doc[i]
        rect = page.rect
        raw_polys, stats = extract_polygons(page)
        polygons, total = finalize_polygons(raw_polys, rect, i, max_polygons)
        lines = extract_text_lines(page, max_text_lines)
        text_chars = sum(len(l["text"]) for l in lines)

        # raster coverage -> scanned sheet detection
        image_cover = 0.0
        try:
            for info in page.get_image_info():
                bb = fitz.Rect(info["bbox"]) & rect
                image_cover += max(0.0, bb.width * bb.height)
        except Exception:
            pass
        image_cover_ratio = image_cover / max(1.0, rect.width * rect.height)
        is_vector = stats["paths"] >= 5 and image_cover_ratio < 0.8

        # optional content layers
        layers = sorted({p["layer"] for p in polygons if p.get("layer")})

        # scale + paper size
        scale_candidates = find_scale_candidates(lines)
        actual_paper = detect_paper_size(rect.width, rect.height)
        stated_paper = next((c["stated_paper"] for c in scale_candidates if c["stated_paper"]), None)
        print_factor = None
        if stated_paper and actual_paper and stated_paper != actual_paper:
            nominal_long = PAPER_SIZES_MM[stated_paper][1]
            actual_long = PAPER_SIZES_MM[actual_paper][1]
            print_factor = round(actual_long / nominal_long, 4)
            result["warnings"].append(
                f"Page {i + 1}: title block says {stated_paper} but the sheet is "
                f"{actual_paper}; printed scale adjusted by x{print_factor}.")

        overlay_path = os.path.join(out_dir, f"page_{i + 1}_labels.png")
        plain_path = os.path.join(out_dir, f"page_{i + 1}.jpg")
        img_w, img_h, px_per_pt = render_overlay(path, i, polygons, overlay_path, dpi)
        plain_w, plain_h, plain_px_per_pt = render_plain(doc, i, plain_path)

        if not is_vector:
            result["warnings"].append(
                f"Page {i + 1}: looks like a scanned/raster sheet; geometry cannot be measured.")

        result["pages"].append({
            "index": i,
            "page_number": i + 1,
            "width_pt": round(rect.width, 2),
            "height_pt": round(rect.height, 2),
            "rotation": page.rotation,
            "paper_size": actual_paper,
            "stated_paper": stated_paper,
            "print_scale_factor": print_factor,
            "is_vector": is_vector,
            "path_count": stats["paths"],
            "image_cover_ratio": round(image_cover_ratio, 3),
            "text_chars": text_chars,
            "layers": layers,
            "scale_candidates": scale_candidates[:10],
            "texts": lines,
            "polygons": polygons,
            "polygon_count_total": total,
            "polygons_truncated": total > len(polygons),
            "open_segments": stats["open_segments"],
            "open_length_pt": round(stats["open_length_pt"], 1),
            "image_path": overlay_path,
            "image_width_px": img_w,
            "image_height_px": img_h,
            "px_per_pt": round(px_per_pt, 5),
            "preview_path": plain_path,
            "preview_width_px": plain_w,
            "preview_height_px": plain_h,
            "preview_px_per_pt": round(plain_px_per_pt, 5),
        })

    doc.close()
    return result


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Vector PDF extractor for AI takeoff")
    parser.add_argument("input_file")
    parser.add_argument("--out-dir", required=True, help="Directory for rendered page images")
    parser.add_argument("--dpi", type=int, default=110)
    parser.add_argument("--max-pages", type=int, default=30)
    parser.add_argument("--max-polygons", type=int, default=DEFAULT_MAX_POLYGONS)
    parser.add_argument("--max-text-lines", type=int, default=DEFAULT_MAX_TEXT_LINES)
    args = parser.parse_args(argv)

    if not os.path.isfile(args.input_file):
        print(f"File not found: {args.input_file}", file=sys.stderr)
        return 2

    try:
        result = analyse_pdf(args.input_file, args.out_dir, args.dpi, args.max_pages,
                             args.max_polygons, args.max_text_lines)
    except Exception as exc:  # report a structured error instead of a stack trace
        print(f"PDF extraction failed: {exc}", file=sys.stderr)
        result = {"file": os.path.basename(args.input_file), "pages": [],
                  "warnings": [], "error": str(exc)}

    print("QTO_JSON_START", flush=True)
    print(json.dumps(result), flush=True)
    print("QTO_JSON_END", flush=True)
    return 0 if "error" not in result else 1


if __name__ == "__main__":
    sys.exit(main())
