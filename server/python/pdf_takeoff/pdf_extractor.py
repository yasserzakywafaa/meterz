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

import rebar_reader
from notation import MARK_RE, clean_mark  # noqa: E402
from page_text import keep_shx, text_lines, write_shx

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

# Metric ratio "1:100" / "1 : 50". The slash form "1/100" (French, Spanish...)
# is accepted only for n >= 10 so inch fractions like 1/4 are not read as 1:4.
SCALE_RE = re.compile(r"(?<![\d./])1\s*:\s*(\d{1,4})(?![\d.])")
SCALE_SLASH_RE = re.compile(r"(?<![\d./])(?<!\d\s)1\s*/\s*(\d{2,4})(?![\d.\"'”″/])")
# Imperial: 1/8" = 1'-0", 3/16"=1'0", 1 1/2" = 1'-0", 1" = 20' (engineering),
# 1" = 10'-0". Inches on paper = feet(+inches) real.
_INCH = r"(?:\"|''|”|″|\s*in\.?|\s*inch(?:es)?)"
_FOOT = r"(?:'|’|′|\s*ft\.?|\s*feet|\s*foot)"
IMPERIAL_SCALE_RE = re.compile(
    r"(?<![\d/])(\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:\.\d+)?)\s*" + _INCH +
    r"\s*=\s*(\d+(?:\.\d+)?)\s*" + _FOOT + r"(?:\s*-?\s*(\d+(?:\s+\d+/\d+|/\d+)?)\s*" + _INCH + r")?",
    re.IGNORECASE,
)
NTS_RE = re.compile(r"\b(N\.?T\.?S\.?|NOT\s+TO\s+SCALE)\b", re.IGNORECASE)


def _fraction(text: str) -> float:
    """'1 1/2' -> 1.5, '3/16' -> 0.1875, '2' -> 2.0."""
    total = 0.0
    for part in text.split():
        if "/" in part:
            a, b = part.split("/", 1)
            total += float(a) / float(b) if float(b) else 0.0
        else:
            total += float(part)
    return total


def parse_scales(text: str) -> List[dict]:
    """All drawing scales written in a text line: metric and imperial."""
    t = text.replace("⁄", "/")
    found = []
    taken = []
    for m in IMPERIAL_SCALE_RE.finditer(t):
        paper_in = _fraction(re.sub(r"\s*/\s*", "/", m.group(1)))
        real_in = float(m.group(2)) * 12.0 + (_fraction(m.group(3)) if m.group(3) else 0.0)
        if paper_in <= 0 or real_in <= 0:
            continue
        ratio = real_in / paper_in
        if 1 <= ratio <= 20000:
            found.append({"ratio": round(ratio, 3), "system": "imperial", "match": m.group(0).strip()})
            taken.append(m.span())
    stripped = t
    for a, b in reversed(taken):
        stripped = stripped[:a] + " " * (b - a) + stripped[b:]
    for rx in (SCALE_RE, SCALE_SLASH_RE):
        for m in rx.finditer(stripped):
            ratio = int(m.group(1))
            if 1 <= ratio <= 5000:
                found.append({"ratio": ratio, "system": "metric", "match": m.group(0).strip()})
    return found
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
DEFAULT_MAX_PER_VIEW = 200       # per view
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
    # Exploded dashed lines are short parallel strokes too, but collinear: many
    # strokes share one line. Hatch strokes each sit on their own line.
    th = math.radians(med)
    offsets = {round((-math.sin(th) * (a[0] + b[0]) + math.cos(th) * (a[1] + b[1])) / 2.0 / 0.5)
               for a, b in segments}
    if len(offsets) < 0.5 * len(segments):
        return False
    # disconnected: few endpoints shared
    ends = {}
    for a, b in segments:
        for p in (a, b):
            k = (round(p[0], 1), round(p[1], 1))
            ends[k] = ends.get(k, 0) + 1
    shared = sum(1 for v in ends.values() if v > 1)
    return shared < len(segments) * 0.3


def collect_geometry(page, drawings: Optional[list] = None) -> Tuple[List[dict], Dict[str, dict], List[tuple], Dict[str, float]]:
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

    for path in (drawings if drawings is not None else page.get_drawings()):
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


RUN_MAX_GAP_PT = 12.0            # gap between dashes still treated as one line
RUN_MIN_LENGTH_PT = 25.0
MAX_RUNS_PER_VIEW = 80


def find_line_runs(groups: Dict[str, dict]) -> List[dict]:
    """
    Join collinear pieces of the same style into runs. Dashed or dash-dot
    lines (hidden beams under a slab, strip footings under walls, grids) are
    exported as many short strokes; a run with several gaps is a dashed line.
    """
    buckets: Dict[tuple, List[tuple]] = {}
    for style, g in groups.items():
        for a, b in g["segments"]:
            L = math.dist(a, b)
            if L < 0.3:
                continue
            ang = _angle(a, b)
            th = math.radians(ang)
            ux, uy = math.cos(th), math.sin(th)
            off = -uy * a[0] + ux * a[1]
            t0, t1 = sorted((ux * a[0] + uy * a[1], ux * b[0] + uy * b[1]))
            key = (style, round(ang * 2) % 360, round(off / 0.5))
            buckets.setdefault(key, []).append((t0, t1, off, g["layer"]))
    runs = []
    for (style, angk, _), pieces in buckets.items():
        pieces.sort()
        cur = None
        for t0, t1, off, layer in pieces:
            if cur and t0 - cur["t1"] <= RUN_MAX_GAP_PT:
                if t0 > cur["t1"] + 0.3:
                    cur["gaps"] += 1
                cur["t1"] = max(cur["t1"], t1)
                cur["n"] += 1
                cur["offs"].append(off)
            else:
                if cur:
                    runs.append(cur)
                cur = {"style": style, "ang": angk / 2.0, "t0": t0, "t1": t1, "n": 1, "gaps": 0,
                       "offs": [off], "layer": layer}
        if cur:
            runs.append(cur)
    out = []
    for r in runs:
        length = r["t1"] - r["t0"]
        if r["gaps"] < 2 or r["n"] < 3 or length < RUN_MIN_LENGTH_PT:
            continue
        th = math.radians(r["ang"])
        ux, uy = math.cos(th), math.sin(th)
        off = sum(r["offs"]) / len(r["offs"])
        p0 = (ux * r["t0"] - uy * off, uy * r["t0"] + ux * off)
        p1 = (ux * r["t1"] - uy * off, uy * r["t1"] + ux * off)
        out.append({"a": p0, "b": p1, "length": length, "style": r["style"], "layer": r["layer"],
                    "ang": r["ang"]})
    return out


def mark_grid_runs(runs: List[dict]) -> List[dict]:
    """Grid lines cross other long dashed lines mid-span; beams meet at their ends."""
    if not runs:
        return runs
    cand = sorted(runs, key=lambda r: -r["length"])[:2500]
    tol = 3.0

    def interior(r, p):
        d0, d1 = math.dist(r["a"], p), math.dist(r["b"], p)
        return d0 > tol and d1 > tol

    def cross(r, s):
        (x1, y1), (x2, y2) = r["a"], r["b"]
        (x3, y3), (x4, y4) = s["a"], s["b"]
        den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
        if abs(den) < 1e-9:
            return None
        t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
        u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den
        if 0 <= t <= 1 and 0 <= u <= 1:
            return (x1 + t * (x2 - x1), y1 + t * (y2 - y1))
        return None

    crossings = {id(r): 0 for r in cand}
    for i, r in enumerate(cand):
        for s in cand[i + 1:]:
            if abs(((r["ang"] - s["ang"]) + 90) % 180 - 90) < 30:
                continue
            p = cross(r, s)
            if p and interior(r, p) and interior(s, p):
                crossings[id(r)] += 1
                crossings[id(s)] += 1
    # Not dropped: continuous beams also cross other beams. Grid-like runs are
    # sent last (and are usually cut by the per-view cap); the AI ignores grids.
    for r in runs:
        r["grid_like"] = crossings.get(id(r), 0) >= 2
    return runs


# ---------------------------------------------------------------------------
# Text, tables, scale, title block, views
# ---------------------------------------------------------------------------

def extract_text_lines(page, max_lines: int) -> List[dict]:
    lines = [{"text": l["text"], "bbox": [round(v, 1) for v in l["bbox"]], "size": round(l["size"], 1)}
             for l in text_lines(page)]
    return lines[:max_lines]


def find_scale_candidates(lines: List[dict]) -> List[dict]:
    """
    Scales written in text lines. `strong` = clearly a drawing scale: the word
    SCALE is on the line, it is an imperial "x" = 1'-0"" scale, or the line is
    little more than the scale itself (e.g. "1 : 100"). Weak matches (slopes
    like "1:6 MAX", fractions in notes) are kept for the AI but never used as a
    software fallback.
    """
    out = []
    for line in lines:
        text = line["text"]
        scales = parse_scales(text)
        if not scales:
            continue
        paper = PAPER_RE.search(text)
        has_word = "scale" in text.lower()
        for s in scales:
            rest = text.replace(s["match"], "").strip(" :-,;()")
            strong = has_word or s["system"] == "imperial" or not rest
            out.append({"text": text, "ratio": s["ratio"], "system": s["system"],
                        "stated_paper": paper.group(1).upper() if paper else None,
                        "has_scale_word": has_word, "strong": strong, "bbox": line["bbox"]})
    out.sort(key=lambda c: (not c["strong"], not c["has_scale_word"], c["ratio"]))
    return out


def detect_paper_size(width_pt: float, height_pt: float) -> Optional[str]:
    w_mm, h_mm = sorted((width_pt * PT_TO_MM, height_pt * PT_TO_MM))
    for name, (a, b) in PAPER_SIZES_MM.items():
        if abs(w_mm - a) / a < 0.03 and abs(h_mm - b) / b < 0.03:
            return name
    return None


def straightened(drawings: list) -> list:
    """A sheet plotted a little crooked: lines less than half a degree off are straight lines of a table."""
    out = []
    for d in drawings:
        items, moved = [], False
        for i in d.get("items", []):
            if i[0] == "l":
                (x0, y0), (x1, y1) = (i[1][0], i[1][1]), (i[2][0], i[2][1])
                dx, dy = abs(x1 - x0), abs(y1 - y0)
                if max(dx, dy) >= 20 and 0 < min(dx, dy) < 0.009 * max(dx, dy):
                    x, y, moved = (x0 + x1) / 2, (y0 + y1) / 2, True
                    i = ("l", fitz.Point(x0, y), fitz.Point(x1, y)) if dx > dy else ("l", fitz.Point(x, y0), fitz.Point(x, y1))
            items.append(i)
        out.append({**d, "items": items} if moved else d)
    return out


def cells_by_line(table, lines: List[dict]) -> List[List[str]]:
    """The cells of a crooked table: its letters do not stand on one height, so whole lines are taken by their middle."""
    def text(cell) -> str:
        if not cell:
            return ""
        x0, y0, x1, y1 = cell
        mid = lambda l: ((l["bbox"][0] + l["bbox"][2]) / 2, (l["bbox"][1] + l["bbox"][3]) / 2)
        own = [l for l in lines if x0 <= mid(l)[0] <= x1 and y0 <= mid(l)[1] <= y1]
        return "\n".join(l["text"] for l in sorted(own, key=lambda l: (round(mid(l)[1] / 4), mid(l)[0])))
    return [[text(c) for c in row.cells] for row in table.rows]


def extract_tables(page, max_rows: int = 200, drawings: Optional[list] = None,
                   lines: Optional[List[dict]] = None, stroke_font: bool = False) -> List[dict]:
    tables = []
    if stroke_font and drawings is not None:  # the strokes of the letters are not the lines of a table
        drawings = [d for d in drawings if max(d["rect"].width, d["rect"].height) >= 12]
    try:
        # reuse the vector paths already read for the geometry (saves a second pass)
        found = page.find_tables(paths=drawings) if drawings is not None else page.find_tables()
        cells = lambda f: sum(t.row_count * t.col_count for t in f.tables)
        straight = straightened(drawings) if drawings is not None and lines else []
        crooked = sum(a is not b for a, b in zip(straight, drawings or [])) >= 6
        if crooked:
            level = page.find_tables(paths=straight)
            crooked = cells(level) > cells(found)
            found = level if crooked else found
    except Exception:
        return tables
    for i, t in enumerate(getattr(found, "tables", []) or []):
        try:
            rows = cells_by_line(t, lines) if crooked else t.extract()
        except Exception:
            continue
        rows = [[(c or "").strip() for c in r] for r in rows]
        if lines:
            rows = rebar_reader.add_row_marks(t, rows, lines)
        rows = [r for r in rows if any(r)]
        if len(rows) < 2:
            continue
        # Grids and dimension lattices in a plan look like tables to find_tables().
        # A real schedule has a filled header row and mostly filled cells.
        ncols = max(len(r) for r in rows)
        cells = sum(len(r) for r in rows)
        filled = sum(1 for r in rows for c in r if c)
        header_filled = sum(1 for c in rows[0] if c)
        # Schedules are often sparse (blank REMARKS / REINFORCEMENT columns) and
        # have two-row headers; they still name their columns and list marks.
        header_text = " ".join(c for r in rows[:3] for c in r).upper()
        schedule_words = bool(re.search(r"\b(MARK|TYPE|SIZE|WIDTH|DEPTH|THICK|LENGTH|DIA|BAR|REMARKS|SCHEDULE)\b",
                                        header_text))
        marks = sum(1 for r in rows[1:] if r and MARK_RE.match(clean_mark(r[0])))
        dense = filled / max(1, cells) >= 0.6 and header_filled >= max(2, int(0.6 * len(rows[0])))
        sparse_schedule = schedule_words and marks >= 1 and filled / max(1, cells) >= 0.25
        if ncols < 2 or not (dense or sparse_schedule):
            continue
        if not schedule_words and any("\n" in c for c in rows[0]):  # merged plan labels, not headers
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


def _edges(bb: List[float]) -> List[List[float]]:
    """The four sides of a rectangle as thin boxes."""
    x0, y0, x1, y1 = bb
    return [[x0, y0, x0, y1], [x1, y0, x1, y1], [x0, y0, x1, y0], [x0, y1, x1, y1]]


def inner_frame(long_items: List[List[float]], rect) -> Optional[List[float]]:
    """The innermost sheet border, from the long border lines near each edge (within 12% of
    it). Sheets often have a reference strip (1, 2, 3... / A, B, C...) between an outer and an
    inner border; anything outside the inner one is sheet furniture. None when no side has
    border lines (then nothing is dropped on that side)."""
    W, H = rect.width, rect.height
    band_x, band_y = 0.12 * W, 0.12 * H
    vert = [((b[0] + b[2]) / 2) for b in long_items if (b[3] - b[1]) > 0.85 * H and (b[2] - b[0]) < 0.02 * W]
    horz = [((b[1] + b[3]) / 2) for b in long_items if (b[2] - b[0]) > 0.85 * W and (b[3] - b[1]) < 0.02 * H]
    left = [x for x in vert if x <= rect.x0 + band_x]
    right = [x for x in vert if x >= rect.x1 - band_x]
    top = [y for y in horz if y <= rect.y0 + band_y]
    bottom = [y for y in horz if y >= rect.y1 - band_y]
    if not (left or right or top or bottom):
        return None
    return [max(left) if left else rect.x0, max(top) if top else rect.y0,
            min(right) if right else rect.x1, min(bottom) if bottom else rect.y1]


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


def _frames_text(bb, area: float, lines: List[dict]) -> bool:
    """A small shape drawn around a label: thickness tag [200], grid bubble (A), mark box."""
    for l in lines:
        tb = l["bbox"]
        c = ((tb[0] + tb[2]) / 2, (tb[1] + tb[3]) / 2)
        if not point_in_bbox(c, bb):
            continue
        t_area = max(0.0, tb[2] - tb[0]) * max(0.0, tb[3] - tb[1])
        if t_area >= 0.12 * area and len(l["text"].strip()) <= 8:
            return True
    return False


def _rect_distance(a, b) -> float:
    dx = max(0.0, max(a[0], b[0]) - min(a[2], b[2]))
    dy = max(0.0, max(a[1], b[1]) - min(a[3], b[3]))
    return math.hypot(dx, dy)


def _union(boxes) -> List[float]:
    return [min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes)]


def find_view_anchors(lines: List[dict], exclusions: List[List[float]]) -> List[dict]:
    """
    View labels: a title (PLAN / SECTION A-A / FOOTING PLAN...) with its scale
    line ("SCALE 1:100", "1/8" = 1'-0"") just below or on the same line, or a
    large stand-alone title. Drawing content is grouped around these, which is
    how a person reads a sheet.
    """
    def excluded(l):
        c = ((l["bbox"][0] + l["bbox"][2]) / 2, (l["bbox"][1] + l["bbox"][3]) / 2)
        return any(point_in_bbox(c, ex) for ex in exclusions)

    usable = [l for l in lines if not excluded(l)]
    if not usable:
        return []
    sizes = sorted(l["size"] for l in usable)
    median = sizes[len(sizes) // 2] or 1.0
    anchors: List[dict] = []
    used = set()

    def title_like(l) -> bool:
        t = l["text"].strip()
        return (bool(VIEW_TITLE_RE.search(t)) and len(t) <= 70 and not t.endswith(".")
                and not re.search(r"\b(SEE|REFER|REF\.|TYP\.?|NOTE)\b", t, re.IGNORECASE))

    for i, l in enumerate(usable):
        cands = [c for c in find_scale_candidates([l]) if c["strong"]]
        if not cands:
            continue
        lb = l["bbox"]
        h = max(1.0, lb[3] - lb[1])
        title = None
        if title_like(l) and len(VIEW_TITLE_RE.sub("", l["text"])) < len(l["text"]):
            title = l
        else:
            above = [t for j, t in enumerate(usable)
                     if j != i and t["bbox"][1] < lb[1] - 0.3 * h and lb[1] - t["bbox"][3] <= 4.5 * h
                     and t["bbox"][0] <= lb[2] + 4 * h and t["bbox"][2] >= lb[0] - 4 * h
                     and title_like(t)]
            if above:
                title = max(above, key=lambda t: (t["size"], t["bbox"][3]))
        boxes = [lb] + ([title["bbox"]] if title is not None and title is not l else [])
        anchors.append({"bbox": _union(boxes), "title": title["text"].strip() if title is not None else None,
                        "scale_candidates": cands})
        used.add(id(l))
        if title is not None:
            used.add(id(title))
    for l in usable:
        if id(l) in used or not title_like(l) or l["size"] < 1.4 * median:
            continue
        anchors.append({"bbox": list(l["bbox"]), "title": l["text"].strip(), "scale_candidates": []})
    return anchors


def group_regions(regions: List[List[float]], anchors: List[dict], rect) -> List[dict]:
    """
    Attach each content region to the nearest view label (titles normally sit
    just below their view). Regions far from any label stay separate, untitled.
    """
    reach = 0.1 * max(rect.width, rect.height)
    groups: Dict[int, List[List[float]]] = {}
    loose: List[List[float]] = []
    for r in regions:
        best = None
        for ai, a in enumerate(anchors):
            d = _rect_distance(r, a["bbox"])
            below = a["bbox"][1] >= r[3] - 0.25 * (r[3] - r[1])
            score = d if below else d * 1.6
            if best is None or score < best[0]:
                best = (score, ai)
        if best is not None and best[0] <= reach:
            groups.setdefault(best[1], []).append(r)
        else:
            loose.append(r)
    # Small untitled pieces near a titled view (a pad or two drawn apart from the
    # rest of a footing plan) belong to that view.
    page_area = rect.width * rect.height
    still_loose = []
    # distances to each view as it was before any piece was added, so pieces don't chain
    # outwards one after another (a frame's reference strip once grew a plan over the whole sheet)
    cores = {ai: _union(members + [anchors[ai]["bbox"]]) for ai, members in groups.items()}
    for r in loose:
        small = (r[2] - r[0]) * (r[3] - r[1]) < 0.02 * page_area
        best = None
        if small:
            for ai in groups:
                d = _rect_distance(r, cores[ai])
                if best is None or d < best[0]:
                    best = (d, ai)
        if best is not None and best[0] <= 0.5 * reach:
            groups[best[1]].append(r)
        else:
            still_loose.append(r)
    loose = still_loose
    views = []
    for ai, members in groups.items():
        views.append({"bbox": _union(members + [anchors[ai]["bbox"]]), "members": members,
                      "anchor": anchors[ai]})
    for r in loose:
        views.append({"bbox": list(r), "members": [r], "anchor": None})
    return views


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
        anchor = v.get("anchor")
        if anchor:
            # the scale of a title block stands away from the name of the sheet
            v["title"] = anchor["title"] or next((l["text"] for l in titles if re.search(r"\bPLAN\b", l["text"]) and "KEY" not in l["text"].upper()), None)
            own = anchor["scale_candidates"]
            others = [c for c in find_scale_candidates(near) if c["ratio"] not in {o["ratio"] for o in own}]
            v["scale_candidates"] = (own + others)[:5]
        else:
            v["title"] = titles[0]["text"] if titles else None
            v["scale_candidates"] = find_scale_candidates(near)[:5]
        t = (v["title"] or "").lower()
        if re.search(r"\bplan\b", t):  # also "first floor plan (reinforcement details)"
            v["kind_hint"] = "plan"
        elif "section" in t or "sect" in t:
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
    title_from_block(views)


def title_from_block(views: List[dict]) -> None:
    """A sheet with one plan often names it in the title block only: that name belongs to the plan."""
    size = lambda v: (v["bbox"][2] - v["bbox"][0]) * (v["bbox"][3] - v["bbox"][1])
    largest = max(views, key=size, default=None)
    named = [v for v in views if re.search(r"\bPLAN\b", v["title"] or "") and "KEY" not in v["title"].upper()]
    if not largest or largest["title"] or len(named) != 1 or size(named[0]) > 0.25 * size(largest):
        return
    largest["title"], largest["kind_hint"] = named[0]["title"], "plan"
    largest["scale_candidates"] = largest["scale_candidates"] or named[0]["scale_candidates"]
    named[0]["title"], named[0]["kind_hint"] = None, None


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

class RectIndex:
    """Grid bucket index of rectangles (x0, y0, x1, y1) for fast overlap tests."""

    def __init__(self, cell: float = 40.0):
        self.cell = cell
        self.buckets: Dict[Tuple[int, int], List[Tuple[float, float, float, float]]] = {}

    def _keys(self, r):
        c = self.cell
        for i in range(int(r[0] // c), int(r[2] // c) + 1):
            for j in range(int(r[1] // c), int(r[3] // c) + 1):
                yield (i, j)

    def add(self, r) -> None:
        r = (r[0], r[1], r[2], r[3])
        for k in self._keys(r):
            self.buckets.setdefault(k, []).append(r)

    def hits(self, r) -> bool:
        for k in self._keys(r):
            for b in self.buckets.get(k, ()):
                if r[0] < b[2] and b[0] < r[2] and r[1] < b[3] and b[1] < r[3]:
                    return True
        return False


def _line_label_position(run: dict, w: float, h: float, *indexes: "RectIndex") -> Tuple[float, float]:
    """Along the run (mid, then quarter points), nudged off text and other labels."""
    (ax, ay), (bx, by) = run["points"]
    for t in (0.5, 0.35, 0.65, 0.2, 0.8):
        x, y = ax + (bx - ax) * t, ay + (by - ay) * t
        r = (x - w / 2, y - h / 2, x + w / 2, y + h / 2)
        if not any(ix.hits(r) for ix in indexes):
            return x, y
    return ax + (bx - ax) * 0.5, ay + (by - ay) * 0.5


def _label_position(poly: dict, w: float, h: float, placed: "RectIndex", blocked: "RectIndex") -> Tuple[float, float]:
    """Centroid, or the nearest free spot inside the outline (off text) if the centroid is taken."""
    cx, cy = poly["centroid"]

    def free(x, y):
        r = (x - w / 2, y - h / 2, x + w / 2, y + h / 2)
        return not placed.hits(r) and not blocked.hits(r)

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


RED = (0.85, 0.1, 0.1)
BLUE = (0.05, 0.35, 0.85)


def open_pdf(path: str):
    """Open a PDF with each page's /Rotate applied to its content. CAD exports often save a sheet
    rotated: the page then reports its rotated size while get_drawings()/get_text() return
    unrotated coordinates, so views, shapes and tiles land in the wrong place. remove_rotation()
    keeps the sheet's look and puts everything in one coordinate space (in memory only)."""
    doc = fitz.open(path)
    keep_shx(doc)
    for page in doc:
        if page.rotation:
            try:
                page.remove_rotation()
            except Exception:  # pragma: no cover - very old PyMuPDF: keep the page as it is
                pass
    return doc


def render_tiles(doc_path: str, page_index: int, polygons: List[dict], views: List[dict],
                 out_dir: str, texts: Optional[List[dict]] = None) -> None:
    """
    Draw numbered outlines (red) and numbered dashed-line runs (blue, L1...)
    once, then render each view as one or more tiles. Labels avoid the
    drawing's own text so tags like "200" stay readable.
    """
    doc = open_pdf(doc_path)
    page = doc[page_index]
    font_pt = 13.0 / TILE_ZOOM
    shapes = [p for p in polygons if p.get("kind") != "line"]
    runs = [p for p in polygons if p.get("kind") == "line"]
    shape = page.new_shape()
    for poly in shapes:
        pts = [fitz.Point(x, y) for x, y in poly["points"]]
        if len(pts) >= 3:
            shape.draw_polyline(pts + [pts[0]])
    shape.finish(color=RED, width=max(0.3, 1.0 / TILE_ZOOM), stroke_opacity=0.75)
    if runs:
        for r in runs:
            shape.draw_line(fitz.Point(*r["points"][0]), fitz.Point(*r["points"][1]))
        shape.finish(color=BLUE, width=max(0.4, 1.4 / TILE_ZOOM), stroke_opacity=0.6)
    placed = RectIndex()
    blocked = RectIndex()
    for t in texts or []:
        blocked.add(t["bbox"])
    # One shape for all label boxes and texts: committing per label is very
    # slow on dense sheets (each commit re-parses the page content).
    labels: List[Tuple[fitz.Rect, str, tuple]] = []
    for poly in sorted(shapes, key=lambda q: q["area_pt2"]) + runs:
        label = poly["label"]
        color = BLUE if poly.get("kind") == "line" else RED
        w = font_pt * 0.62 * len(label) + font_pt * 0.4
        h = font_pt * 1.2
        if poly.get("kind") == "line":
            cx, cy = _line_label_position(poly, w, h, placed, blocked)
        else:
            cx, cy = _label_position(poly, w, h, placed, blocked)
        poly["label_pos"] = [round(cx, 2), round(cy, 2)]
        box = fitz.Rect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
        placed.add((box.x0, box.y0, box.x1, box.y1))
        labels.append((box, label, color))
    for color in (RED, BLUE):
        mine = [b for b in labels if b[2] == color]
        if not mine:
            continue
        for box, _, _ in mine:
            shape.draw_rect(box)
        shape.finish(color=color, fill=(1, 1, 1), width=0.3)
    for box, label, color in labels:
        shape.insert_text(fitz.Point(box.x0 + font_pt * 0.2, box.y1 - font_pt * 0.3), label,
                          fontsize=font_pt, color=color)
    shape.commit(overlay=True)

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

    drawings = page.get_drawings()
    labels, drawings = write_shx(page, drawings)
    closed, groups, hatch, stats = collect_geometry(page, drawings)
    runs = find_line_runs(groups)
    # Dashed outlines (hidden footings, beams under slabs) close once their
    # dashes are joined: add the joined runs as their own line groups.
    run_groups: Dict[str, dict] = {}
    for r in runs:
        g = run_groups.setdefault("run|" + r["style"], {"segments": [], "layer": r["layer"]})
        g["segments"].append((r["a"], r["b"]))
    faces = polygonize_groups(groups, closed, warnings, page_number)
    for f in polygonize_groups(run_groups, [], warnings, page_number):
        f["source"] = "dashed-face"
        faces.append(f)
    lines = extract_text_lines(page, max_text_lines)
    tables = extract_tables(page, drawings=drawings, lines=lines, stroke_font=bool(labels))

    # scanned sheet detection
    image_cover = 0.0
    try:
        for info in page.get_image_info():
            bb = fitz.Rect(info["bbox"]) & rect
            image_cover += max(0.0, bb.width * bb.height)
    except Exception:
        pass
    image_cover_ratio = image_cover / max(1.0, page_area)
    # pictures beside the plans (3D views, logos, a photo behind them) do not make a drawing with its own text a scan
    drawn = stats["segments"] >= 200 and sum(len(l["text"]) for l in lines) >= 400
    is_vector = stats["paths"] >= 5 and (image_cover_ratio < 0.8 or drawn)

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
        if area < 0.002 * page_area and _frames_text(bb, area, lines):
            continue  # tag box / grid bubble around a label, not an element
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
    long_items = [bb for bb in items if (bb[2] - bb[0]) > 0.85 * rect.width or (bb[3] - bb[1]) > 0.85 * rect.height]
    items = [bb for bb in items if not ((bb[2] - bb[0]) > 0.85 * rect.width or (bb[3] - bb[1]) > 0.85 * rect.height)]
    # the frame's grid reference strip (1, 2, 3... / A, B, C... between the outer and inner border)
    # is not drawing content: keep only what lies inside the inner frame
    frame = inner_frame(long_items + [e for bd in borders for e in _edges(bd)], rect)
    if frame:
        items = [bb for bb in items if point_in_bbox(((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2), frame)]
    regions = cluster_views(rect, items, exclusions)
    anchors = find_view_anchors(lines, exclusions)
    grouped = group_regions(regions, anchors, rect)
    views = []
    for n, g in enumerate(sorted(grouped, key=lambda g: (round(g["bbox"][1] / 50), g["bbox"][0])), start=1):
        bb = g["bbox"]
        views.append({"id": f"v{n}", "anchor": g["anchor"], "members": g["members"],
                      "bbox": [round(max(rect.x0, bb[0]), 1), round(max(rect.y0, bb[1]), 1),
                               round(min(rect.x1, bb[2]), 1), round(min(rect.y1, bb[3]), 1)]})
    if not views and candidates:
        whole = [0, 0, round(rect.width, 1), round(rect.height, 1)]
        views = [{"id": "v1", "bbox": whole, "members": [whole], "anchor": None}]
    assign_view_metadata(views, lines, rect)

    # assign candidates to views and cap per view (largest first)
    def view_of(pt):
        # a point belongs to the view whose own content region contains it
        best = None
        for v in views:
            for m in v["members"]:
                if point_in_bbox(pt, m, 2.0):
                    a = (m[2] - m[0]) * (m[3] - m[1])
                    if best is None or a < best[1]:
                        best = (v["id"], a)
        if best:
            return best[0]
        for v in views:  # e.g. text in a view's title area
            if point_in_bbox(pt, v["bbox"]):
                return v["id"]
        return None

    by_view: Dict[str, List[dict]] = {}
    for c in candidates:
        vid = view_of(c["centroid"])
        if vid is None:
            continue
        # a shape covering most of its view is a viewport frame, not an element
        vb = _union(next(v["members"] for v in views if v["id"] == vid))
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
    # dashed runs: numbered L1, L2... per sheet, longest first, grid-like last
    mark_grid_runs(runs)
    runs_by_view: Dict[str, List[dict]] = {}
    for r in runs:
        mid = ((r["a"][0] + r["b"][0]) / 2, (r["a"][1] + r["b"][1]) / 2)
        if any(point_in_bbox(mid, ex) for ex in exclusions):
            continue
        vid = view_of(mid)
        if vid:
            runs_by_view.setdefault(vid, []).append(r)
    kept_runs = []
    for vid, rs in runs_by_view.items():
        rs.sort(key=lambda r: (r.get("grid_like", False), -r["length"]))
        for r in rs[:MAX_RUNS_PER_VIEW]:
            r["view_id"] = vid
            kept_runs.append(r)
    kept_runs.sort(key=lambda r: -r["length"])
    for n, r in enumerate(kept_runs, start=1):
        a, b = r["a"], r["b"]
        polygons.append({
            "id": f"p{page_number}-L{n}",
            "label": f"L{n}",
            "kind": "line",
            "points": [[round(a[0], 2), round(a[1], 2)], [round(b[0], 2), round(b[1], 2)]],
            "area_pt2": 0.0,
            "perimeter_pt": round(r["length"], 3),
            "length_pt": round(r["length"], 3),
            "bbox": [round(min(a[0], b[0]), 2), round(min(a[1], b[1]), 2),
                     round(max(a[0], b[0]), 2), round(max(a[1], b[1]), 2)],
            "centroid": [round((a[0] + b[0]) / 2, 2), round((a[1] + b[1]) / 2, 2)],
            "vertex_count": 2,
            "layer": r.get("layer"),
            "filled": False,
            "hatched": False,
            "source": "dashed-run",
            "grid_like": bool(r.get("grid_like")),
            "view_id": r["view_id"],
        })
    for v in views:
        v["polygon_count"] = sum(1 for p in polygons if p["view_id"] == v["id"] and p.get("kind") != "line")
        v["line_count"] = sum(1 for p in polygons if p["view_id"] == v["id"] and p.get("kind") == "line")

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

    rebar = None
    if is_vector:
        try:
            rebar = rebar_reader.read_page(page, drawings, views, tables, scale_candidates, polygons=polygons)
        except Exception as e:  # steel is extra information: the sheet's other quantities still count
            warnings.append(f"Page {page_number}: the steel on this sheet could not be read ({type(e).__name__}: {e}).")

    preview_path = os.path.join(out_dir, f"page_{page_number}.jpg")
    pw, ph, ppp = render_preview(doc, i, preview_path)
    if views and polygons is not None:
        render_tiles(path, i, polygons, views, out_dir, lines)
    for v in views:  # internal grouping data, not part of the output
        v.pop("anchor", None)
        v.pop("members", None)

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
        "rebar": rebar,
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


def _analyse_one(job: tuple) -> Tuple[dict, List[str]]:
    """Worker: analyse one page in its own process (opens the document itself)."""
    path, i, out_dir, max_polygons, max_per_view, max_text_lines = job
    doc = open_pdf(path)
    warnings: List[str] = []
    try:
        page = analyse_page(path, doc, i, out_dir, max_polygons, max_per_view, max_text_lines, warnings)
    finally:
        doc.close()
    return page, warnings


def printed_factor(pages: List[dict]) -> Dict[str, float]:
    """
    How much smaller than its title says a set was printed, per paper size: from the sheets whose own
    dimensions or bars show their scale. Nothing for a size on which the sheets do not agree.
    """
    found: Dict[str, List[float]] = {}
    for p in pages:
        for v in (p["rebar"] or {}).get("views", []):
            s = v["scale"]
            if s and s.get("stated") and s["agreeing"] >= 4:
                found.setdefault(paper_key(p), []).append(s["ratio"] / s["stated"])
    return {k: sorted(v)[len(v) // 2] for k, v in found.items() if max(v) - min(v) <= 0.015}


def paper_key(p: dict) -> str:
    return f"{round(p['width_pt'] / 10)}x{round(p['height_pt'] / 10)}"


def _reread_steel(job: tuple) -> Optional[dict]:
    """A sheet that could not show its own scale, read again with the one the rest of the set was printed at."""
    path, page, factor = job
    doc = open_pdf(path)
    try:
        sheet = doc[page["index"]]
        drawings = sheet.get_drawings()
        drawings = write_shx(sheet, drawings)[1]
        return rebar_reader.read_page(sheet, drawings, page["views"], page["tables"], page["scale_candidates"], factor, page["polygons"])
    except Exception:  # the first reading stands
        return None
    finally:
        doc.close()


def with_printed_scale(path: str, pages: List[dict], run=map) -> None:
    factors = printed_factor(pages)
    unsure = lambda r: any(not v["scale"] for v in r["views"]) or any(s["table_id"] == "standing" for s in r["schedules"])
    again = [p for p in pages if paper_key(p) in factors and p["rebar"] and unsure(p["rebar"])]
    for p, rebar in zip(again, run(_reread_steel, [(path, p, factors[paper_key(p)]) for p in again])):
        p["rebar"] = rebar or p["rebar"]


def worker_count(pages: int) -> int:
    env = os.environ.get("PDF_TAKEOFF_WORKERS")
    if env and env.isdigit():
        return max(1, min(int(env), pages))
    return max(1, min(4, os.cpu_count() or 1, pages))


def analyse_pdf(path: str, out_dir: str, max_pages: int, max_polygons: int,
                max_per_view: int, max_text_lines: int) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    doc = open_pdf(path)
    result = {"file": os.path.basename(path), "page_count": doc.page_count,
              "pages_analysed": min(doc.page_count, max_pages), "pages": [], "warnings": []}
    if doc.is_encrypted:
        result["warnings"].append("PDF is encrypted; cannot extract geometry.")
        return result
    if doc.page_count > max_pages:
        result["warnings"].append(f"Only the first {max_pages} of {doc.page_count} pages were analysed.")
    if not HAS_SHAPELY:
        result["warnings"].append("shapely is not installed; loose line work is not turned into shapes.")
    n = min(doc.page_count, max_pages)
    workers = worker_count(n)
    if workers <= 1:
        for i in range(n):
            result["pages"].append(analyse_page(path, doc, i, out_dir, max_polygons, max_per_view,
                                                max_text_lines, result["warnings"]))
        doc.close()
        with_printed_scale(path, result["pages"])
        return result
    doc.close()
    # Sheets are independent: analyse them in parallel processes, keep page order.
    from concurrent.futures import ProcessPoolExecutor
    jobs = [(path, i, out_dir, max_polygons, max_per_view, max_text_lines) for i in range(n)]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for page, warnings in pool.map(_analyse_one, jobs):
            result["pages"].append(page)
            for w in warnings:
                if w not in result["warnings"]:
                    result["warnings"].append(w)
        with_printed_scale(path, result["pages"], pool.map)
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
