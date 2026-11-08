#!/usr/bin/env python3
"""
Vector PDF extractor for AI-assisted quantity takeoff.

Deterministic first stage of the PDF -> BOQ pipeline. Built for real, dense
CAD/Revit sheets (several views per sheet, hatching, dimension chains, grids,
title blocks, notes and schedules):

  * sheet border and title block detected and excluded
  * drawing views found by clustering geometry; each view gets its own title
    and scale candidates ("GROUND FLOOR PLAN  SCALE 1:100", "SECTION A-A 1:50")
  * closed shapes from rectangles/quads/closed or filled paths, plus faces
    recovered from loose line work with shapely polygonize (walls drawn as two
    parallel lines with end caps, exploded outlines), per line style/layer so
    grid and dimension lines don't chop elements apart
  * hatch strokes detected (dense families of short parallel lines); faces
    containing hatch are flagged as `hatched` (cut concrete/walls)
  * optional-content (OCG) layer names used to drop annotation/dimension/grid/
    title/furniture geometry (keyword list reused from the DWG parser)
  * schedules/tables extracted as rows with PyMuPDF find_tables()
  * per-view tiles rendered at ~2 px/pt with numbered polygon labels so the
    vision model can read them, plus a plain sheet preview for context and UI

The LLM never measures anything: it labels polygons and reads text/tables.
All arithmetic happens downstream in deterministic code.

Usage:
  python3 pdf_extractor.py drawing.pdf --out-dir /tmp/x [--max-pages 30]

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

try:
    import shapely
    from shapely.geometry import LineString, Point, Polygon
    from shapely.ops import polygonize, unary_union
    from shapely.strtree import STRtree
    HAS_SHAPELY = True
except ImportError:  # pragma: no cover - shapely is in requirements.txt
    HAS_SHAPELY = False

# Reuse the DWG parser's layer exclusion keywords (single source of truth).
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
try:
    from dwg_parser.config import Config as _DwgConfig
    _DWG_EXCLUDED = list(_DwgConfig().excluded_layers)
except Exception:  # pragma: no cover
    _DWG_EXCLUDED = ["annotation", "dim", "dimension", "text", "label", "grid",
                     "axis", "border", "title", "legend", "viewport", "xref", "defpoints"]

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
VIEW_TITLE_RE = re.compile(
    r"\b(PLAN|SECTION|SECT\.?|DETAIL|DET\.?|ELEVATION|ELEV\.?|LAYOUT|ARRANGEMENT|"
    r"G\.?A\.?|FOUNDATION|ROOF|FLOOR|LEVEL|SCHEDULE|KEY\s*PLAN)\b",
    re.IGNORECASE,
)
TITLE_BLOCK_RE = re.compile(
    r"\b(DRAWING\s*(NO|NUMBER|TITLE)|DWG\s*NO|DRAWN(\s*BY)?|CHECKED(\s*BY)?|APPROVED|"
    r"PROJECT(\s*NO)?|CLIENT|REVISION|REV\.?|SHEET(\s*NO)?|DATE|DESIGNED|STATUS|JOB\s*NO)\b",
    re.IGNORECASE,
)

# Layer keywords never measured in a PDF takeoff. Structural outline words
# (outline/boundary/edge) and very generic tokens from the DWG list are kept
# out of this filter because PDF exports often put slab edges on such layers.
_PDF_KEEP = {"0", "cl", "outline", "boundary", "edge", "center", "formwork",
             "shutter", "fwk", "shuttering"}
LAYER_EXCLUDE_KEYWORDS = sorted(
    {k for k in _DWG_EXCLUDED if k not in _PDF_KEEP}
    | {"annot", "anno", "furn", "furniture", "sanit", "landsc", "planting",
       "revcloud", "rev-cloud", "north", "symbol", "tag", "hatch-patt"}
)

DEFAULT_MAX_POLYGONS = 600       # per sheet
DEFAULT_MAX_PER_VIEW = 120       # per view
DEFAULT_MAX_TEXT_LINES = 3000
MIN_POLYGON_AREA_PT2 = 6.0       # drops hatch specks and glyph-like shapes
MIN_POLYGON_WIDTH_PT = 0.8       # drops slivers from overlapping lines
SNAP_TOL_PT = 0.5                # endpoints closer than this are joined
MAX_SEGMENTS_PER_GROUP = 25000
TILE_ZOOM = 2.0                  # ~2 px per point for model tiles
MAX_TILE_SIDE_PT = 1000.0        # -> tiles up to ~2000 px
PREVIEW_LONG_SIDE_PX = 1600


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _pt(p) -> Tuple[float, float]:
    return (float(p.x), float(p.y))


def _close(a, b, tol: float = 0.75) -> bool:
    return abs(a[0] - b[0]) <= tol and abs(a[1] - b[1]) <= tol


def polygon_area(points) -> float:
    n = len(points)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def polygon_perimeter(points) -> float:
    n = len(points)
    return sum(math.dist(points[i], points[(i + 1) % n]) for i in range(n))


def polygon_centroid(points) -> Tuple[float, float]:
    n = len(points)
    a = cx = cy = 0.0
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


def bbox_of(points) -> List[float]:
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def bbox_contains(outer, inner, tol: float = 0.0) -> bool:
    return (inner[0] >= outer[0] - tol and inner[1] >= outer[1] - tol
            and inner[2] <= outer[2] + tol and inner[3] <= outer[3] + tol)


def point_in_bbox(pt, bb, tol: float = 0.0) -> bool:
    return bb[0] - tol <= pt[0] <= bb[2] + tol and bb[1] - tol <= pt[1] <= bb[3] + tol


def remove_backtracks(points):
    """Drop retraced vertices (CAD exporters often stroke A->B->A)."""
    out = []
    for p in points:
        if out and _close(out[-1], p, 0.05):
            continue
        if len(out) >= 2 and _close(out[-2], p, 0.05):
            continue
        out.append(p)
    return out


def dedupe_vertices(points):
    out = []
    for p in points:
        if not out or not _close(out[-1], p, 0.05):
            out.append(p)
    if len(out) > 1 and _close(out[0], out[-1]):
        out.pop()
    return out


def layer_excluded(layer: Optional[str]) -> bool:
    if not layer:
        return False
    tokens = [t for t in re.split(r"[^a-z0-9]+", layer.lower()) if t]
    joined = layer.lower()
    for kw in LAYER_EXCLUDE_KEYWORDS:
        if len(kw) <= 3:
            if kw in tokens:
                return True
        elif kw in joined:
            return True
    return False


# ---------------------------------------------------------------------------
# Vector paths -> closed shapes, loose segments, hatch strokes
# ---------------------------------------------------------------------------

def _style_key(path: dict) -> str:
    color = path.get("color") or path.get("fill") or ()
    width = round(float(path.get("width") or 0), 2)
    dashed = bool(path.get("dashes") and path.get("dashes") not in ("[] 0", "[] 0.0"))
    return f"{tuple(round(c, 2) for c in color)}|{width}|{int(dashed)}|{path.get('layer') or ''}"


def _angle(a, b) -> float:
    ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180.0
    return ang


def _is_hatch_family(segments, page_diag: float) -> bool:
    """Many short, parallel, disconnected strokes = hatch pattern."""
    if len(segments) < 6:
        return False
    lengths = [math.dist(a, b) for a, b in segments]
    if max(lengths) > page_diag * 0.08:
        return False
    angles = sorted(_angle(a, b) for a, b in segments)
    med = angles[len(angles) // 2]
    parallel = sum(1 for x in angles if min(abs(x - med), 180 - abs(x - med)) < 3.0)
    if parallel / len(segments) < 0.8:
        return False
    # disconnected: few endpoints shared
    ends = {}
    for a, b in segments:
        for p in (a, b):
            k = (round(p[0], 1), round(p[1], 1))
            ends[k] = ends.get(k, 0) + 1
    shared = sum(1 for v in ends.values() if v > 1)
    return shared < len(segments) * 0.3


def collect_geometry(page) -> Tuple[List[dict], Dict[str, dict], List[tuple], Dict[str, float]]:
    """
    Returns:
      closed:   closed polygons from rect/quad/closed/filled paths
      groups:   style key -> {"segments": [...], "layer": str|None}
      hatch:    hatch stroke segments [(a, b)]
      stats
    """
    closed: List[dict] = []
    groups: Dict[str, dict] = {}
    hatch: List[tuple] = []
    single_strokes: Dict[str, List[tuple]] = {}
    stats = {"paths": 0, "segments": 0, "hatch_segments": 0, "layer_excluded": 0}
    diag = math.hypot(page.rect.width, page.rect.height)

    for path in page.get_drawings():
        stats["paths"] += 1
        layer = path.get("layer") or None
        if layer_excluded(layer):
            stats["layer_excluded"] += 1
            continue
        fill = path.get("fill")
        style = _style_key(path)
        path_segments: List[tuple] = []
        chains: List[List[tuple]] = []
        current: List[tuple] = []

        def flush(closed_flag: bool):
            nonlocal current
            pts = remove_backtracks(current)
            current = []
            if len(pts) < 2:
                return
            if closed_flag or (len(pts) >= 4 and _close(pts[0], pts[-1])):
                verts = dedupe_vertices(pts)
                if len(verts) >= 3:
                    closed.append({"points": verts, "layer": layer, "fill": fill,
                                   "style": style, "source": "path"})
                    return
            chains.append(pts)

        for item in path.get("items", []):
            kind = item[0]
            if kind == "re":
                flush(False)
                r = item[1]
                closed.append({"points": [(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)],
                               "layer": layer, "fill": fill, "style": style, "source": "rect"})
            elif kind == "qu":
                flush(False)
                q = item[1]
                closed.append({"points": [_pt(q.ul), _pt(q.ur), _pt(q.lr), _pt(q.ll)],
                               "layer": layer, "fill": fill, "style": style, "source": "quad"})
            elif kind in ("l", "c"):
                start, end = _pt(item[1]), _pt(item[-1])
                if current and not _close(current[-1], start):
                    flush(False)
                if not current:
                    current.append(start)
                if kind == "c":
                    c1, c2 = _pt(item[2]), _pt(item[3])
                    current.append(((start[0] + 3 * c1[0] + 3 * c2[0] + end[0]) / 8,
                                    (start[1] + 3 * c1[1] + 3 * c2[1] + end[1]) / 8))
                current.append(end)
        flush(bool(path.get("closePath")) or (fill is not None and len(current) >= 3))

        for ch in chains:
            for i in range(len(ch) - 1):
                if not _close(ch[i], ch[i + 1], 0.01):
                    path_segments.append((ch[i], ch[i + 1]))

        if not path_segments:
            continue
        # hatch inside one path (many disconnected parallel strokes)
        if len(chains) >= 6 and _is_hatch_family(path_segments, diag):
            hatch.extend(path_segments)
            continue
        # single-stroke paths are judged as a family later
        if len(path_segments) == 1:
            single_strokes.setdefault(style, []).append(path_segments[0])
        g = groups.setdefault(style, {"segments": [], "layer": layer})
        g["segments"].extend(path_segments)

    # hatch made of one path per stroke: same style, short, parallel, disconnected
    for style, strokes in single_strokes.items():
        if len(strokes) >= 12 and _is_hatch_family(strokes, diag):
            stroke_set = set(strokes)
            g = groups.get(style)
            if g:
                g["segments"] = [s for s in g["segments"] if s not in stroke_set]
            hatch.extend(strokes)

    stats["segments"] = sum(len(g["segments"]) for g in groups.values())
    stats["hatch_segments"] = len(hatch)
    return closed, groups, hatch, stats


class _EndpointSnapper:
    """Snap points to the first-seen point within tolerance (keeps exact coords)."""

    def __init__(self, tol: float):
        self.tol = tol
        self.cells: Dict[Tuple[int, int], List[Tuple[float, float]]] = {}

    def snap(self, p):
        cx, cy = int(math.floor(p[0] / self.tol)), int(math.floor(p[1] / self.tol))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for q in self.cells.get((cx + dx, cy + dy), ()):
                    if abs(q[0] - p[0]) <= self.tol and abs(q[1] - p[1]) <= self.tol:
                        return q
        self.cells.setdefault((cx, cy), []).append(p)
        return p


def _is_lattice(segs) -> bool:
    """Grid/axis lines: few long lines each spanning most of the group's extent."""
    if len(segs) < 4:
        return False
    xs = [v for a, b in segs for v in (a[0], b[0])]
    ys = [v for a, b in segs for v in (a[1], b[1])]
    gw, gh = max(xs) - min(xs), max(ys) - min(ys)
    if gw <= 0 or gh <= 0:
        return False
    horiz, vert = [], []
    for a, b in segs:
        dx, dy = abs(a[0] - b[0]), abs(a[1] - b[1])
        if dy < 0.5 and dx >= 0.7 * gw:
            horiz.append((min(a[0], b[0]), max(a[0], b[0]), a[1]))
        elif dx < 0.5 and dy >= 0.7 * gh:
            vert.append((min(a[1], b[1]), max(a[1], b[1]), a[0]))
    if len(horiz) + len(vert) < 0.8 * len(segs):
        return False
    # grid lines cross each other mid-span; an outline's lines meet at their ends
    tol = 2.0
    crossings = sum(1 for hx0, hx1, hy in horiz for vy0, vy1, vx in vert
                    if hx0 + tol < vx < hx1 - tol and vy0 + tol < hy < vy1 - tol)
    return crossings >= 2


def polygonize_groups(groups: Dict[str, dict], closed: List[dict], warnings: List[str],
                      page_number: int) -> List[dict]:
    """Recover faces from loose line work, one style group at a time."""
    if not HAS_SHAPELY:
        return []
    faces: List[dict] = []
    closed_by_style: Dict[str, List[dict]] = {}
    for c in closed:
        closed_by_style.setdefault(c["style"], []).append(c)

    for style, g in groups.items():
        segs = g["segments"]
        if len(segs) < 3:
            continue
        if _is_lattice(segs):
            continue  # grid lines: cells are not building elements
        if len(segs) > MAX_SEGMENTS_PER_GROUP:
            warnings.append(f"Page {page_number}: a line group with {len(segs)} segments was too "
                            f"large to analyse for closed shapes; some outlines may be missing.")
            continue
        snapper = _EndpointSnapper(SNAP_TOL_PT)
        lines = []
        for a, b in segs:
            a2, b2 = snapper.snap(a), snapper.snap(b)
            if a2 != b2:
                lines.append(LineString([a2, b2]))
        # closed outlines of the same style close T-junctions with loose lines
        for c in closed_by_style.get(style, []):
            pts = [snapper.snap(q) for q in c["points"]]
            lines.append(LineString(list(pts) + [pts[0]]))
        try:
            net = unary_union(lines)
            for poly in polygonize(net):
                if poly.is_empty or poly.area < MIN_POLYGON_AREA_PT2:
                    continue
                ext = list(poly.exterior.coords)[:-1]
                faces.append({"points": [(float(x), float(y)) for x, y in ext],
                              "layer": g["layer"], "fill": None, "style": style,
                              "source": "face"})
        except Exception as exc:  # pragma: no cover - geometry edge cases
            warnings.append(f"Page {page_number}: line network could not be analysed ({exc}).")
    return faces


# ---------------------------------------------------------------------------
# Text, tables, scale, title block, views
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
            lines.append({"text": text, "bbox": [round(v, 1) for v in line.get("bbox", (0, 0, 0, 0))],
                          "size": round(size, 1)})
    return lines[:max_lines]


def find_scale_candidates(lines: List[dict]) -> List[dict]:
    out = []
    for line in lines:
        text = line["text"]
        for m in SCALE_RE.finditer(text):
            ratio = int(m.group(1))
            if not 1 <= ratio <= 5000:
                continue
            paper = PAPER_RE.search(text)
            out.append({"text": text, "ratio": ratio,
                        "stated_paper": paper.group(1).upper() if paper else None,
                        "has_scale_word": "scale" in text.lower(), "bbox": line["bbox"]})
    out.sort(key=lambda c: (not c["has_scale_word"], c["ratio"]))
    return out


def detect_paper_size(width_pt: float, height_pt: float) -> Optional[str]:
    w_mm, h_mm = sorted((width_pt * PT_TO_MM, height_pt * PT_TO_MM))
    for name, (a, b) in PAPER_SIZES_MM.items():
        if abs(w_mm - a) / a < 0.03 and abs(h_mm - b) / b < 0.03:
            return name
    return None


def extract_tables(page, max_rows: int = 200) -> List[dict]:
    tables = []
    try:
        found = page.find_tables()
    except Exception:
        return tables
    for i, t in enumerate(getattr(found, "tables", []) or []):
        try:
            rows = t.extract()
        except Exception:
            continue
        rows = [[(c or "").strip() for c in r] for r in rows if any((c or "").strip() for c in r)]
        if len(rows) < 2:
            continue
        # Grids and dimension lattices in a plan look like tables to find_tables().
        # A real schedule has a filled header row and mostly filled cells.
        ncols = max(len(r) for r in rows)
        cells = sum(len(r) for r in rows)
        filled = sum(1 for r in rows for c in r if c)
        header_filled = sum(1 for c in rows[0] if c)
        if ncols < 2 or filled / max(1, cells) < 0.6 or header_filled < max(2, int(0.6 * len(rows[0]))):
            continue
        if any("\n" in c for c in rows[0]):  # merged plan labels, not headers
            continue
        tables.append({"id": f"t{i + 1}", "bbox": [round(v, 1) for v in t.bbox],
                       "rows": rows[:max_rows], "truncated": len(rows) > max_rows})
    return tables


def detect_border(closed: List[dict], rect) -> List[List[float]]:
    """Large rectangles framing the sheet (drawing border / frame)."""
    page_area = rect.width * rect.height
    borders = []
    for c in closed:
        bb = bbox_of(c["points"])
        area = (bb[2] - bb[0]) * (bb[3] - bb[1])
        if area > 0.5 * page_area and c["source"] in ("rect", "path", "quad"):
            borders.append(bb)
    return borders


def detect_title_block(lines: List[dict], closed: List[dict], rect) -> Optional[List[float]]:
    """Smallest rectangle containing most title-block keywords (DRAWN, CHECKED, DWG NO...)."""
    hits = [l for l in lines if TITLE_BLOCK_RE.search(l["text"])]
    if len(hits) < 3:
        return None
    page_area = rect.width * rect.height
    best = None
    for c in closed:
        bb = bbox_of(c["points"])
        area = (bb[2] - bb[0]) * (bb[3] - bb[1])
        if area > 0.45 * page_area or area < 0.005 * page_area:
            continue
        inside = sum(1 for h in hits if bbox_contains(bb, h["bbox"], 1.0))
        if inside >= max(3, int(0.6 * len(hits))) and (best is None or area < best[1]):
            best = (bb, area)
    if best:
        return [round(v, 1) for v in best[0]]
    # no frame drawn: bounding box of the keyword cluster, padded
    xs0 = min(h["bbox"][0] for h in hits); ys0 = min(h["bbox"][1] for h in hits)
    xs1 = max(h["bbox"][2] for h in hits); ys1 = max(h["bbox"][3] for h in hits)
    if (xs1 - xs0) * (ys1 - ys0) < 0.3 * page_area:
        pad = 6.0
        return [round(xs0 - pad, 1), round(ys0 - pad, 1), round(xs1 + pad, 1), round(ys1 + pad, 1)]
    return None


def cluster_views(rect, items: List[List[float]], exclusions: List[List[float]]) -> List[List[float]]:
    """
    Group drawing content into views with an occupancy grid: mark cells covered by
    geometry, dilate to bridge small gaps, take connected components.
    """
    if not items:
        return []
    cell = max(rect.width, rect.height) / 120.0
    nx, ny = int(rect.width / cell) + 1, int(rect.height / cell) + 1
    occ = [[False] * nx for _ in range(ny)]
    for bb in items:
        if any(bbox_contains(ex, bb, 1.0) for ex in exclusions):
            continue
        x0, y0 = max(0, int(bb[0] / cell)), max(0, int(bb[1] / cell))
        x1, y1 = min(nx - 1, int(bb[2] / cell)), min(ny - 1, int(bb[3] / cell))
        for y in range(y0, y1 + 1):
            row = occ[y]
            for x in range(x0, x1 + 1):
                row[x] = True
    # dilate by 1 cell
    dil = [[False] * nx for _ in range(ny)]
    for y in range(ny):
        for x in range(nx):
            if occ[y][x]:
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < ny and 0 <= xx < nx:
                            dil[yy][xx] = True
    seen = [[False] * nx for _ in range(ny)]
    regions = []
    for y in range(ny):
        for x in range(nx):
            if not dil[y][x] or seen[y][x]:
                continue
            stack = [(y, x)]
            seen[y][x] = True
            minx = maxx = x
            miny = maxy = y
            count = 0
            while stack:
                cy, cx = stack.pop()
                count += 1
                minx, maxx = min(minx, cx), max(maxx, cx)
                miny, maxy = min(miny, cy), max(maxy, cy)
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = cy + dy, cx + dx
                    if 0 <= yy < ny and 0 <= xx < nx and dil[yy][xx] and not seen[yy][xx]:
                        seen[yy][xx] = True
                        stack.append((yy, xx))
            if count >= 9:  # ignore specks
                regions.append([minx * cell, miny * cell, (maxx + 1) * cell, (maxy + 1) * cell])
    return regions


def assign_view_metadata(views: List[dict], lines: List[dict], rect) -> None:
    """Attach title and scale text near each view (inside or just below/above)."""
    margin = max(rect.width, rect.height) / 40.0
    for v in views:
        bb = v["bbox"]
        near = [l for l in lines if point_in_bbox(((l["bbox"][0] + l["bbox"][2]) / 2,
                                                    (l["bbox"][1] + l["bbox"][3]) / 2), bb, margin)]
        # titles/scales are often written a little above or below the view
        band = [l for l in lines
                if l["bbox"][2] >= bb[0] and l["bbox"][0] <= bb[2]
                and (bb[1] - 3 * margin) <= l["bbox"][1] <= (bb[3] + 3 * margin)]
        near = near + [l for l in band if l not in near]
        titles = [l for l in near if VIEW_TITLE_RE.search(l["text"]) and not TITLE_BLOCK_RE.search(l["text"])]
        titles.sort(key=lambda l: (-l["size"], l["bbox"][1]))
        v["title"] = titles[0]["text"] if titles else None
        v["scale_candidates"] = find_scale_candidates(near)[:5]
        t = (v["title"] or "").lower()
        if "section" in t or "sect" in t:
            v["kind_hint"] = "section"
        elif "detail" in t or "det." in t:
            v["kind_hint"] = "detail"
        elif "elevation" in t or "elev" in t:
            v["kind_hint"] = "elevation"
        elif "schedule" in t:
            v["kind_hint"] = "schedule"
        elif t:
            v["kind_hint"] = "plan"
        else:
            v["kind_hint"] = None


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

def _label_position(poly: dict, w: float, h: float, placed) -> Tuple[float, float]:
    """Centroid, or the nearest free spot inside the outline if the centroid is taken."""
    cx, cy = poly["centroid"]

    def free(x, y):
        r = fitz.Rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2)
        return not any(r.intersects(p) for p in placed)

    if free(cx, cy):
        return cx, cy
    if HAS_SHAPELY:
        shp = Polygon(poly["points"])
        if not shp.is_valid:
            shp = shp.buffer(0)
        step = h * 1.3
        for ring in range(1, 12):
            for k in range(8 * ring):
                ang = 2 * math.pi * k / (8 * ring)
                x, y = cx + math.cos(ang) * step * ring, cy + math.sin(ang) * step * ring
                if shp.contains(Point(x, y)) and free(x, y):
                    return x, y
    return cx, cy


def render_tiles(doc_path: str, page_index: int, polygons: List[dict], views: List[dict],
                 out_dir: str) -> None:
    """Draw numbered outlines once, then render each view as one or more tiles."""
    doc = fitz.open(doc_path)
    page = doc[page_index]
    font_pt = 13.0 / TILE_ZOOM
    shape = page.new_shape()
    for poly in polygons:
        pts = [fitz.Point(x, y) for x, y in poly["points"]]
        if len(pts) >= 3:
            shape.draw_polyline(pts + [pts[0]])
    shape.finish(color=(0.85, 0.1, 0.1), width=max(0.3, 1.0 / TILE_ZOOM), stroke_opacity=0.75)
    shape.commit(overlay=True)
    placed: List[fitz.Rect] = []
    for poly in sorted(polygons, key=lambda q: q["area_pt2"]):
        label = poly["label"]
        w = font_pt * 0.62 * len(label) + font_pt * 0.4
        h = font_pt * 1.2
        cx, cy = _label_position(poly, w, h, placed)
        poly["label_pos"] = [round(cx, 2), round(cy, 2)]
        box = fitz.Rect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
        placed.append(box)
        page.draw_rect(box, color=(0.85, 0.1, 0.1), fill=(1, 1, 1), width=0.3, overlay=True)
        page.insert_text(fitz.Point(box.x0 + font_pt * 0.2, box.y1 - font_pt * 0.3), label,
                         fontsize=font_pt, color=(0.85, 0.1, 0.1), overlay=True)

    for v in views:
        x0, y0, x1, y1 = v["bbox"]
        nxt = max(1, math.ceil((x1 - x0) / MAX_TILE_SIDE_PT))
        nyt = max(1, math.ceil((y1 - y0) / MAX_TILE_SIDE_PT))
        tw, th = (x1 - x0) / nxt, (y1 - y0) / nyt
        overlap = 20.0
        tiles = []
        for j in range(nyt):
            for i in range(nxt):
                clip = fitz.Rect(max(page.rect.x0, x0 + i * tw - overlap), max(page.rect.y0, y0 + j * th - overlap),
                                 min(page.rect.x1, x0 + (i + 1) * tw + overlap),
                                 min(page.rect.y1, y0 + (j + 1) * th + overlap))
                path = os.path.join(out_dir, f"page_{page_index + 1}_{v['id']}_{j}_{i}.png")
                pix = page.get_pixmap(matrix=fitz.Matrix(TILE_ZOOM, TILE_ZOOM), clip=clip, alpha=False)
                pix.save(path)
                tiles.append({"path": path, "clip": [round(clip.x0, 1), round(clip.y0, 1),
                                                     round(clip.x1, 1), round(clip.y1, 1)],
                              "width_px": pix.width, "height_px": pix.height})
        v["tiles"] = tiles
    doc.close()


def render_preview(doc, page_index: int, out_path: str) -> Tuple[int, int, float]:
    page = doc[page_index]
    zoom = PREVIEW_LONG_SIDE_PX / max(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    if out_path.lower().endswith((".jpg", ".jpeg")):
        pix.save(out_path, jpg_quality=70)
    else:
        pix.save(out_path)
    return pix.width, pix.height, zoom


# ---------------------------------------------------------------------------
# Page analysis
# ---------------------------------------------------------------------------

def analyse_page(path: str, doc, i: int, out_dir: str, max_polygons: int, max_per_view: int,
                 max_text_lines: int, warnings: List[str]) -> dict:
    page = doc[i]
    rect = page.rect
    page_area = rect.width * rect.height
    page_number = i + 1

    closed, groups, hatch, stats = collect_geometry(page)
    faces = polygonize_groups(groups, closed, warnings, page_number)
    lines = extract_text_lines(page, max_text_lines)
    tables = extract_tables(page)

    # scanned sheet detection
    image_cover = 0.0
    try:
        for info in page.get_image_info():
            bb = fitz.Rect(info["bbox"]) & rect
            image_cover += max(0.0, bb.width * bb.height)
    except Exception:
        pass
    image_cover_ratio = image_cover / max(1.0, page_area)
    is_vector = stats["paths"] >= 5 and image_cover_ratio < 0.8

    borders = detect_border(closed, rect)
    title_block = detect_title_block(lines, closed, rect)
    exclusions = ([title_block] if title_block else []) + [t["bbox"] for t in tables]

    # candidate polygons: closed shapes + recovered faces, cleaned
    seen = set()
    candidates = []
    for poly in closed + faces:
        pts = poly["points"]
        area = polygon_area(pts)
        if area < MIN_POLYGON_AREA_PT2 or area > 0.5 * page_area:
            continue
        per = polygon_perimeter(pts)
        if per > 0 and (2 * area / per) < MIN_POLYGON_WIDTH_PT:
            continue
        bb = bbox_of(pts)
        if any(bbox_contains(ex, bb, 1.0) for ex in exclusions):
            continue
        key = (round(bb[0]), round(bb[1]), round(bb[2]), round(bb[3]), round(area))
        if key in seen:
            continue
        seen.add(key)
        candidates.append({"poly": poly, "area": area, "bbox": bb, "perimeter": per,
                           "centroid": polygon_centroid(pts)})

    # hatched flag via spatial index of hatch stroke midpoints
    if HAS_SHAPELY and hatch and candidates:
        mids = [Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in hatch]
        tree = STRtree(mids)
        # each hatch stroke belongs to the smallest shape containing it
        owner: Dict[int, int] = {}
        for ci, c in enumerate(candidates):
            sp = Polygon(c["poly"]["points"])
            if not sp.is_valid:
                sp = sp.buffer(0)
            for hi in tree.query(sp, predicate="contains"):
                hi = int(hi)
                if hi not in owner or candidates[owner[hi]]["area"] > c["area"]:
                    owner[hi] = ci
        counts: Dict[int, int] = {}
        for ci in owner.values():
            counts[ci] = counts.get(ci, 0) + 1
        for ci, c in enumerate(candidates):
            c["hatched"] = counts.get(ci, 0) >= 3
    # views from all drawing content (segments + candidate polygons)
    items = [c["bbox"] for c in candidates]
    for g in groups.values():
        for a, b in g["segments"]:
            items.append([min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])])
    items = [bb for bb in items
             if not any(bbox_contains(bd, bb, 0) and (bb[2] - bb[0]) * (bb[3] - bb[1]) > 0.5 * page_area
                        for bd in borders)]
    # border lines themselves span the sheet; drop very long thin items
    items = [bb for bb in items if not ((bb[2] - bb[0]) > 0.85 * rect.width or (bb[3] - bb[1]) > 0.85 * rect.height)]
    regions = cluster_views(rect, items, exclusions)
    views = []
    for n, bb in enumerate(sorted(regions, key=lambda r: (round(r[1] / 50), r[0])), start=1):
        views.append({"id": f"v{n}", "bbox": [round(max(rect.x0, bb[0]), 1), round(max(rect.y0, bb[1]), 1),
                                              round(min(rect.x1, bb[2]), 1), round(min(rect.y1, bb[3]), 1)]})
    if not views and candidates:
        views = [{"id": "v1", "bbox": [0, 0, round(rect.width, 1), round(rect.height, 1)]}]
    assign_view_metadata(views, lines, rect)

    # assign candidates to views and cap per view (largest first)
    def view_of(pt):
        best = None
        for v in views:
            if point_in_bbox(pt, v["bbox"]):
                a = (v["bbox"][2] - v["bbox"][0]) * (v["bbox"][3] - v["bbox"][1])
                if best is None or a < best[1]:
                    best = (v["id"], a)
        return best[0] if best else None

    by_view: Dict[str, List[dict]] = {}
    for c in candidates:
        vid = view_of(c["centroid"])
        if vid is None:
            continue
        # a shape covering most of its view is a viewport frame, not an element
        vb = next(v["bbox"] for v in views if v["id"] == vid)
        if c["area"] > 0.85 * (vb[2] - vb[0]) * (vb[3] - vb[1]) and c["poly"].get("fill") is None:
            continue
        by_view.setdefault(vid, []).append(c)
    kept = []
    total_candidates = sum(len(v) for v in by_view.values())
    for vid, cs in by_view.items():
        cs.sort(key=lambda c: c["area"], reverse=True)
        for c in cs[:max_per_view]:
            c["view_id"] = vid
            kept.append(c)
    kept.sort(key=lambda c: c["area"], reverse=True)
    kept = kept[:max_polygons]

    polygons = []
    for n, c in enumerate(kept, start=1):
        pts = c["poly"]["points"]
        polygons.append({
            "id": f"p{page_number}-{n}",
            "label": str(n),
            "points": [[round(x, 2), round(y, 2)] for x, y in pts],
            "area_pt2": round(c["area"], 3),
            "perimeter_pt": round(c["perimeter"], 3),
            "bbox": [round(v, 2) for v in c["bbox"]],
            "centroid": [round(c["centroid"][0], 2), round(c["centroid"][1], 2)],
            "vertex_count": len(pts),
            "layer": c["poly"].get("layer"),
            "filled": c["poly"].get("fill") is not None,
            "hatched": bool(c.get("hatched")),
            "source": c["poly"].get("source"),
            "view_id": c["view_id"],
        })
    for v in views:
        v["polygon_count"] = sum(1 for p in polygons if p["view_id"] == v["id"])

    # text: tag with view (or title block / table / sheet notes)
    for l in lines:
        c = ((l["bbox"][0] + l["bbox"][2]) / 2, (l["bbox"][1] + l["bbox"][3]) / 2)
        if title_block and point_in_bbox(c, title_block):
            l["region"] = "title_block"
        elif any(point_in_bbox(c, t["bbox"]) for t in tables):
            l["region"] = "table"
        else:
            vid = view_of(c)
            l["region"] = vid or "sheet"

    # scale + paper size
    scale_candidates = find_scale_candidates(lines)
    actual_paper = detect_paper_size(rect.width, rect.height)
    stated_paper = next((c["stated_paper"] for c in scale_candidates if c["stated_paper"]), None)
    print_factor = None
    if stated_paper and actual_paper and stated_paper != actual_paper:
        print_factor = round(PAPER_SIZES_MM[actual_paper][1] / PAPER_SIZES_MM[stated_paper][1], 4)
        warnings.append(f"Page {page_number}: title block says {stated_paper} but the sheet is "
                        f"{actual_paper}; printed scale adjusted by x{print_factor}.")
    if not is_vector:
        warnings.append(f"Page {page_number}: looks like a scanned/raster sheet; geometry cannot be measured.")
    if total_candidates > len(polygons):
        warnings.append(f"Page {page_number}: {total_candidates - len(polygons)} smaller shapes were not "
                        f"outlined (limit {max_per_view} per view).")

    preview_path = os.path.join(out_dir, f"page_{page_number}.jpg")
    pw, ph, ppp = render_preview(doc, i, preview_path)
    if views and polygons is not None:
        render_tiles(path, i, polygons, views, out_dir)

    return {
        "index": i,
        "page_number": page_number,
        "width_pt": round(rect.width, 2),
        "height_pt": round(rect.height, 2),
        "rotation": page.rotation,
        "paper_size": actual_paper,
        "stated_paper": stated_paper,
        "print_scale_factor": print_factor,
        "is_vector": is_vector,
        "path_count": stats["paths"],
        "segment_count": stats["segments"],
        "hatch_segment_count": stats["hatch_segments"],
        "layer_excluded_paths": stats["layer_excluded"],
        "image_cover_ratio": round(image_cover_ratio, 3),
        "text_chars": sum(len(l["text"]) for l in lines),
        "layers": sorted({p["layer"] for p in polygons if p.get("layer")}),
        "scale_candidates": scale_candidates[:10],
        "title_block": title_block,
        "views": views,
        "tables": tables,
        "texts": lines,
        "polygons": polygons,
        "polygon_count_total": total_candidates,
        "polygons_truncated": total_candidates > len(polygons),
        "preview_path": preview_path,
        "preview_width_px": pw,
        "preview_height_px": ph,
        "preview_px_per_pt": round(ppp, 5),
        "tile_px_per_pt": TILE_ZOOM,
    }


def analyse_pdf(path: str, out_dir: str, max_pages: int, max_polygons: int,
                max_per_view: int, max_text_lines: int) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    doc = fitz.open(path)
    result = {"file": os.path.basename(path), "page_count": doc.page_count,
              "pages_analysed": min(doc.page_count, max_pages), "pages": [], "warnings": []}
    if doc.is_encrypted:
        result["warnings"].append("PDF is encrypted; cannot extract geometry.")
        return result
    if doc.page_count > max_pages:
        result["warnings"].append(f"Only the first {max_pages} of {doc.page_count} pages were analysed.")
    if not HAS_SHAPELY:
        result["warnings"].append("shapely is not installed; loose line work is not turned into shapes.")
    for i in range(min(doc.page_count, max_pages)):
        result["pages"].append(analyse_page(path, doc, i, out_dir, max_polygons, max_per_view,
                                            max_text_lines, result["warnings"]))
    doc.close()
    return result


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Vector PDF extractor for AI takeoff")
    parser.add_argument("input_file")
    parser.add_argument("--out-dir", required=True, help="Directory for rendered images")
    parser.add_argument("--max-pages", type=int, default=30)
    parser.add_argument("--max-polygons", type=int, default=DEFAULT_MAX_POLYGONS)
    parser.add_argument("--max-per-view", type=int, default=DEFAULT_MAX_PER_VIEW)
    parser.add_argument("--max-text-lines", type=int, default=DEFAULT_MAX_TEXT_LINES)
    args = parser.parse_args(argv)

    if not os.path.isfile(args.input_file):
        print(f"File not found: {args.input_file}", file=sys.stderr)
        return 2
    try:
        result = analyse_pdf(args.input_file, args.out_dir, args.max_pages, args.max_polygons,
                             args.max_per_view, args.max_text_lines)
    except Exception as exc:
        print(f"PDF extraction failed: {exc}", file=sys.stderr)
        result = {"file": os.path.basename(args.input_file), "pages": [], "warnings": [], "error": str(exc)}

    print("QTO_JSON_START", flush=True)
    print(json.dumps(result), flush=True)
    print("QTO_JSON_END", flush=True)
    return 0 if "error" not in result else 1


if __name__ == "__main__":
    sys.exit(main())
