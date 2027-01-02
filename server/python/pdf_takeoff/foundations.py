"""
What a foundation plan shows without a mark: tie beams as two parallel lines, and footings as a rectangle
of reinforced concrete inside one of plain concrete. Only their sizes are measured here; which type of the
schedule has that size is decided where the schedules of the whole set are known.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Dict, Iterable, List, Sequence, Tuple

from frames import Box, Turn

try:
    from shapely.geometry import Polygon
except ImportError:  # pragma: no cover - shapely is in requirements.txt
    Polygon = None

Line = Tuple[float, float, float, float]


def find_strips(lines: Iterable[Line], taken, k: float) -> List[dict]:
    """
    Two parallel lines 200 to 600 mm apart that run together: tie beams drawn without a mark. What is a
    strip by chance (the edges of a footing and of the plain concrete around it, a column) is left out.
    """
    by_angle: Dict[int, List[tuple]] = defaultdict(list)
    for q in lines:
        n = math.dist(q[:2], q[2:4])
        if n >= 700 * k:
            deg = math.degrees(math.atan2(q[3] - q[1], q[2] - q[0])) % 180
            by_angle[round(deg) % 180].append((deg, n, q))
    pairs = []
    for a, group in by_angle.items():
        turn = Turn(a)
        rows = []
        for deg, n, q in group + by_angle.get((a + 1) % 180, []):
            p0, p1 = turn.to(q[0], q[1]), turn.to(q[2], q[3])
            rows.append(((p0[1] + p1[1]) / 2, min(p0[0], p1[0]), max(p0[0], p1[0]), deg, n, q[:4]))
        rows.sort()
        for i, r in enumerate(rows):
            for s in rows[i + 1:]:
                gap = s[0] - r[0]
                if gap > 620 * k:
                    break
                if gap < 190 * k or abs((r[3] - s[3] + 90) % 180 - 90) > 0.6:
                    continue
                lo, hi = max(r[1], s[1]), min(r[2], s[2])
                long = max(r[2] - r[1], s[2] - s[1])
                if hi - lo < max(700 * k, 0.75 * long):
                    continue
                outer = r if r[1] < s[1] else s
                left, right = abs(r[1] - s[1]), abs(r[2] - s[2])
                if min(left, right) > 0.7 * gap and outer[2] > hi and max(left, right) < 1.4 * gap:
                    continue  # one rectangle around another
                # the slope of the lines themselves makes their distance exact
                width = gap * math.cos(math.radians((r[3] - a + 90) % 180 - 90))
                pairs.append((long - (hi - lo), r[5], s[5], turn, (lo, r[0], hi, s[0]), width, (r[4] + s[4]) / 2))
    out, used = [], set()
    shapes: List = []
    for _, one, two, turn, strip, width, length in sorted(pairs, key=lambda p: (p[0], p[1])):
        shape = Polygon(turn.quad(strip))
        if one in used or two in used or (taken is not None and shape.intersection(taken).area > 0.5 * shape.area):
            continue
        if any(shape.intersection(o).area > 0.5 * min(shape.area, o.area) for o in shapes):
            continue
        used |= {one, two}
        shapes.append(shape)
        out.append({"width_mm": round(width / k), "length_mm": round(length / k), "bbox": [round(v, 1) for v in turn.box(strip)]})
    return out[:300]


def _corners(level: List[tuple], upright: List[tuple], tol: float) -> List[tuple]:
    """Where the end of a level line meets the end of an upright one: the point, and which way the two lines leave it."""
    ends: Dict[Tuple[int, int], List[tuple]] = defaultdict(list)
    for y, lo, hi in level:
        for x, way in ((lo, 1), (hi, -1)):
            ends[(round(x / tol), round(y / tol))].append((x, y, way))
    out = []
    for x, lo, hi in upright:
        for y, way in ((lo, 1), (hi, -1)):
            cx, cy = round(x / tol), round(y / tol)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for ex, ey, e_way in ends.get((cx + dx, cy + dy), ()):
                        if abs(ex - x) <= tol and abs(ey - y) <= tol:
                            out.append((x, ey, e_way, way))
    return sorted(set(out))


def find_footprints(level: List[tuple], upright: List[tuple], turn: Turn, k: float) -> List[dict]:
    """
    Footings without a mark: reinforced concrete with plain concrete the same distance outside it on all
    sides. Tie beams and neighbours break the lines, so they are found by their corners: outside corners
    (the plain concrete's corner lies away from both lines) of which at least three must be drawn.
    Lines are (position, from, to), level or upright in the direction of `turn`.
    """
    tol = max(15 * k, 0.4)
    corners = _corners(level, upright, tol)
    at: Dict[Tuple[int, int], List[tuple]] = defaultdict(list)
    for c in corners:
        at[(round(c[0] / (600 * k)), round(c[1] / (600 * k)))].append(c)
    found: Dict[Tuple[int, int], List[tuple]] = defaultdict(list)
    for x, y, h, v in corners:
        cx, cy = round(x / (600 * k)), round(y / (600 * k))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for px, py, ph, pv in at.get((cx + dx, cy + dy), ()):
                    out_x, out_y = (x - px) * h, (y - py) * v
                    if (ph, pv) == (h, v) and abs(out_x - out_y) <= tol and 90 * k <= out_x <= 600 * k:
                        found[(h, v)].append((x, y, out_x))
    options = []
    for (h, v) in ((1, 1), (1, -1)):
        for x, y, g in found[(h, v)]:
            for X, Y, G in found[(-h, -v)]:
                w, d = X - x, (Y - y) * v
                if abs(g - G) > tol or not (700 * k <= w <= 9000 * k and 700 * k <= d <= 9000 * k):
                    continue
                y0, y1 = min(y, Y), max(y, Y)
                n = sum(any(abs(a - cx) <= tol and abs(b - cy) <= tol and abs(c - g) <= tol for a, b, c in found[way])
                        for cx, cy, way in ((x, y0, (1, 1)), (X, y0, (-1, 1)), (x, y1, (1, -1)), (X, y1, (-1, -1))))
                options.append((-n, w * d, x, y0, X, y1, g))
    out: List[dict] = []
    for n, _, x0, y0, x1, y1, g in sorted(set(options)):
        box: Box = (x0, y0, x1, y1)
        size = sorted((round((x1 - x0) / k), round((y1 - y0) / k)), reverse=True)
        bbox = [round(q, 1) for q in turn.box(box)]
        if n > -3:  # two corners alone are often those of two footings
            continue
        if not any(math.dist(o["bbox"], bbox) < 60 * k for o in out):
            out.append({"size_mm": size, "plain_mm": round(g / k), "corners": -n, "bbox": bbox, "quad": [[round(c, 1) for c in p] for p in turn.quad(box)]})
    return out[:200]
