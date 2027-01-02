#!/usr/bin/env python3
"""
Hybrid takeoff package for a DWG/DXF file: what the AI needs to read the drawing, and what
the code measured, view by view.

The hybrid takeoff splits the work:

* AI (vision, server side): reads schedules, levels, thicknesses, bar sizes, counts tags on plans
  and says which view is which floor. It never does arithmetic.
* Code (here and in hybridCalculator.ts): measures areas and lengths from the CAD geometry and
  does all the maths.

For every view (paper-space viewport, or a model-space cluster) this writes:

* plain renders (no overlay) at a legible resolution, 1 to 4 tiles per view;
* the text found inside the view (exact strings: SHX fonts often render as bars);
* per layer: closed outlines (count, total and largest areas, m2) and open linework length (m),
  so the AI can point at "the slab outline layer" and the code supplies the number.

Nothing here changes a quantity of the regular takeoff.
"""

from __future__ import annotations

import collections
import json
import math
import os
import re
from typing import Dict, Iterable, List, Optional, Tuple

from dwg_review import _content_box, _in_box, _record, _render_tile_pdf, _split_by_gaps, _text_of, _viewport_views

TILE_M = 60.0              # plan width per tile (metres)
MAX_TILES_PER_VIEW = 6
MIN_TEXT_PX = 14           # target height of typical text in a tile
MIN_GAP_M = 8.0            # empty band (m) that separates two views
SINGLE_SHEET_M = 60.0      # content this small is one sheet: never split into more than 4 views
LONG_SIDE_PX = 3000
DEFAULT_MAX_TILES = 40     # per file
MAX_TEXTS = 400            # distinct strings kept per view
MAX_LAYERS = 40            # layers reported per view
MAX_POLYGONIZE_SEGMENTS = 20000  # per layer and view
INSERT_DEPTH = 4
SNAP_M = 0.0005            # endpoints closer than this (m) are the same point
MAX_BRIDGE_M = 0.8         # gap (m) bridged in an outline where a crossing member hides it
MAX_CLIP_LAYERS = 6        # outline layers that cut linework, per view
MAX_CLIPPED_LAYERS = 10    # linework layers measured outside those outlines, per view
MAX_FACES = 3000


def _walk(entities: Iterable, depth: int = 0):
    """Entities with block references exploded (virtual), so geometry inside blocks counts."""
    for e in entities:
        if e.dxftype() == "INSERT" and depth < INSERT_DEPTH:
            try:
                for a in e.attribs:
                    yield a
            except Exception:
                pass
            try:
                yield from _walk(e.virtual_entities(), depth + 1)
            except Exception:
                continue
        else:
            yield e


def _points(e) -> Optional[List[Tuple[float, float]]]:
    t = e.dxftype()
    try:
        if t == "LWPOLYLINE":
            return [(p[0], p[1]) for p in e.get_points("xy")]
        if t == "POLYLINE":
            return [(v.dxf.location[0], v.dxf.location[1]) for v in e.vertices]
    except Exception:
        return None
    return None


def _ring_area(pts: List[Tuple[float, float]]) -> float:
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def _flat(e, pts):
    """Polyline points with bulges flattened, when ezdxf can do it."""
    try:
        if e.dxftype() == "LWPOLYLINE" and any(b for *_, b in e.get_points("xyb")):
            return [(v.x, v.y) for v in e.flattening(0.01 * max(1.0, _span(pts)))]
    except Exception:
        pass
    return pts


def _span(pts) -> float:
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return max(max(xs) - min(xs), max(ys) - min(ys)) if pts else 0.0


def collect_geometry(msp) -> Tuple[List[Dict], List[Dict]]:
    """Closed outlines and open segments (drawing units), with the layer of each."""
    closed, open_ = [], []
    for e in _walk(msp):
        t = e.dxftype()
        try:
            layer = e.dxf.layer
        except Exception:
            continue
        if t in ("LWPOLYLINE", "POLYLINE"):
            pts = _points(e)
            if not pts or len(pts) < 2:
                continue
            is_closed = bool(getattr(e, "is_closed", False)) or (len(pts) > 2 and math.dist(pts[0], pts[-1]) < 1e-6 * max(1.0, _span(pts)) + 1e-9)
            if is_closed and len(pts) > 2:
                ring = _flat(e, pts)
                closed.append({"layer": layer, "pts": pts, "area": _ring_area(ring)})
            else:
                length = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
                open_.append({"layer": layer, "a": pts[0], "b": pts[-1], "len": length, "pts": pts})
        elif t == "LINE":
            s, en = e.dxf.start, e.dxf.end
            a, b = (s[0], s[1]), (en[0], en[1])
            open_.append({"layer": layer, "a": a, "b": b, "len": math.dist(a, b), "pts": [a, b]})
        elif t == "CIRCLE":
            c = e.dxf.center
            r = e.dxf.radius
            closed.append({"layer": layer, "pts": [(c[0] - r, c[1] - r), (c[0] + r, c[1] + r)], "area": math.pi * r * r})
    return closed, open_


def collect_texts(msp) -> List[Tuple[float, float, str, float]]:
    """(x, y, text, height) of every TEXT/MTEXT/ATTRIB, block contents included."""
    out = []
    for e in _walk(msp):
        if e.dxftype() not in ("TEXT", "MTEXT", "ATTRIB"):
            continue
        s = _text_of(e) if e.dxftype() != "ATTRIB" else (e.dxf.text or "").strip()
        if not s:
            continue
        try:
            p = e.dxf.insert
        except Exception:
            continue
        try:
            h = float(e.dxf.char_height if e.dxftype() == "MTEXT" else e.dxf.height) or 0.0
        except Exception:
            h = 0.0
        out.append((p[0], p[1], " ".join(s.split()), h))
    return out


def layer_measures(box, closed, open_, unit_m: float, shapes: Optional[Dict] = None) -> List[Dict]:
    """Per layer inside the box: closed outlines (m2), open linework (m), the outlines its loose
    lines form once gaps hidden under crossing members are bridged, and how much of each layer's
    linework lies outside the outlines of the other layers (a tie beam between footings, a beam
    between columns). `shapes` is filled with the outlines and lines themselves, per layer."""
    a2 = unit_m * unit_m
    rows: Dict[str, Dict] = collections.defaultdict(lambda: {"closed_n": 0, "closed_m2": 0.0, "areas": [], "open_m": 0.0})
    rings: Dict[str, List] = collections.defaultdict(list)
    for c in closed:
        if all(_in_box(x, y, box) for x, y in c["pts"]):
            r = rows[c["layer"]]
            m2 = c["area"] * a2
            r["closed_n"] += 1
            r["closed_m2"] += m2
            r["areas"].append(m2)
            rings[c["layer"]].append(c["pts"])
    segs: Dict[str, List] = collections.defaultdict(list)
    for o in open_:
        if _in_box(*o["a"], box) and _in_box(*o["b"], box):
            rows[o["layer"]]["open_m"] += o["len"] * unit_m
            segs[o["layer"]].append(o["pts"])
    tol = SNAP_M / unit_m
    out = []
    for layer, r in rows.items():
        areas = sorted(r.pop("areas"), reverse=True)
        out.append({
            "layer": layer,
            "closed_n": r["closed_n"],
            "closed_m2": round(r["closed_m2"], 2),
            "closed_top_m2": [round(a, 2) for a in areas[:6]],
            "open_m": round(r["open_m"], 1),
            "lines_area_m2": round(_lines_area(segs.get(layer, []), tol) * a2, 2),
        })
    out.sort(key=lambda r: -(r["closed_m2"] + r["open_m"]))
    out = out[:MAX_LAYERS]
    try:
        _add_outlines(out, segs, rings, unit_m, shapes)
    except Exception as exc:  # pragma: no cover - extra measures never block the package
        print(f"   ⚠ hybrid outlines skipped: {exc}", flush=True)
    return out


def _inside(box, texts):
    return [t for t in texts if _in_box(t[0], t[1], box)]


def _segments(paths: List[List[Tuple[float, float]]], tol: float) -> List[Tuple[Tuple[float, float], Tuple[float, float]]]:
    """Polylines → two-point segments with endpoints snapped to a tol grid (CAD endpoints that
    should meet often differ in the tenth decimal, which keeps shapely from closing outlines)."""
    sn = (lambda v: round(v / tol) * tol) if tol > 0 else (lambda v: v)
    out = []
    for p in paths:
        for i in range(len(p) - 1):
            a = (sn(p[i][0]), sn(p[i][1]))
            b = (sn(p[i + 1][0]), sn(p[i + 1][1]))
            if a != b:
                out.append((a, b))
    return out


def _lines_area(paths: List[List[Tuple[float, float]]], tol: float = 0.0) -> float:
    """Area enclosed by loose linework on one layer (outlines drawn as separate lines)."""
    n = sum(len(p) - 1 for p in paths)
    if n < 3 or n > MAX_POLYGONIZE_SEGMENTS:
        return 0.0
    try:
        from shapely.geometry import LineString
        from shapely.ops import polygonize, unary_union

        lines = [LineString(s) for s in _segments(paths, tol)]
        faces = list(polygonize(unary_union(lines)))
        return float(unary_union(faces).area) if faces else 0.0
    except Exception:
        return 0.0


def bridge_gaps(segs, max_gap: float, tol: float):
    """Close the gaps a crossing member leaves in an outline drawn as loose lines: footing edges
    stop at the edges of the tie beam drawn over them. Pairs dangling ends that face each other
    on one line (straight gap), then perpendicular dangling ends whose extensions meet (hidden
    corner). Both within max_gap. Returns the added segments."""
    key = lambda p: (round(p[0] / tol), round(p[1] / tol)) if tol > 0 else p
    deg = collections.Counter()
    for a, b in segs:
        deg[key(a)] += 1
        deg[key(b)] += 1
    dang = []
    for a, b in segs:
        for p, q in ((a, b), (b, a)):
            if deg[key(p)] == 1:
                d = (p[0] - q[0], p[1] - q[1])
                ln = math.hypot(*d)
                if ln > 0:
                    dang.append((p, (d[0] / ln, d[1] / ln)))
    if not dang or max_gap <= 0:
        return []
    grid: Dict[Tuple[int, int], List[int]] = collections.defaultdict(list)
    cell = lambda p: (int(math.floor(p[0] / max_gap)), int(math.floor(p[1] / max_gap)))
    for i, (p, _) in enumerate(dang):
        grid[cell(p)].append(i)

    def near(p):
        cx, cy = cell(p)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                yield from grid.get((cx + dx, cy + dy), ())

    used, add = set(), []
    for i, (p, u) in enumerate(dang):
        if i in used:
            continue
        best = None
        for j in near(p):
            q, v = dang[j]
            if j == i or j in used or u[0] * v[0] + u[1] * v[1] > -0.999:
                continue
            w = (q[0] - p[0], q[1] - p[1])
            g = math.hypot(*w)
            if g == 0 or g > max_gap or (w[0] * u[0] + w[1] * u[1]) / g < 0.999:
                continue
            if best is None or g < best[0]:
                best = (g, j, q)
        if best:
            used.update((i, best[1]))
            add.append((p, best[2]))
    for i, (p, u) in enumerate(dang):
        if i in used:
            continue
        best = None
        for j in near(p):
            q, v = dang[j]
            if j == i or j in used or abs(u[0] * v[0] + u[1] * v[1]) > 0.02:
                continue
            den = u[0] * v[1] - u[1] * v[0]
            w = (q[0] - p[0], q[1] - p[1])
            t = (w[0] * v[1] - w[1] * v[0]) / den
            s = (w[0] * u[1] - w[1] * u[0]) / den
            if 0 < t <= max_gap and 0 < s <= max_gap and (best is None or t + s < best[0]):
                best = (t + s, j, (p[0] + t * u[0], p[1] + t * u[1]), q)
        if best:
            used.update((i, best[1]))
            add.append((p, best[2]))
            add.append((best[3], best[2]))
    return add


def outline_faces(paths, rings, unit_m: float):
    """(outer, inner, n) for one layer: the outlines its closed polylines and its loose lines
    form (gaps bridged), as shapely geometries. outer = everything enclosed; inner = the innermost
    outlines (the RC footing inside its plain-concrete outline). None when nothing closes."""
    from shapely.geometry import LineString, Polygon
    from shapely.ops import polygonize, unary_union

    tol = SNAP_M / unit_m
    segs = _segments(paths, tol)
    faces = []
    if 3 <= len(segs) <= MAX_POLYGONIZE_SEGMENTS:
        segs = segs + bridge_gaps(segs, MAX_BRIDGE_M / unit_m, tol)
        faces = [f for f in polygonize(unary_union([LineString(s) for s in segs])) if f.area > 0]
    for r in rings:
        try:
            pg = Polygon(r)
            if pg.is_valid and pg.area > 0:
                faces.append(pg)
        except Exception:
            continue
    faces = faces[:MAX_FACES]
    if not faces:
        return None, None, 0
    from shapely.strtree import STRtree

    pts = [f.representative_point() for f in faces]
    tree = STRtree(pts)
    inner = []
    for i, f in enumerate(faces):
        if f.interiors:
            continue  # a ring between two outlines (plain concrete around a footing)
        if any(j != i and faces[j].area < f.area for j in tree.query(f, predicate="contains")):
            continue  # an outline drawn around smaller ones
        inner.append(f)
    return unary_union(faces), unary_union(inner or faces), len(faces)


def _add_outlines(rows: List[Dict], segs: Dict[str, List], rings: Dict[str, List], unit_m: float, seen: Optional[Dict] = None) -> None:
    """Adds outline_n / outline_m2 / inner_m2 to layers whose lines form outlines, and outside
    (linework length outside other layers' outlines) to linework layers."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union

    a2 = unit_m * unit_m
    shapes = {}
    for r in rows:
        layer = r["layer"]
        if not segs.get(layer) and not rings.get(layer):
            continue
        outer, inner, n = outline_faces(segs.get(layer, []), rings.get(layer, []), unit_m)
        if seen is not None:
            seen[layer] = (outer, segs.get(layer, []))
        if outer is None or n < 1:
            continue
        parts = len(getattr(outer, "geoms", [outer]))
        if segs.get(layer):  # outlines formed from loose lines (closed polylines are already counted)
            r["outline_n"] = parts
            r["outline_m2"] = round(outer.area * a2, 2)
            r["inner_m2"] = round(inner.area * a2, 2)
        # members (footings, columns) are separate outlines; a grid or a slab outline is one
        # connected patch of faces and must not cut anything
        if parts >= 2 and parts >= 0.25 * n:
            shapes[layer] = (outer, inner, parts)
    clips = sorted(shapes.items(), key=lambda kv: -kv[1][2])[:MAX_CLIP_LAYERS]
    if not clips:
        return
    tol = SNAP_M / unit_m
    for r in sorted((r for r in rows if r["open_m"] > 0), key=lambda r: -r["open_m"])[:MAX_CLIPPED_LAYERS]:
        lines = unary_union([LineString(s) for s in _segments(segs.get(r["layer"], []), tol)])
        total = lines.length
        if total <= 0:
            continue
        outside = []
        for layer, (outer, inner, _) in clips:
            if layer == r["layer"]:
                continue
            o_in = lines.difference(inner).length
            if o_in < 0.98 * total:
                outside.append({"layer": layer, "outer_m": round(lines.difference(outer).length * unit_m, 1), "inner_m": round(o_in * unit_m, 1)})
        if outside:
            r["outside"] = outside


def view_shapes(box, shapes: Dict, unit_m: float) -> Dict[str, Dict]:
    """Where each layer is in the picture of the view, to show it there: outlines and lines from the top left
    corner, in units of 1/2000 of the longer side. Only for looking at: nothing is measured from it."""
    x0, y0, x1, y1 = box
    k = 2000.0 / max(x1 - x0, y1 - y0)
    at = lambda pts: [[round((p[0] - x0) * k, 1), round((y1 - p[1]) * k, 1)] for p in pts]
    out = {}
    for layer, (outer, paths) in shapes.items():
        rings = []
        for g in sorted(getattr(outer, "geoms", [outer]) if outer is not None else [], key=lambda g: -g.area)[:300]:
            g = g.simplify(1.0 / k)
            rings.append({"points": at(list(g.exterior.coords)[:200]), "holes": [at(list(h.coords)[:100]) for h in list(g.interiors)[:40] if h.length * k > 12]})
        lines = sorted(_segments(paths, SNAP_M / unit_m), key=lambda s: -math.dist(*s))[:600]
        out[layer] = {"outlines": rings, "lines": [at(s) for s in lines if math.dist(*s) * k >= 4]}
    return out


TAG_RE = re.compile(r"^(?=.{1,40}$)[A-Z]{1,4}-?\d{1,3}[A-Z]?\b", re.I)


def view_tag_places(box, texts) -> List[Dict]:
    """Member tags with their place in the picture of the view, in the same units."""
    x0, y0, x1, y1 = box
    k = 2000.0 / max(x1 - x0, y1 - y0)
    out = []
    for x, y, s, h in _inside(box, texts):
        if TAG_RE.match(s):
            h = max(h * k, 8.0)
            out.append({"tag": s, "at": [round((x - x0) * k - 3, 1), round((y1 - y) * k - h - 3, 1), round((x - x0) * k + 0.75 * h * len(s) + 3, 1), round((y1 - y) * k + 3, 1)]})
    return out[:400]


def view_tag_counts(box, texts) -> List[str]:
    """Short strings that repeat (member tags such as C3, F1, B2(250X500)) with their count."""
    counts = collections.Counter(t[2] for t in _inside(box, texts) if len(t[2]) <= 24)
    return [f"{s} x{n}" for s, n in counts.most_common() if n > 1][:120]


def view_text_rows(box, texts) -> List[str]:
    """The text laid out in rows (same baseline, left to right, " | " between cells), top to
    bottom, so schedules keep their table structure and notes read in order."""
    inside = _inside(box, texts)
    if not inside:
        return []
    hs = sorted(t[3] for t in inside if t[3] > 0)
    tol = 0.6 * (hs[len(hs) // 2] if hs else 0.01 * (box[3] - box[1]))
    rows: List[List] = []
    for t in sorted(inside, key=lambda t: -t[1]):
        if rows and abs(rows[-1][0] - t[1]) <= tol:
            rows[-1][1].append(t)
        else:
            rows.append([t[1], [t]])
    out = []
    for _, cells in rows:
        out.append(" | ".join(c[2] for c in sorted(cells, key=lambda c: c[0])))
    return out[:MAX_TEXTS]


def view_texts(box, texts) -> List[str]:
    return [t[2] for t in _inside(box, texts)]


def tile_boxes(box, unit_m: float, text_h: float = 0.0) -> List[Tuple[float, float, float, float]]:
    """Tiles so that typical text is legible (about MIN_TEXT_PX high), at most MAX_TILES_PER_VIEW."""
    x0, y0, x1, y1 = box
    w_m, h_m = (x1 - x0) * unit_m, (y1 - y0) * unit_m
    tile_m = TILE_M
    if text_h > 0:
        # metres of plan per tile so that text_h (m) spans MIN_TEXT_PX at LONG_SIDE_PX
        tile_m = max(5.0, min(TILE_M, text_h * unit_m * LONG_SIDE_PX / MIN_TEXT_PX))
    nx = max(1, min(3, math.ceil(w_m / tile_m - 0.2)))
    ny = max(1, min(2, math.ceil(h_m / tile_m - 0.2)))
    w, h = (x1 - x0) / nx, (y1 - y0) / ny
    ov = 0.04 * max(w, h)
    out = []
    for j in range(ny):
        for i in range(nx):
            out.append((x0 + i * w - (ov if i else 0), y1 - (j + 1) * h - (ov if j < ny - 1 else 0),
                        x0 + (i + 1) * w + (ov if i < nx - 1 else 0), y1 - j * h + (ov if j else 0)))
    return out[:MAX_TILES_PER_VIEW]


SMALL_SIDE_PX = 1800       # the picture people look at; the AI reads the large one


def small_path(p: str) -> str:
    return p[: -len(".jpg")] + "_small.jpg"


def render_plain(recorder, box, out_path: str) -> None:
    try:
        import pymupdf as fitz
    except ImportError:  # pragma: no cover
        import fitz  # type: ignore
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    pw, ph = (400.0, 400.0 * h / w) if w >= h else (400.0 * w / h, 400.0)
    pdf = _render_tile_pdf(recorder, box, pw, ph)
    page = fitz.open("pdf", pdf)[0]
    zoom = LONG_SIDE_PX / max(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
    if not out_path.endswith(".jpg"):
        pix.save(out_path)
        return
    pix.save(out_path, jpg_quality=82)
    f = min(1.0, SMALL_SIDE_PX / max(pix.width, pix.height))
    fitz.Pixmap(pix, max(1, round(pix.width * f)), max(1, round(pix.height * f)), None).save(small_path(out_path), jpg_quality=65)


def _drop_missing_blocks(doc) -> None:
    """References to blocks that are not in the file break the renderer; drop them (render only)."""
    msp = doc.modelspace()
    for e in [e for e in msp.query("INSERT") if e.dxf.name not in doc.blocks]:
        msp.delete_entity(e)
    for blk in doc.blocks:
        for e in [e for e in blk.query("INSERT") if e.dxf.name not in doc.blocks]:
            blk.delete_entity(e)


def find_hybrid_views(doc, closed, open_, texts, unit_m: float) -> List[Dict]:
    """Views from exploded geometry: plans drawn inside blocks still count (find_views only sees
    model-space entities). Paper-space viewports first; else split the content at empty bands."""
    pts = [p for c in closed for p in c["pts"]] + [o["a"] for o in open_] + [o["b"] for o in open_] + [(t[0], t[1]) for t in texts]
    if not pts:
        return []
    views = _viewport_views(doc, pts)
    if views:
        # viewports that leave much of the content out (old or partial layouts) are not trusted
        covered = sum(1 for p in pts if any(_in_box(p[0], p[1], v["box"]) for v in views))
        if covered < 0.85 * len(pts):
            views = []
    if not views:
        cb = _content_box(pts)
        boxes = [(t[0], t[1], t[0], t[1]) for t in texts if _in_box(t[0], t[1], cb)]
        for g in closed + open_:
            xs = [p[0] for p in g["pts"]]
            ys = [p[1] for p in g["pts"]]
            b = (min(xs), min(ys), max(xs), max(ys))
            if _in_box(b[0], b[1], cb) and _in_box(b[2], b[3], cb):
                boxes.append(b)
        found = _split_by_gaps(boxes, MIN_GAP_M / unit_m)
        # a detail sheet drawn at full size (all content within one sheet's width) breaks into many
        # small pieces at 8 m gaps: read it as one view
        if len(found) > 4 and max(cb[2] - cb[0], cb[3] - cb[1]) * unit_m <= SINGLE_SHEET_M:
            found = [cb]
        n_total = len(pts)
        for b in found:
            n = sum(1 for p in pts if _in_box(p[0], p[1], b))
            if n >= max(5, 0.005 * n_total):
                views.append({"box": b, "title": None, "source": "model space cluster",
                              "order": (0, -round(b[3] * unit_m, 0), b[0])})
    views.sort(key=lambda v: v.pop("order"))
    for i, v in enumerate(views):
        x0, y0, x1, y1 = v["box"]
        m = 0.02 * max(x1 - x0, y1 - y0)
        v["box"] = (x0 - m, y0 - m, x1 + m, y1 + m)
        v["id"] = f"V{i + 1}"
        v["title"] = v["title"] or f"View {i + 1}"
    return views


def build_hybrid_package(extractor, out_dir: str, max_tiles: int = DEFAULT_MAX_TILES, render: bool = True) -> Dict:
    """Write hybrid.json (+ tiles) to out_dir and return a short summary."""
    os.makedirs(out_dir, exist_ok=True)
    doc = extractor.doc
    msp = doc.modelspace()
    unit_m = extractor.unit_scale or 0.001
    closed, open_ = collect_geometry(msp)
    texts = collect_texts(msp)
    views = find_hybrid_views(doc, closed, open_, texts, unit_m)
    # bars the software measures from callouts (tags + spreads, counted bars, meshes over slabs);
    # the AI decides per view whether they describe the reinforcement better than its own reading
    ann = getattr(extractor, "_annotation_takeoff", None)
    if ann is None:
        try:
            from rebar_annotations import takeoff_from_annotations
            ann = takeoff_from_annotations(msp, unit_m * 1000.0)
        except Exception as exc:  # pragma: no cover - never block the package
            print(f"   ⚠ hybrid callouts skipped: {exc}", flush=True)
            ann = None
    measured = [m for m in (ann.measured if ann else []) if m.get("x") is not None]

    recorder = None
    tiles_left = max_tiles
    rows = []
    for v in views:
        box = v["box"]
        tiles, pictures, shapes = [], [], {}
        layers = layer_measures(box, closed, open_, unit_m, shapes)
        if not view_texts(box, texts) and not layers:
            continue
        if render and tiles_left > 0:
            if recorder is None:
                _drop_missing_blocks(doc)
                recorder = _record(doc, msp)
            hs = sorted(t[3] for t in _inside(box, texts) if t[3] > 0)
            for n, tb in enumerate(tile_boxes(box, unit_m, hs[len(hs) // 2] if hs else 0.0)[:tiles_left]):
                p = os.path.join(out_dir, f"{v['id']}_h{n + 1}.jpg")
                try:
                    render_plain(recorder, tb, p)
                    tiles.append(p)
                    k = 2000.0 / max(box[2] - box[0], box[3] - box[1])
                    pictures.append({"path": small_path(p), "clip": [round(v, 1) for v in ((tb[0] - box[0]) * k, (box[3] - tb[3]) * k, (tb[2] - box[0]) * k, (box[3] - tb[1]) * k)]})
                    tiles_left -= 1
                except Exception as exc:  # a tile that fails to render is skipped
                    print(f"   ⚠ hybrid tile {v['id']}#{n + 1}: {exc}", flush=True)
        rows.append({
            "id": v["id"],
            "title": v["title"],
            "size_m": [round((box[2] - box[0]) * unit_m, 1), round((box[3] - box[1]) * unit_m, 1)],
            "tiles": tiles,
            "tags": view_tag_counts(box, texts),
            "texts": view_text_rows(box, texts),
            "layers": layers,
            "pictures": pictures,
            "shapes": view_shapes(box, shapes, unit_m),
            "tag_places": view_tag_places(box, texts),
            "callout_kg": round(sum(m["weight_kg"] for m in measured if _in_box(m["x"], m["y"], box)), 1),
            "callout_n": sum(1 for m in measured if _in_box(m["x"], m["y"], box)),
        })
    pkg = {
        "file": os.path.basename(getattr(extractor, "original_file_path", "") or extractor.file_path),
        "unit_m": unit_m,
        "views": rows,
    }
    path = os.path.join(out_dir, "hybrid.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(pkg, fh, indent=1)
    return {"path": path, "views": len(rows), "tiles": sum(len(r["tiles"]) for r in rows)}
