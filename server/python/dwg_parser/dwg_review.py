#!/usr/bin/env python3
"""
Review package for a DWG/DXF takeoff: the takeoff drawn over the plan, plus code checks.

The parser's numbers come from geometry and callouts only. This module makes those numbers easy
to check, by a QS or by an AI reviewer:

* views:   one per paper-space viewport (a printed plan), or model-space clusters split at big gaps
* tiles:   each view rendered in tiles of about 20 m of plan at ~2000 px, so callout text is legible
* overlay: every measured item drawn with an id (S# bar set, C# counted bar, M# mesh region),
           deducted voids hatched grey, and anything that looks like an unused or estimated
           callout boxed red (U#)
* table:   one row per id, the per-view totals and the code checks
* checks:  cheap rules that catch what code alone tends to miss (open slab outline, repeated plans
           with different areas, implausible steel rate, unused callouts, beams without bars)

Nothing here changes a quantity. Checks and AI findings are flags for the QS.
"""

from __future__ import annotations

import json
import math
import os
import re
from typing import Dict, List, Optional, Tuple

from rebar_annotations import SLAB_LAYER_EXCLUDE, SLAB_LAYER_HINTS

TILE_MM = 20000.0           # plan width covered by one tile
LONG_SIDE_PX = 2000         # output image long side
DEFAULT_MAX_TILES = 12      # per file
RATE_BAND = (8.0, 80.0)     # plausible net slab steel, kg per m2 of slab (one light mesh ~ 9)

TITLE_RE = re.compile(r"PLAN|FLOOR|ROOF|LEVEL|SLAB|FOUNDATION|BASEMENT|MEZZ|SECTION|DETAIL", re.I)
MEMBER_TAG_RE = re.compile(
    r"^\s*(?P<name>(?:G|R|T|E)?B\d{1,3}[A-Z]?|BM\d{1,3}|CA\d{1,3}|C\d{1,3}[A-Z]?)\s*"
    r"\(\s*(?P<w>\d{3,4})\s*[xX×*]\s*(?P<d>\d{3,4})\s*\)"
)

GREEN = (0.0, 0.55, 0.15)
BLUE = (0.05, 0.35, 0.85)
RED = (0.85, 0.05, 0.05)
GREY = (0.45, 0.45, 0.45)


# ─────────────────────────────── views ──────────────────────────────────────

def _text_of(e) -> str:
    try:
        return (e.plain_text() if e.dxftype() == "MTEXT" else e.dxf.text or "").strip()
    except Exception:
        return ""


def _sample_points(msp) -> List[Tuple[float, float]]:
    pts = []
    for e in msp:
        et = e.dxftype()
        try:
            if et == "LINE":
                pts.append((e.dxf.start.x, e.dxf.start.y))
                pts.append((e.dxf.end.x, e.dxf.end.y))
            elif et in ("TEXT", "MTEXT", "INSERT"):
                pts.append((e.dxf.insert.x, e.dxf.insert.y))
            elif et == "LWPOLYLINE":
                pts.extend((p[0], p[1]) for p in e.get_points("xy"))
            elif et in ("CIRCLE", "ARC"):
                pts.append((e.dxf.center.x, e.dxf.center.y))
        except Exception:
            continue
    return pts


def _content_box(pts, box=None):
    if box:
        x0, y0, x1, y1 = box
        pts = [p for p in pts if x0 <= p[0] <= x1 and y0 <= p[1] <= y1]
    if not pts:
        return None
    xs = sorted(p[0] for p in pts)
    ys = sorted(p[1] for p in pts)
    k = int(len(xs) * 0.002)  # drop stray far-away points
    return (xs[k], ys[k], xs[-1 - k], ys[-1 - k])


def _viewport_views(doc, pts) -> List[Dict]:
    views = []
    for layout in doc.layouts:
        if layout.name.lower() == "model":
            continue
        titles = []
        for e in layout.query("TEXT MTEXT"):
            t = _text_of(e)
            if t and TITLE_RE.search(t):
                try:
                    h = e.dxf.char_height if e.dxftype() == "MTEXT" else e.dxf.height
                except Exception:
                    h = 0
                titles.append((t, e.dxf.insert.x, e.dxf.insert.y, h or 0))
        for vp in layout.query("VIEWPORT"):
            d = vp.dxf
            try:
                vh, pw, ph = float(d.view_height), float(d.width), float(d.height)
                cx, cy = d.view_center_point.x, d.view_center_point.y
            except Exception:
                continue
            if vh <= 0 or pw <= 0 or ph <= 0:
                continue
            vw = vh * pw / ph
            box = (cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2)
            inside = sum(1 for p in pts if box[0] <= p[0] <= box[2] and box[1] <= p[1] <= box[3])
            if inside < max(20, 0.02 * len(pts)):
                continue  # the sheet's own paper-space viewport, or an empty window
            # title: the biggest plan-like text inside the viewport frame or just below it
            px0, px1 = d.center.x - pw / 2, d.center.x + pw / 2
            py0, py1 = d.center.y - ph / 2 - 0.15 * ph, d.center.y + ph / 2
            cands = [t for t in titles if px0 <= t[1] <= px1 and py0 <= t[2] <= py1]
            title = max(cands, key=lambda t: (t[3], -t[2]))[0] if cands else None
            views.append({"box": box, "title": title, "source": f"viewport in {layout.name}",
                          "order": (layout.dxf.get("taborder", 0), -d.center.y, d.center.x)})
    # the same model window shown twice (e.g. on two layouts) is one view
    out: List[Dict] = []
    for v in views:
        if not any(_iou(v["box"], o["box"]) > 0.8 for o in out):
            out.append(v)
    return out


def _iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / ua if ua > 0 else 0.0


def _segment_boxes(msp) -> List[Tuple[float, float, float, float]]:
    """Extents of lines and polylines: a gap between plans is only real if nothing crosses it."""
    out = []
    for e in msp:
        try:
            if e.dxftype() == "LINE":
                a, b = e.dxf.start, e.dxf.end
                out.append((min(a.x, b.x), min(a.y, b.y), max(a.x, b.x), max(a.y, b.y)))
            elif e.dxftype() == "LWPOLYLINE":
                xy = list(e.get_points("xy"))
                if xy:
                    xs = [p[0] for p in xy]
                    ys = [p[1] for p in xy]
                    out.append((min(xs), min(ys), max(xs), max(ys)))
        except Exception:
            continue
    return out


def _split_by_gaps(boxes, min_gap: float, depth=0) -> List[Tuple[float, float, float, float]]:
    """Recursively split drawing content at its widest empty band (x or y)."""
    if not boxes:
        return []
    box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    if depth > 6 or len(boxes) < 2:
        return [box]
    best = None
    for axis in (0, 1):
        iv = sorted((b[axis], b[axis + 2]) for b in boxes)
        span = box[axis + 2] - box[axis]
        gap_needed = max(min_gap, 0.05 * span)
        reach = iv[0][1]
        for lo, hi in iv[1:]:
            g = lo - reach
            if g >= gap_needed and (best is None or g > best[0]):
                best = (g, axis, (lo + reach) / 2)
            reach = max(reach, hi)
    if best is None:
        return [box]
    _, axis, cut = best
    lo = [b for b in boxes if b[axis + 2] < cut]
    hi = [b for b in boxes if b[axis] >= cut]
    return _split_by_gaps(lo, min_gap, depth + 1) + _split_by_gaps(hi, min_gap, depth + 1)


def find_views(doc, msp, mm_per_unit: float) -> List[Dict]:
    pts = _sample_points(msp)
    if not pts:
        return []
    views = _viewport_views(doc, pts)
    if not views:
        # drop stray far-away points first, then split at empty bands nothing crosses
        cb = _content_box(pts)
        inside = [(x, y, x, y) for x, y in pts if _in_box(x, y, cb)] + [
            b for b in _segment_boxes(msp) if _in_box(b[0], b[1], cb) and _in_box(b[2], b[3], cb)]
        boxes = _split_by_gaps(inside, 5000.0 / mm_per_unit)
        n_total = len(pts)
        views = []
        for b in boxes:
            n = sum(1 for p in pts if b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3])
            if n >= max(3, 0.01 * n_total):
                views.append({"box": b, "title": None, "source": "model space cluster",
                              "order": (0, -round(b[3], -3), b[0])})
    # tighten each window to its content, with a small margin
    for i, v in enumerate(views):
        cb = _content_box(pts, v["box"])
        if cb:
            x0 = max(v["box"][0], cb[0])
            y0 = max(v["box"][1], cb[1])
            x1 = min(v["box"][2], cb[2])
            y1 = min(v["box"][3], cb[3])
            m = 0.02 * max(x1 - x0, y1 - y0)
            v["box"] = (x0 - m, y0 - m, x1 + m, y1 + m)
        v["id"] = f"V{i + 1}"
        v["title"] = v["title"] or f"View {i + 1}"
    views.sort(key=lambda v: v.pop("order"))
    for i, v in enumerate(views):
        v["id"] = f"V{i + 1}"
        v["title"] = v["title"] if not v["title"].startswith("View ") else f"View {i + 1}"
    return views


def plan_tiles(views: List[Dict], mm_per_unit: float, max_tiles: int) -> None:
    """Split each view into tiles of about TILE_MM, growing the tile size to respect max_tiles."""
    tile = TILE_MM / mm_per_unit
    for _ in range(20):
        total = 0
        for v in views:
            x0, y0, x1, y1 = v["box"]
            v["_n"] = (max(1, math.ceil((x1 - x0) / tile - 0.15)), max(1, math.ceil((y1 - y0) / tile - 0.15)))
            total += v["_n"][0] * v["_n"][1]
        if total <= max_tiles or tile > 1e9:
            break
        tile *= 1.25
    for v in views:
        x0, y0, x1, y1 = v["box"]
        nx, ny = v.pop("_n")
        w, h = (x1 - x0) / nx, (y1 - y0) / ny
        ov = 0.04 * max(w, h)  # small overlap so nothing is cut at a tile edge
        v["tiles"] = []
        for j in range(ny):
            for i in range(nx):
                v["tiles"].append({
                    "box": (x0 + i * w - (ov if i else 0), y1 - (j + 1) * h - (ov if j < ny - 1 else 0),
                            x0 + (i + 1) * w + (ov if i < nx - 1 else 0), y1 - j * h + (ov if j else 0)),
                    "grid": [j, i],
                })


# ─────────────────────────────── items & ids ────────────────────────────────

def _in_box(x, y, box) -> bool:
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def _view_of(views, x, y) -> Optional[str]:
    for v in views:
        if _in_box(x, y, v["box"]):
            return v["id"]
    return None


def _centroid(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def build_items(ann, views) -> Tuple[List[Dict], List[Dict]]:
    """Give every measured item, region and unused text an id; returns (items, regions)."""
    items: List[Dict] = []
    if ann is None:
        return items, []
    counters = {"bar_set": 0, "counted": 0, "mesh": 0, "unused": 0}
    prefix = {"bar_set": "S", "counted": "C", "mesh": "M", "unused": "U"}
    regions = []
    for r in ann.regions:
        poly = r["poly"]
        cx, cy = _centroid(poly)
        regions.append({**r, "view": _view_of(views, cx, cy)})
    for it in sorted(ann.measured, key=lambda i: ["bar_set", "counted", "mesh"].index(i["kind"])):
        k = it["kind"]
        counters[k] += 1
        row = {
            "id": f"{prefix[k]}{counters[k]}", "kind": k, "status": "measured", "text": it["text"],
            "layer": it["layer"], "dia": it["dia"], "spacing_mm": it.get("spacing_mm"),
            "count": it.get("count"), "length_m": round(it.get("length_m", 0), 2),
            "area_m2": it.get("area_m2"), "face": it.get("face"), "directions": it.get("directions"),
            "weight_kg": round(it["weight_kg"], 1), "note": it.get("note", ""),
            "x": it["x"], "y": it["y"], "geom": it.get("geom"), "region": it.get("region"),
        }
        if k == "mesh" and it.get("region") is not None and it["region"] < len(regions):
            reg = regions[it["region"]]
            row["view"] = reg["view"] or _view_of(views, it["x"], it["y"])
        else:
            row["view"] = _view_of(views, it["x"], it["y"])
        items.append(row)
    for it in ann.estimated:
        counters["unused"] += 1
        items.append({
            "id": f"U{counters['unused']}", "kind": it["kind"], "status": "estimated", "text": it["text"],
            "layer": it["layer"], "dia": it.get("dia"), "count": it.get("count"),
            "weight_kg": round(it.get("weight_kg", 0), 1),
            "note": it.get("note", "") + " (not in totals)", "x": it.get("x"), "y": it.get("y"),
            "view": _view_of(views, it["x"], it["y"]) if it.get("x") is not None else None,
        })
    for u in ann.unused:
        counters["unused"] += 1
        items.append({
            "id": f"U{counters['unused']}", "kind": "text", "status": "unused", "text": u["text"],
            "layer": u["layer"], "weight_kg": 0, "note": u["reason"], "x": u["x"], "y": u["y"],
            "view": _view_of(views, u["x"], u["y"]),
        })
    return items, regions


# ─────────────────────────────── checks ─────────────────────────────────────

def _slab_segments(msp, s):
    segs = []
    for e in msp:
        try:
            layer = e.dxf.layer.lower()
        except Exception:
            continue
        if not any(h in layer for h in SLAB_LAYER_HINTS) or any(x in layer for x in SLAB_LAYER_EXCLUDE):
            continue
        et = e.dxftype()
        if et == "LINE":
            a, b = e.dxf.start, e.dxf.end
            segs.append(((a.x * s, a.y * s), (b.x * s, b.y * s)))
        elif et == "LWPOLYLINE" and not e.closed:
            pts = [(p[0] * s, p[1] * s) for p in e.get_points("xy")]
            for a, b in zip(pts, pts[1:]):
                segs.append((a, b))
    return segs


def _open_ends(segs, tol=5.0) -> List[Tuple[float, float]]:
    """Segment endpoints (mm) that touch no other slab line: gaps in the slab outline."""
    try:
        from shapely.geometry import LineString, Point
        from shapely.strtree import STRtree
    except Exception:
        return []
    lines = [LineString(sg) for sg in segs if math.dist(*sg) > 1]
    if not lines:
        return []
    tree = STRtree(lines)
    out = []
    for i, ln in enumerate(lines):
        for c in (ln.coords[0], ln.coords[-1]):
            p = Point(c)
            hits = tree.query(p.buffer(tol))
            if not any(int(j) != i and lines[int(j)].distance(p) <= tol for j in hits):
                out.append((c[0], c[1]))
    return out


def run_checks(extractor, ann, views, items, regions, mm_per_unit) -> List[Dict]:
    s = mm_per_unit
    checks: List[Dict] = []
    msp = extractor.doc.modelspace()

    def add(severity, code, message, view=None, item_id=None, at=None):
        c = {"severity": severity, "code": code, "message": message}
        if view:
            c["view"] = view
        if item_id:
            c["itemId"] = item_id
        if at:
            c["at"] = [round(at[0], 1), round(at[1], 1)]
        checks.append(c)

    titles = {v["id"]: v["title"] for v in views}
    per_view: Dict[str, Dict] = {
        v["id"]: {"kg": 0.0, "mesh_kg": 0.0, "slab_m2": 0.0, "callouts": [], "regions": 0} for v in views
    }
    for r in regions:
        if r.get("view") in per_view and not r.get("zone"):
            per_view[r["view"]]["slab_m2"] += r["area_m2"]
            per_view[r["view"]]["regions"] += 1
        elif r.get("view") in per_view:
            per_view[r["view"]]["slab_m2"] += r["area_m2"]
    for it in items:
        pv = per_view.get(it.get("view"))
        if pv is None:
            continue
        if it["status"] == "measured":
            pv["kg"] += it["weight_kg"]
            if it["kind"] == "mesh":
                pv["mesh_kg"] += it["weight_kg"]
            pv["callouts"].append(re.sub(r"\s+", "", it["text"]).upper())

    # 1. open slab outline
    ends = _open_ends(_slab_segments(msp, s))
    try:  # a loose line end inside a measured slab (a step or edge line) loses no area
        from shapely.geometry import Point, Polygon

        polys = [Polygon([(x * s, y * s) for x, y in r["poly"]]).buffer(-50) for r in regions]
        ends = [p for p in ends if not any(pg.contains(Point(p)) for pg in polys)]
    except Exception:
        pass
    for v in views:
        vid = v["id"]
        box_mm = tuple(c * s for c in v["box"])
        mine = [p for p in ends if _in_box(p[0], p[1], box_mm)]
        meshes_out = [it for it in items if it.get("view") == vid and it["status"] == "estimated"
                      and it["kind"] == "mesh"]
        has_mesh_labels = any(it["kind"] == "mesh" for it in items if it.get("view") == vid) or meshes_out
        if meshes_out:
            add("error", "slab_outline_missing",
                f"{titles[vid]}: {len(meshes_out)} mesh label(s) sit outside any closed slab outline, "
                f"so their area is not measured ({', '.join(i['id'] for i in meshes_out[:5])}).", vid)
        if mine and has_mesh_labels:
            p = mine[0]
            add("warning", "slab_outline_open",
                f"{titles[vid]}: the slab outline has {len(mine)} open end(s), so part of the slab "
                f"edge may be drawn on another layer or missing; mesh areas there may be too small.",
                vid, at=(p[0] / s, p[1] / s))

    # 2. repeated plans whose slab areas differ
    vids = [v["id"] for v in views if per_view[v["id"]]["callouts"]]
    for i, a in enumerate(vids):
        for b in vids[i + 1:]:
            ca, cb = per_view[a]["callouts"], per_view[b]["callouts"]
            sa, sb = set(ca), set(cb)
            sim = len(sa & sb) / max(1, len(sa | sb))
            if sim < 0.6:
                continue
            ma, mb = per_view[a]["slab_m2"], per_view[b]["slab_m2"]
            if ma > 0 and mb > 0 and abs(ma - mb) / max(ma, mb) > 0.05:
                small, big = (a, b) if ma < mb else (b, a)
                add("warning", "repeated_plan_area",
                    f"{titles[small]} and {titles[big]} share {sim:.0%} of their callouts but the "
                    f"measured slab area differs: {per_view[small]['slab_m2']:.0f} m² vs "
                    f"{per_view[big]['slab_m2']:.0f} m². Check the slab outline of {titles[small]}.",
                    small)

    # 3. steel rate band
    for vid, pv in per_view.items():
        if pv["slab_m2"] >= 20 and pv["kg"] > 0:
            rate = pv["kg"] / pv["slab_m2"]
            pv["rate_kg_m2"] = round(rate, 1)
            if not RATE_BAND[0] <= rate <= RATE_BAND[1]:
                add("warning", "steel_rate",
                    f"{titles[vid]}: {rate:.0f} kg of net steel per m² of slab is outside the usual "
                    f"{RATE_BAND[0]:.0f}–{RATE_BAND[1]:.0f} kg/m² range.", vid)

    # 4. unused and estimated callouts
    est = [it for it in items if it["status"] == "estimated"]
    if est:
        kg = sum(it["weight_kg"] for it in est)
        add("warning", "estimated_callouts",
            f"{len(est)} callout(s) could not be measured and are not in the totals "
            f"(about {kg / 1000:.2f} t if the assumed lengths are right): "
            f"{', '.join(it['id'] + ' ' + it['text'] for it in est[:5])}.")
    unused = [it for it in items if it["status"] == "unused"]
    if unused:
        add("info", "unused_text",
            f"{len(unused)} rebar-like text(s) were not used: "
            f"{', '.join(it['id'] + ' ' + it['text'] for it in unused[:6])}"
            f"{'…' if len(unused) > 6 else ''}.")

    # 5. members tagged but not detailed
    # beam bars on a plan are written as counted bars beside the beam tag; slab bar sets and
    # opening trimmers nearby are not the beam's bars
    bar_pts = [(it["x"] * s, it["y"] * s) for it in items
               if it["status"] == "measured" and it["kind"] == "counted"]
    for v in views:
        tags: Dict[str, List[Tuple[float, float]]] = {}
        box = v["box"]
        for e in msp.query("TEXT MTEXT"):
            m = MEMBER_TAG_RE.match(_text_of(e))
            if not m:
                continue
            x, y = e.dxf.insert.x, e.dxf.insert.y
            if _in_box(x, y, box):
                tags.setdefault(m.group("name").upper(), []).append((x * s, y * s))
        bare = sorted(
            name for name, pts in tags.items()
            if not any(math.dist(p, q) <= 400 for p in pts for q in bar_pts)
        )
        if bare:
            kind = "beam" if not any(re.match(r"C\d", n) for n in bare) else "member"
            add("warning", "undetailed_members",
                f"{titles[v['id']]}: {len(bare)} {kind} type(s) are drawn and tagged but have no bar "
                f"callouts on this sheet ({', '.join(_natural(bare)[:12])}). Their reinforcement is "
                f"not in the takeoff; add it from the {kind} schedule or detail sheets.", v["id"])

    for vid, pv in per_view.items():
        pv.pop("callouts", None)
    return checks


def _natural(names):
    return sorted(names, key=lambda n: [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", n)])


# ─────────────────────────────── rendering ──────────────────────────────────

def _record(doc, msp):
    from ezdxf.addons.drawing import RenderContext, Frontend
    from ezdxf.addons.drawing.config import BackgroundPolicy, ColorPolicy, Configuration
    from ezdxf.addons.drawing.pymupdf import PyMuPdfBackend

    backend = PyMuPdfBackend()
    cfg = Configuration(background_policy=BackgroundPolicy.WHITE, color_policy=ColorPolicy.BLACK)
    Frontend(RenderContext(doc), backend, config=cfg).draw_layout(msp, finalize=True)
    return backend


def _render_tile_pdf(recorder, box, page_w_mm, page_h_mm) -> bytes:
    from ezdxf.addons.drawing import layout
    from ezdxf.addons.drawing.pymupdf import PyMuPdfRenderBackend, get_coordinate_output_space
    from ezdxf.math import BoundingBox2d
    import copy

    page = layout.Page(page_w_mm, page_h_mm, layout.Units.mm, layout.Margins.all(0))
    settings = layout.Settings(fit_page=True, crop_at_margins=True, max_stroke_width=0.0008)
    player = recorder.player().copy()  # keep the recording intact for the next tile
    render_box = BoundingBox2d([(box[0], box[1]), (box[2], box[3])])
    out = layout.Layout(render_box, flip_y=True)
    page = out.get_final_page(page, settings)
    settings = copy.copy(settings)
    settings.output_coordinate_space = get_coordinate_output_space(page)
    player.transform(out.get_placement_matrix(page, settings=settings, top_origin=True))
    p1, p2 = page.get_margin_rect(top_origin=True)
    scale = settings.page_output_scale_factor(page)
    player.crop_rect(p1 * scale, p2 * scale, 0.1 * 72 / 25.4)
    backend = PyMuPdfRenderBackend(page, settings)
    player.replay(backend)
    return backend.get_pdf_bytes()


def _label_for(it) -> str:
    if it["kind"] == "mesh" and it["status"] == "measured":
        ways = "2-way" if it.get("directions") == 2 else "1-way"
        return f"{it['id']} {it['text'][:18]} {ways} {it.get('area_m2', 0):.0f} m²"
    return f"{it['id']} {it['text'][:22]}"


def render_tile(recorder, tile_box, items, regions, out_path, mm_per_unit) -> None:
    try:
        import pymupdf as fitz
    except ImportError:  # pragma: no cover
        import fitz  # type: ignore

    x0, y0, x1, y1 = tile_box
    w, h = x1 - x0, y1 - y0
    long_mm = 400.0
    pw, ph = (long_mm, long_mm * h / w) if w >= h else (long_mm * w / h, long_mm)
    pdf = _render_tile_pdf(recorder, tile_box, pw, ph)
    doc = fitz.open("pdf", pdf)
    page = doc[0]
    PW, PH = page.rect.width, page.rect.height
    sx, sy = PW / w, PH / h

    def P(x, y):
        return fitz.Point((x - x0) * sx, (y1 - y) * sy)

    zoom = LONG_SIDE_PX / max(PW, PH)
    font = 17.0 / zoom
    lw = 2.0 / zoom
    shape = page.new_shape()
    labels = []
    pad = 400.0 / mm_per_unit  # half-size of the box drawn around a callout text

    for r in regions:
        ring = [P(*p) for p in r["poly"]]
        if not any(_in_box(px, py, tile_box) for px, py in r["poly"]) and not _overlaps(r["poly"], tile_box):
            continue
        # fill the slab net of its holes (zones measured separately, voids), so nothing looks
        # shaded twice
        shape.draw_polyline(ring + [ring[0]])
        for h in r.get("holes", []):
            hr = [P(*p) for p in h]
            shape.draw_polyline(hr + [hr[0]])
        shape.finish(color=BLUE, fill=BLUE, width=lw, fill_opacity=0.12, stroke_opacity=0.9, even_odd=True)
        for v in r.get("voids", []):
            shape.draw_polyline([P(*p) for p in v])
            shape.finish(color=GREY, fill=GREY, width=lw, fill_opacity=0.45, closePath=True)
    for it in items:
        if it.get("x") is None or not _in_box(it["x"], it["y"], tile_box):
            continue
        x, y = it["x"], it["y"]
        if it["status"] != "measured":
            color = RED
        elif it["kind"] == "mesh":
            color = BLUE
        else:
            color = GREEN
        geom = it.get("geom") or {}
        for key in ("spread", "bar"):
            if geom.get(key):
                a, b = geom[key]
                shape.draw_line(P(*a), P(*b))
                shape.finish(color=color, width=lw * 1.6, stroke_opacity=0.9)
        tw = pad * max(2.0, len(it["text"]) * 0.35)
        rect = fitz.Rect(P(x - pad * 0.3, y + pad * 1.4), P(x + tw, y - pad * 0.6))
        shape.draw_rect(rect)
        shape.finish(color=color, width=lw, stroke_opacity=0.95)
        labels.append((fitz.Point(rect.x0, rect.y0 - font * 0.3), _label_for(it), color))

    taken = []
    for at, text, color in labels:
        tw = font * 0.55 * len(text)
        r = fitz.Rect(at.x, at.y - font, at.x + tw, at.y + font * 0.25)
        while any(r.intersects(t) for t in taken):
            r = r + (0, -font * 1.25, 0, -font * 1.25)
        taken.append(r)
        shape.draw_rect(r)
        shape.finish(color=None, fill=(1, 1, 1), fill_opacity=0.85)
        shape.insert_text(fitz.Point(r.x0, r.y1 - font * 0.25), text, fontsize=font, color=color)
    shape.commit(overlay=True)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    pix.save(out_path, jpg_quality=78)
    # a lighter copy for the results page
    small = page.get_pixmap(matrix=fitz.Matrix(zoom * 0.6, zoom * 0.6), alpha=False)
    small.save(out_path.replace(".jpg", "_preview.jpg"), jpg_quality=62)
    doc.close()


def _overlaps(ring, box) -> bool:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return not (max(xs) < box[0] or min(xs) > box[2] or max(ys) < box[1] or min(ys) > box[3])


# ─────────────────────────────── entry point ────────────────────────────────

def build_review_package(extractor, out_dir: Optional[str], max_tiles: int = DEFAULT_MAX_TILES) -> Dict:
    """Run the checks; with out_dir, also write the overlay tiles and review.json there."""
    render = bool(out_dir)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    doc = extractor.doc
    msp = doc.modelspace()
    mm_per_unit = (extractor.unit_scale or 0.001) * 1000.0
    ann = extractor._annotation_takeoff
    views = find_views(doc, msp, mm_per_unit)
    items, regions = build_items(ann, views)
    checks = run_checks(extractor, ann, views, items, regions, mm_per_unit)

    plan_tiles(views, mm_per_unit, max_tiles)
    rendered = 0
    if render and views and items:
        recorder = _record(doc, msp)
        for v in views:
            for k, t in enumerate(v["tiles"]):
                path = os.path.join(out_dir, f"{v['id']}_t{k + 1}.jpg")
                tile_items = [it for it in items if it.get("x") is not None and _in_box(it["x"], it["y"], t["box"])]
                if not tile_items and not any(_overlaps(r["poly"], t["box"]) for r in regions):
                    continue
                render_tile(recorder, t["box"], items, regions, path, mm_per_unit)
                t["path"] = path
                t["ids"] = [it["id"] for it in tile_items]
                rendered += 1

    view_rows = []
    for v in views:
        mine = [it for it in items if it.get("view") == v["id"]]
        slab = sum(r["area_m2"] for r in regions if r.get("view") == v["id"])
        kg = sum(it["weight_kg"] for it in mine if it["status"] == "measured")
        view_rows.append({
            "id": v["id"], "title": v["title"], "source": v["source"],
            "box": [round(c, 1) for c in v["box"]],
            "measured_kg": round(kg, 1), "slab_m2": round(slab, 1),
            "tiles": [{"path": t["path"], "preview": t["path"].replace(".jpg", "_preview.jpg"),
                       "ids": t.get("ids", []), "grid": t["grid"]}
                      for t in v["tiles"] if t.get("path")],
        })
    table = {
        "file": os.path.basename(extractor.original_file_path),
        "units": "drawing units; mm_per_unit=%g" % mm_per_unit,
        "views": view_rows,
        "items": [{k: v for k, v in it.items() if k not in ("geom",)} for it in items],
        "regions": [{k: r[k] for k in ("id", "zone", "area_m2", "view")} | {"voids": len(r["voids"])}
                    for r in regions],
        "checks": checks,
        "totals": {
            "measured_kg": round(sum(it["weight_kg"] for it in items if it["status"] == "measured"), 1),
            "estimated_kg": round(sum(it["weight_kg"] for it in items if it["status"] == "estimated"), 1),
        },
    }
    table_path = None
    if out_dir:
        table_path = os.path.join(out_dir, "review.json")
        with open(table_path, "w", encoding="utf-8") as fh:
            json.dump(table, fh, indent=1, default=float)
    return {
        "dir": out_dir,
        "table_path": table_path,
        "tiles": rendered,
        "views": [{"id": v["id"], "title": v["title"], "tiles": [t["path"] for t in v["tiles"]]}
                  for v in view_rows],
        "checks": checks,
    }
