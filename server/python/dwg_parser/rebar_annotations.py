#!/usr/bin/env python3
"""
Reinforcement takeoff from drawing annotations.

Many structural drawings (and nearly all Revit exports) do not draw every bar. They draw one
representative bar per set and describe the set in text:

* bar-set tags:   "T12-150" + "L =4000" + a spread dimension "3500" between two tick marks
                  -> floor(3500 / 150) + 1 = 24 bars x 4.0 m of T12
* counted bars:   "3T16T&B", "20-T16", "4Y20"  -> count x (x2 for T&B / EF) x the drawn bar line
* slab meshes:    "T12@150 B", "T10-150TOP", "5Ø12/m"  -> spread over the slab region the label
                  sits in, both ways unless the region has two different bars on the same face

Everything that can be measured from the drawing (explicit length, spread validated by its tick
marks, counted bars with a drawn bar line, meshes inside a closed slab outline) is returned as
"measured". Anything that needs an assumed span or length is returned as "estimated" so the caller
can keep it out of totals and ask the user.

All distances are handled in millimetres (`mm_per_unit` converts drawing units).
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

KG_PER_M_FACTOR = 1.0 / 162.2  # kg/m = d(mm)^2 / 162.2 (7850 kg/m3 steel)

BAR_PREFIX = r"[TYHRDØø∅Φφ#]"
_SPEC_RE = re.compile(
    r"(?<![A-Za-z0-9])"
    r"(?:(?P<count>\d{1,3})\s*(?:[-xX×*]|no\.?|nos\.?)?\s*)?"
    + BAR_PREFIX
    + r"\s*(?P<dia>\d{1,2})"
    r"(?:\s*(?:@|-|c/c|/)\s*(?P<spacing>\d{2,3})(?!\d))?"
    r"(?P<per_m>\s*/\s*m(?![a-z]))?",
    re.IGNORECASE,
)
_PER_METRE_RE = re.compile(
    r"(?<![A-Za-z0-9])(?P<count>\d{1,2})\s*" + BAR_PREFIX + r"\s*(?P<dia>\d{1,2})\s*/\s*m(?![a-z])",
    re.IGNORECASE,
)
_LENGTH_RE = re.compile(r"\bL(?:ength)?\s*[=:]\s*(\d{3,5})\b", re.IGNORECASE)
_NUMBER_RE = re.compile(r"^\s*(\d{3,6})\s*$")
_LOOSE_BAR_RE = re.compile(r"(?<![A-Za-z0-9])[TYHØø∅Φφ]\s?(6|8|10|12|14|16|18|20|22|25|28|32|40)(?!\d)")
_TB_RE = re.compile(r"T\s*[&+]\s*B|B\s*[&+]\s*T|\bE\.?F\.?\b|EACH\s+FACE|TOP\s*(?:&|AND|\+)\s*BOT", re.IGNORECASE)
_TOP_RE = re.compile(r"TOP|(?<![A-Za-z])T(?![A-Za-z0-9&])", re.IGNORECASE)
_BOT_RE = re.compile(r"BOT|BTM|BOTTOM|(?<![A-Za-z])B(?![A-Za-z0-9&])", re.IGNORECASE)


@dataclass
class BarSpec:
    dia: int
    spacing: Optional[int] = None  # mm
    count: Optional[int] = None
    face: Optional[str] = None  # "T", "B", "TB" or None
    text: str = ""

    @property
    def kg_per_m(self) -> float:
        return self.dia * self.dia * KG_PER_M_FACTOR


def parse_bar_spec(text: str) -> Optional[BarSpec]:
    """Parse one rebar callout. Returns None when the text is not a bar callout."""
    if not text:
        return None
    t = text.replace("\\P", " ").strip()
    m = _PER_METRE_RE.search(t)
    if m:
        count = int(m.group("count"))
        dia = int(m.group("dia"))
        if 6 <= dia <= 50 and count > 0:
            return BarSpec(dia=dia, spacing=int(round(1000 / count)), face=_face(t, m.end()), text=t)
    m = _SPEC_RE.search(t)
    if not m:
        return None
    dia = int(m.group("dia"))
    if not 6 <= dia <= 50:
        return None
    spacing = int(m.group("spacing")) if m.group("spacing") else None
    count = int(m.group("count")) if m.group("count") else None
    if spacing is not None and not 50 <= spacing <= 500:
        spacing = None
    if spacing is None and count is None:
        return None
    if spacing is not None and count is not None:
        count = None  # "10T12@150" style: the spacing governs the set
    return BarSpec(dia=dia, spacing=spacing, count=count, face=_face(t, m.end()), text=t)


def _face(text: str, after: int) -> Optional[str]:
    tail = text[after:]
    if _TB_RE.search(text):
        return "TB"
    if re.search(r"TOP", tail, re.IGNORECASE) or _TOP_RE.fullmatch(tail.strip() or "x"):
        return "T"
    if re.search(r"BOT|BTM", tail, re.IGNORECASE) or _BOT_RE.fullmatch(tail.strip() or "x"):
        return "B"
    return None


@dataclass
class _Text:
    text: str
    x: float
    y: float
    layer: str


@dataclass
class AnnotationTakeoff:
    measured: List[Dict] = field(default_factory=list)
    estimated: List[Dict] = field(default_factory=list)
    notes: List[str] = field(default_factory=list)
    # For the review overlay (drawing units): slab regions with their voids, and texts that look
    # like part of a callout but were not used.
    regions: List[Dict] = field(default_factory=list)
    unused: List[Dict] = field(default_factory=list)

    @property
    def measured_kg(self) -> float:
        return sum(i["weight_kg"] for i in self.measured)

    @property
    def estimated_kg(self) -> float:
        return sum(i["weight_kg"] for i in self.estimated)


SPREAD_EXCLUDE_LAYER_KEYS = ("IDEN", "LEVL", "GRID", "TTLB", "SCHD")
NON_CALLOUT_LAYER_KEYS = ("GRID", "LEVL", "TTLB", "SCHD", "DIMS", "TITLE")
SLAB_LAYER_HINTS = ("flor", "floor", "slab")
SLAB_LAYER_EXCLUDE = ("iden", "anno", "patt", "hral", "levl", "text", "dim", "tag", "note", "symb")


def _plain(entity) -> str:
    try:
        if entity.dxftype() == "MTEXT":
            return entity.plain_text()
        return entity.dxf.text or ""
    except Exception:
        return ""


def _unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy) or 1.0
    return dx / n, dy / n


def _square_ticks(ti, tj, mi, mj, tol=0.2) -> bool:
    """A spread's end ticks are parallel to each other and square to the spread between them.

    Without this, two unrelated ticks far apart diagonally can match a long dimension number.
    """
    ui, uj, us = _unit(ti[0], ti[1]), _unit(tj[0], tj[1]), _unit(mi, mj)
    parallel = abs(ui[0] * uj[0] + ui[1] * uj[1]) >= 1 - tol
    square = abs(ui[0] * us[0] + ui[1] * us[1]) <= tol and abs(uj[0] * us[0] + uj[1] * us[1]) <= tol
    return parallel and square


def _spread_anchor(a, b, markers, tol=50.0):
    """The bar marker lying on a spread line, nearest its middle (None when there is none)."""
    mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    on = [m for m in markers if _seg_dist(m, a, b) <= tol]
    return min(on, key=lambda m: math.dist(m, mid)) if on else None


def _seg_dist(p, a, b) -> float:
    ax, ay = a
    bx, by = b
    px, py = p
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    if l2 == 0:
        return math.dist(p, a)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    return math.dist(p, (ax + t * dx, ay + t * dy))


def _greedy_match(cost: List[List[float]], max_cost: float) -> Dict[int, int]:
    """Minimum-total-cost one-to-one matching (Hungarian algorithm); pairs above max_cost dropped.

    Callout parts are placed by hand, so the nearest text is often the neighbour's; a greedy
    nearest-first pairing then cascades errors. Minimising the total distance does not.
    """
    n = len(cost)
    m = len(cost[0]) if n else 0
    if n == 0 or m == 0:
        return {}
    big = max_cost * 10 + 1
    transpose = n > m
    if transpose:
        cost = [[cost[i][j] for i in range(n)] for j in range(m)]
        n, m = m, n
    a = [[0.0] * (m + 1)] + [[0.0] + [min(c, big) for c in row] for row in cost]
    u = [0.0] * (n + 1)
    v = [0.0] * (m + 1)
    p = [0] * (m + 1)
    way = [0] * (m + 1)
    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [math.inf] * (m + 1)
        used = [False] * (m + 1)
        while True:
            used[j0] = True
            i0, delta, j1 = p[j0], math.inf, 0
            for j in range(1, m + 1):
                if not used[j]:
                    cur = a[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(m + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break
    out: Dict[int, int] = {}
    for j in range(1, m + 1):
        i = p[j]
        if i == 0 or a[i][j] > max_cost:
            continue
        if transpose:
            out[j - 1] = i - 1
        else:
            out[i - 1] = j - 1
    return out


MAX_BLOCK_DEPTH = 4
MAX_FLAT_ENTITIES = 300_000


def flatten_inserts(entities, depth: int = 0, budget: Optional[List[int]] = None):
    """Yield the entities with block references expanded into world coordinates.

    Many drawing sets keep whole plans (outlines, bar callouts, spread lines) inside
    blocks placed in model space; reading only top-level entities misses them.
    Geometry on layer 0 inside a block takes the layer of its block reference.
    Nesting depth and the total count are capped so a runaway block can't stall a run.
    """
    budget = budget if budget is not None else [MAX_FLAT_ENTITIES]
    for e in entities:
        if budget[0] <= 0:
            return
        if e.dxftype() != "INSERT":
            budget[0] -= 1
            yield e
            continue
        if depth >= MAX_BLOCK_DEPTH:
            continue
        try:
            parts = list(e.virtual_entities())
        except Exception:
            continue
        ref_layer = e.dxf.get("layer", "0")
        for v in parts:
            try:
                if v.dxf.get("layer", "0") == "0":
                    v.dxf.layer = ref_layer
            except Exception:
                pass
        yield from flatten_inserts(parts, depth + 1, budget)


def takeoff_from_annotations(msp, mm_per_unit: float = 1.0) -> AnnotationTakeoff:
    """Read rebar callouts in model space (including inside blocks) and turn them into bar quantities."""
    res = AnnotationTakeoff()
    s = mm_per_unit or 1.0
    msp = list(flatten_inserts(msp))

    texts: List[_Text] = []
    lines: List[Tuple[Tuple[float, float], Tuple[float, float], str]] = []
    markers: List[Tuple[float, float]] = []  # small circles: where a spread line meets its bar
    for e in msp:
        et = e.dxftype()
        if et == "CIRCLE":
            try:
                if 20 <= e.dxf.radius * s <= 300:
                    markers.append((e.dxf.center.x * s, e.dxf.center.y * s))
            except Exception:
                pass
            continue
        if et in ("TEXT", "MTEXT"):
            try:
                ins = e.dxf.insert
            except Exception:
                continue
            txt = _plain(e).strip()
            if txt:
                texts.append(_Text(txt, ins.x * s, ins.y * s, e.dxf.layer))
        elif et == "LINE":
            a, b = e.dxf.start, e.dxf.end
            lines.append(((a.x * s, a.y * s), (b.x * s, b.y * s), e.dxf.layer))
        elif et == "LWPOLYLINE" and not e.closed:
            pts = [(p[0] * s, p[1] * s) for p in e.get_points("xy")]
            for a, b in zip(pts, pts[1:]):
                lines.append((a, b, e.dxf.layer))

    specs: List[Tuple[_Text, BarSpec]] = []
    lengths: List[Tuple[_Text, int]] = []
    numbers: List[Tuple[_Text, int]] = []
    for t in texts:
        lm = _LENGTH_RE.search(t.text)
        if lm and not parse_bar_spec(_LENGTH_RE.sub("", t.text)):
            lengths.append((t, int(lm.group(1))))
            continue
        nm = _NUMBER_RE.match(t.text)
        if nm:
            numbers.append((t, int(nm.group(1))))
            continue
        sp = parse_bar_spec(t.text)
        if sp:
            specs.append((t, sp))
        elif (_LOOSE_BAR_RE.search(t.text) and len(t.text) <= 40
              and not any(k in t.layer.upper() for k in NON_CALLOUT_LAYER_KEYS)):
            res.unused.append(_unused(t, s, "looks like a bar size but has no spacing or count"))
    if not specs:
        return res

    # ── 1. Spread dimensions: a number midway between two short ticks that are that far apart.
    ticks = [l for l in lines if 50 <= math.dist(l[0], l[1]) <= 1000]
    tick_mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b, _ in ticks]
    spreads = []  # (number_text, value_mm, end_a, end_b)
    if ticks:
        # bucket ticks on a coarse grid so the pair search stays near-linear
        cell = 2000.0
        grid: Dict[Tuple[int, int], List[int]] = {}
        for i, m in enumerate(tick_mid):
            grid.setdefault((int(m[0] // cell), int(m[1] // cell)), []).append(i)
        for t, v in numbers:
            if v < 300 or any(k in t.layer.upper() for k in SPREAD_EXCLUDE_LAYER_KEYS):
                continue  # thickness / column-size tags are not spreads
            reach = int(v / 2 / cell) + 2
            cx, cy = int(t.x // cell), int(t.y // cell)
            cand = [
                i
                for gx in range(cx - reach, cx + reach + 1)
                for gy in range(cy - reach, cy + reach + 1)
                for i in grid.get((gx, gy), [])
            ]
            best = None
            for ii, i in enumerate(cand):
                for j in cand[ii + 1:]:
                    d = math.dist(tick_mid[i], tick_mid[j])
                    if abs(d - v) > 0.03 * v or not _square_ticks(ticks[i], ticks[j], tick_mid[i], tick_mid[j]):
                        continue
                    mid = ((tick_mid[i][0] + tick_mid[j][0]) / 2, (tick_mid[i][1] + tick_mid[j][1]) / 2)
                    dd = math.dist(mid, (t.x, t.y))
                    if dd < 1500 and (best is None or dd < best[0]):
                        best = (dd, tick_mid[i], tick_mid[j])
            if best:
                spreads.append((t, v, best[1], best[2]))

    # ── 2. Bar sets: spacing callout + its "L =" length text + a validated spread.
    spacing_specs = [(i, t, sp) for i, (t, sp) in enumerate(specs) if sp.spacing and not sp.count]
    used_specs = set()
    if lengths and spacing_specs:
        cost_l = [[math.dist((t.x, t.y), (lt.x, lt.y)) for lt, _ in lengths] for _, t, _ in spacing_specs]
        with_len = _greedy_match(cost_l, 1000)  # spec row -> length index
        rows = sorted(with_len)
        spread_of: Dict[int, int] = {}
        if spreads and rows:
            # A long spread line passes near many callouts; the bar marker on it (a small circle where
            # the representative bar crosses) pins it to one place, so match callouts to that.
            anchors = [_spread_anchor(a, b, markers) for (_, _, a, b) in spreads]
            cost = [[(math.dist((spacing_specs[r][1].x, spacing_specs[r][1].y), anc) if anc
                      else _seg_dist((spacing_specs[r][1].x, spacing_specs[r][1].y), a, b))
                     for (_, _, a, b), anc in zip(spreads, anchors)] for r in rows]
            spread_of = {rows[k]: j for k, j in _greedy_match(cost, 4000).items()}
        for k, (lt, _) in enumerate(lengths):
            if k not in set(with_len.values()):
                res.unused.append(_unused(lt, s, "bar length with no bar callout next to it"))
        for r in rows:
            idx, st, sp = spacing_specs[r]
            used_specs.add(idx)  # a callout with its own bar length is a bar set, never a mesh
            length_mm = lengths[with_len[r]][1]
            n_faces = 2 if sp.face == "TB" else 1
            lt = lengths[with_len[r]][0]
            if r in spread_of:
                spread_mm = spreads[spread_of[r]][1]
                ea, eb = spreads[spread_of[r]][2], spreads[spread_of[r]][3]
                n = int(math.floor(spread_mm / sp.spacing)) + 1
                w = n * n_faces * length_mm / 1000 * sp.kg_per_m
                res.measured.append({
                    "kind": "bar_set", "text": st.text, "layer": st.layer, "dia": sp.dia,
                    "spacing_mm": sp.spacing, "count": n * n_faces, "length_m": length_mm / 1000,
                    "spread_mm": spread_mm, "weight_kg": w, "x": st.x / s, "y": st.y / s,
                    "geom": {"spread": [[ea[0] / s, ea[1] / s], [eb[0] / s, eb[1] / s]],
                             "length_text": [lt.x / s, lt.y / s]},
                    "note": f"{n * n_faces} x T{sp.dia} x {length_mm / 1000:g} m "
                            f"(spread {spread_mm} / {sp.spacing} + 1)",
                })
            else:
                n = int(math.floor(1000 / sp.spacing)) + 1
                w = n * n_faces * length_mm / 1000 * sp.kg_per_m
                res.estimated.append({
                    "kind": "bar_set", "text": st.text, "layer": st.layer, "dia": sp.dia,
                    "spacing_mm": sp.spacing, "count": n * n_faces, "length_m": length_mm / 1000,
                    "weight_kg": w, "x": st.x / s, "y": st.y / s,
                    "note": "spread not found: 1 m assumed",
                })

    # ── 3. Counted bars: count x drawn bar line next to the callout.
    counted = [(i, t, sp) for i, (t, sp) in enumerate(specs) if sp.count and i not in used_specs]
    bar_lines = [l for l in lines if 300 <= math.dist(l[0], l[1]) <= 15000]
    if counted:
        cost = [[_seg_dist((t.x, t.y), a, b) for a, b, _ in bar_lines] for _, t, _ in counted]
        m = _greedy_match(cost, 600) if bar_lines else {}
        for row, (idx, t, sp) in enumerate(counted):
            n_faces = 2 if sp.face == "TB" else 1
            n = sp.count * n_faces
            if row in m:
                a, b, _ = bar_lines[m[row]]
                L = math.dist(a, b)
                res.measured.append({
                    "kind": "counted", "text": t.text, "layer": t.layer, "dia": sp.dia, "count": n,
                    "length_m": L / 1000, "weight_kg": n * L / 1000 * sp.kg_per_m,
                    "x": t.x / s, "y": t.y / s,
                    "geom": {"bar": [[a[0] / s, a[1] / s], [b[0] / s, b[1] / s]]},
                    "note": f"{n} x T{sp.dia} x {L / 1000:.2f} m (drawn bar)",
                })
            else:
                L = 6000.0
                res.estimated.append({
                    "kind": "counted", "text": t.text, "layer": t.layer, "dia": sp.dia, "count": n,
                    "length_m": L / 1000, "weight_kg": n * L / 1000 * sp.kg_per_m,
                    "x": t.x / s, "y": t.y / s,
                    "note": f"{n} x T{sp.dia}, no bar line found: 6 m assumed",
                })
            used_specs.add(idx)

    # ── 4. Meshes: spacing callouts with no length/spread, spread over their slab region.
    mesh = [(t, sp) for i, (t, sp) in enumerate(specs) if i not in used_specs and sp.spacing]
    regions = _slab_regions(msp, s, texts, [t for t, _ in mesh])
    if mesh:
        by_region: Dict[int, Dict[str, Dict[Tuple[int, int], _Text]]] = {}
        for t, sp in mesh:
            rid = _region_of(regions, (t.x, t.y))
            if rid is None:
                res.estimated.append({
                    "kind": "mesh", "text": t.text, "layer": t.layer, "dia": sp.dia,
                    "spacing_mm": sp.spacing, "weight_kg": 0.0, "x": t.x / s, "y": t.y / s,
                    "note": "mesh label outside any closed slab outline: area needed",
                })
                continue
            faces = ["T", "B"] if sp.face == "TB" else [sp.face or "B"]
            for f in faces:
                by_region.setdefault(rid, {}).setdefault(f, {})[(sp.dia, sp.spacing)] = t
        for rid, faces in by_region.items():
            area_m2 = regions[rid]["area_mm2"] / 1e6
            for f, distinct in faces.items():
                ways = 2 if len(distinct) == 1 else 1
                for (dia, spacing), t in distinct.items():
                    kg_m = dia * dia * KG_PER_M_FACTOR
                    w = area_m2 * ways * kg_m * 1000 / spacing
                    res.measured.append({
                        "kind": "mesh", "text": t.text, "layer": t.layer, "dia": dia,
                        "spacing_mm": spacing, "face": f, "directions": ways,
                        "area_m2": round(area_m2, 2), "weight_kg": w,
                        "length_m": area_m2 * ways * 1000 / spacing,
                        "x": t.x / s, "y": t.y / s, "region": rid,
                        "note": f"T{dia}@{spacing} {'top' if f == 'T' else 'bottom'} "
                                f"{'both ways' if ways == 2 else 'one way'} over {area_m2:.1f} m2",
                    })
        res.notes.append(
            "Mesh areas are plan areas of the closed slab outline (inclined stair flights are not "
            "lengthened); laps and hooks are covered by the slab uplift factor."
        )
    res.regions = [_export_region(i, r, s) for i, r in enumerate(regions)]
    for item in res.measured:
        if item["kind"] == "mesh":
            item["in_slab"] = True
            item["total_length_m"] = item["length_m"]
        else:
            item["in_slab"] = _region_of(regions, (item["x"] * s, item["y"] * s)) is not None
            item["total_length_m"] = item["length_m"] * item["count"]
    return res


def _slab_regions(msp, s: float, texts: List[_Text], mesh_texts: List[_Text]) -> List[Dict]:
    """Closed slab outlines from floor/slab layers.

    Each outline's inner faces are either part of the slab (a drop panel or thickness zone with
    only a number in it), a separately labelled zone (stairs, with their own mesh label), or a void.
    """
    try:
        from shapely.geometry import LineString, Point, Polygon
        from shapely.ops import polygonize, unary_union
    except Exception:
        return []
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
            segs.append(LineString([(a.x * s, a.y * s), (b.x * s, b.y * s)]))
        elif et in ("LWPOLYLINE",):
            pts = [(p[0] * s, p[1] * s) for p in e.get_points("xy")]
            if e.closed and pts:
                pts.append(pts[0])
            if len(pts) >= 2:
                segs.append(LineString(pts))
    if not segs:
        return []
    faces = [f for f in polygonize(unary_union(segs)) if f.area > 1e6]  # > 1 m2
    faces.sort(key=lambda p: -p.area)
    pts = [(Point(t.x, t.y), t) for t in texts]
    regions: List[Dict] = []
    claimed = set()
    for i, f in enumerate(faces):
        if i in claimed:
            continue
        outer = Polygon(f.exterior)
        if outer.area < 20e6:  # an outline under 20 m2 is a zone of a bigger slab, not a slab
            continue
        net = outer.area
        holes = []
        voids = []
        for j, g in enumerate(faces):
            if j == i or j in claimed or not outer.contains(g.representative_point()):
                continue
            claimed.add(j)
            near = g.buffer(300)  # thickness tags are often placed on the edge of their zone
            has_mesh = any(g.contains(Point(t.x, t.y)) for t in mesh_texts)
            has_tag = any(_NUMBER_RE.match(t.text) for p, t in pts if near.contains(p))
            if has_mesh:
                net -= g.area
                holes.append(g)
                regions.append({"poly": g, "area_mm2": g.area, "zone": True})
            elif not has_tag:
                net -= g.area  # void (stair well, shaft, opening)
                holes.append(g)
                voids.append(g)
        regions.append({"poly": outer, "holes": holes, "voids": voids, "area_mm2": net})
    return regions


def _unused(t: _Text, s: float, reason: str) -> Dict:
    return {"text": t.text, "layer": t.layer, "x": t.x / s, "y": t.y / s, "reason": reason}


def _export_region(rid: int, r: Dict, s: float) -> Dict:
    def ring(poly):
        return [[round(x / s, 3), round(y / s, 3)] for x, y in poly.exterior.coords]

    return {
        "id": rid,
        "zone": bool(r.get("zone")),
        "area_m2": round(r["area_mm2"] / 1e6, 2),
        "poly": ring(r["poly"]),
        "voids": [ring(v) for v in r.get("voids", [])],
        "holes": [ring(h) for h in r.get("holes", [])],
    }


def _region_of(regions: List[Dict], xy) -> Optional[int]:
    if not regions:
        return None
    from shapely.geometry import Point

    p = Point(*xy)
    best = None
    for i, r in enumerate(regions):
        if r["poly"].contains(p) and not any(h.contains(p) for h in r.get("holes", [])):
            if best is None or r["area_mm2"] < regions[best]["area_mm2"]:
                best = i
    return best
