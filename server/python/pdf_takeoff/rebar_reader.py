#!/usr/bin/env python3
"""
Reads what a structural sheet says about steel: additional bars, mesh notes, beam marks with their
spans, footing and column marks, slab areas, levels and schedules. No AI and no weights: this module
reports what is printed and what it measured, the server's steel calculator does the rest.

Everything is in points of the upright page (pdf_extractor.open_pdf removes the page rotation).
Lengths in mm use the scale found from the sheet's own written dimensions, because a sheet printed
with margins is not at the scale its title says.

What could not be read is returned in `unread`, never guessed.
"""

from __future__ import annotations

import math
import re
from bisect import bisect_left, bisect_right
from collections import defaultdict
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from foundations import find_footprints, find_strips
from frames import Box, Turn, find_turns, nearest_turn, off_axis
from notation import (BEAM_RE, BOTH_RE, CM_BAR_RE, CM_RE, COLUMN_RE, COUNTED_RE, FOOTING_RE, FRAME_RE, LENGTH_RE, NUMBER_RE, SLAB_RE, SPACED_RE, WALL_RE,
                      LEVEL_RE, LEVEL_WORD_RE, TIE_MARK_RE, TIE_RE, TOC_RE, bar_of, clean_mark, western_digits)
from page_text import text_lines
from schedules import add_row_marks, parse_bars, read_schedule, read_shape_codes, read_standing_columns  # noqa: F401 - used through this module

try:
    from shapely.geometry import LineString, MultiPoint, Point, Polygon, box
    from shapely.ops import linemerge, polygonize, unary_union
    from shapely.prepared import prep
    from shapely.strtree import STRtree
    HAS_SHAPELY = True
except ImportError:  # pragma: no cover - shapely is in requirements.txt
    HAS_SHAPELY = False

MM_PER_PT = 25.4 / 72.0


class Seg:
    """A horizontal or vertical line: `c` across its direction, `lo`..`hi` along it."""
    __slots__ = ("horizontal", "c", "lo", "hi", "width", "color")

    def __init__(self, horizontal: bool, c: float, lo: float, hi: float, width: float, color: tuple):
        self.horizontal, self.c, self.lo, self.hi, self.width, self.color = horizontal, c, lo, hi, width, color

    @property
    def length(self) -> float:
        return self.hi - self.lo


class Text:
    __slots__ = ("text", "bbox", "horizontal", "index", "size", "angle", "long", "high")

    def __init__(self, text: str, bbox: Sequence[float], horizontal: bool, index: int,
                 angle: Optional[float] = None, long: Optional[float] = None, high: Optional[float] = None):
        self.text, self.bbox, self.horizontal, self.index = text, tuple(bbox), horizontal, index
        # as written, whichever way it is turned: direction in degrees, length and height
        self.angle = angle if angle is not None else (0.0 if horizontal else -90.0)
        self.size = (bbox[3] - bbox[1]) if horizontal else (bbox[2] - bbox[0])
        self.long = long if long is not None else ((bbox[2] - bbox[0]) if horizontal else (bbox[3] - bbox[1]))
        self.high = high if high is not None else self.size

    @property
    def x(self) -> float:
        return (self.bbox[0] + self.bbox[2]) / 2

    @property
    def y(self) -> float:
        return (self.bbox[1] + self.bbox[3]) / 2

    def along(self, horizontal: bool) -> float:
        return self.x if horizontal else self.y

    def across(self, horizontal: bool) -> float:
        return self.y if horizontal else self.x


def read_texts(page) -> List[Text]:
    return [Text(l["text"], l["bbox"], abs(math.cos(math.radians(l["angle"]))) >= 0.5, n, l["angle"], l["long"], l["size"])
            for n, l in enumerate(text_lines(page))]


def fill_points(items: Sequence[tuple]) -> List[Tuple[float, float]]:
    """Corners of a filled shape with straight sides; none when it has curves or many sides."""
    out: List[Tuple[float, float]] = []
    for i in items:
        if i[0] == "l":
            out += [(float(p[0]), float(p[1])) for p in i[1:3]]
        elif i[0] == "re":
            out += [(i[1].x0, i[1].y0), (i[1].x1, i[1].y0), (i[1].x1, i[1].y1), (i[1].x0, i[1].y1)]
        elif i[0] == "qu":
            out += [(float(p[0]), float(p[1])) for p in (i[1].ul, i[1].ur, i[1].lr, i[1].ll)]
        else:
            return []
    return out if len(out) <= 48 else []


def whole_fills(fills: List[dict]) -> List[dict]:
    """Programs fill a shape in triangles: those that share an edge and a colour are one shape again."""
    out, by_edge = [], {}
    parent: Dict[int, int] = {}

    def root(n: int) -> int:
        while parent[n] != n:
            n = parent[n]
        return n

    def triangles(f: dict) -> List[dict]:
        chunks = [f["points"][n:n + 6] for n in range(0, len(f["points"]), 6)]
        same = lambda a, b: abs(a[0] - b[0]) < 0.05 and abs(a[1] - b[1]) < 0.05
        if not chunks or not all(len(c) == 6 and same(c[1], c[2]) and same(c[3], c[4]) and same(c[5], c[0]) for c in chunks):
            return []
        return [{"points": c, "fill": f["fill"]} for c in chunks]

    parts = []
    pieces = []
    for f in fills:
        own = triangles(f)
        pieces += own
        if not own:
            out.append(f)
    for f in pieces:
        corners = sorted({(round(x, 1), round(y, 1)) for x, y in f["points"]})
        if len(corners) != 3:
            continue
        n = len(parts)
        parts.append(f)
        parent[n] = n
        for a, b in ((0, 1), (0, 2), (1, 2)):
            key = (corners[a], corners[b], f["fill"])
            if key in by_edge:
                parent[root(n)] = root(by_edge[key])
            by_edge[key] = n
    groups: Dict[int, List[dict]] = defaultdict(list)
    for n, f in enumerate(parts):
        groups[root(n)].append(f)
    for g in groups.values():
        pts = [p for f in g for p in f["points"]]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        out.append({"square": False, "fill": g[0]["fill"], "points": pts if len(g) <= 24 else [], "bbox": (min(xs), min(ys), max(xs), max(ys))})
    return out


def fills_rectangle(points: Sequence[Tuple[float, float]]) -> bool:
    """Do these corners, turned level, make one upright rectangle?"""
    if not HAS_SHAPELY or len({(round(x), round(y)) for x, y in points}) < 4:
        return False
    hull = MultiPoint(points).convex_hull
    x0, y0, x1, y1 = hull.bounds
    return hull.area >= 0.96 * (x1 - x0) * (y1 - y0) > 0


def read_lines(drawings: Iterable[dict]) -> Tuple[List[Seg], List[tuple], List[dict]]:
    """Straight lines along the page axes, all other lines, and filled shapes."""
    segs: List[Seg] = []
    slanted: List[tuple] = []
    fills: List[dict] = []
    for d in drawings:
        width = round(float(d.get("width") or 0), 2)
        color = tuple(round(c, 2) for c in (d.get("color") or ()))
        if d.get("fill") is not None:
            r = d["rect"]
            square = all(i[0] == "re" or (i[0] == "l" and (abs(i[1][0] - i[2][0]) <= 0.25 or abs(i[1][1] - i[2][1]) <= 0.25))
                         for i in d.get("items", []))
            fills.append({"square": square, "bbox": (r.x0, r.y0, r.x1, r.y1), "fill": tuple(round(c, 2) for c in d["fill"]),
                          "points": fill_points(d.get("items", []))})
        if not color:
            continue
        for item in d.get("items", []):
            pairs = []
            if item[0] == "l":
                pairs = [(item[1], item[2])]
            elif item[0] == "re":
                r = item[1]
                c = [(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)]
                pairs = [(c[i], c[(i + 1) % 4]) for i in range(4)]
            elif item[0] == "qu":
                q = item[1]
                c = [(q.ul.x, q.ul.y), (q.ur.x, q.ur.y), (q.lr.x, q.lr.y), (q.ll.x, q.ll.y)]
                pairs = [(c[i], c[(i + 1) % 4]) for i in range(4)]
            for a, b in pairs:
                ax, ay, bx, by = float(a[0]), float(a[1]), float(b[0]), float(b[1])
                off = max(0.25, 0.012 * math.dist((ax, ay), (bx, by)))  # drawn a hair off the axis
                if abs(ay - by) <= off and abs(ax - bx) > 0.05:
                    segs.append(Seg(True, (ay + by) / 2, min(ax, bx), max(ax, bx), width, color))
                elif abs(ax - bx) <= off and abs(ay - by) > 0.05:
                    segs.append(Seg(False, (ax + bx) / 2, min(ay, by), max(ay, by), width, color))
                elif math.dist((ax, ay), (bx, by)) > 0.5:
                    slanted.append((ax, ay, bx, by, width, color))
    fills = whole_fills(fills)
    for f in fills:
        f["square"] = f["square"] or fills_rectangle(f["points"])
    return segs, slanted, fills


def curve_lines(drawings: Iterable[dict]) -> List[tuple]:
    """Curves as short straight lines: the rounded corners of a floor."""
    out = []
    for d in drawings:
        color = tuple(round(c, 2) for c in (d.get("color") or ()))
        for i in d.get("items", []) if color else []:
            if i[0] != "c":
                continue
            pts = [tuple((1 - t) ** 3 * i[1][n] + 3 * (1 - t) ** 2 * t * i[2][n] + 3 * (1 - t) * t * t * i[3][n] + t ** 3 * i[4][n]
                         for n in (0, 1)) for t in (0, 0.25, 0.5, 0.75, 1)]
            out += [(*a, *b, round(float(d.get("width") or 0), 2), color) for a, b in zip(pts, pts[1:])]
    return out


def ring_points(drawings: Iterable[dict]) -> List[Tuple[float, float]]:
    """Middles of short strokes and curves: what circles are made of, however they are drawn."""
    out = []
    for d in drawings:
        for i in d.get("items", []):
            a, b = (i[1], i[2]) if i[0] == "l" else (i[1], i[4]) if i[0] == "c" else (None, None)
            if a is None or math.dist((a[0], a[1]), (b[0], b[1])) > 60:
                continue
            if i[0] == "l":
                out.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
            else:
                for t in (0.02, 0.25, 0.5, 0.75, 0.98):
                    u = 1 - t
                    out.append(tuple(u ** 3 * i[1][n] + 3 * u * u * t * i[2][n] + 3 * u * t * t * i[3][n] + t ** 3 * i[4][n]
                                     for n in (0, 1)))
    return out


def in_circle(x: float, y: float, size: float, points: Sequence[Tuple[float, float]], width: float = math.inf) -> bool:
    """Is a circle drawn around this text? Its strokes lie at one distance, on all sides, clear of the text."""
    least = min(0.8 * size, 0.7 * width)
    near = [(px - x, py - y) for px, py in points if abs(px - x) <= 3.5 * size and abs(py - y) <= 3.5 * size]
    # the text may sit a little beside the middle of its circle
    for ox, oy in [(0.0, 0.0)] + [(a * size, b * size) for a in (-0.12, 0, 0.12) for b in (-0.12, 0, 0.12) if a or b]:
        rings: Dict[int, set] = defaultdict(set)
        for px, py in near:
            d = math.hypot(px - ox, py - oy)
            if least <= d <= 3.2 * size:
                side = int((math.atan2(py - oy, px - ox) + math.pi) / (2 * math.pi) * 12) % 12
                rings[round(d)].add(side)
                rings[round(d) + 1].add(side)
        if any(len(v) >= (11 if ox or oy else 10) for v in rings.values()):
            return True
    return False


def in_diamond(x: float, y: float, size: float, slanted: Sequence[tuple]) -> bool:
    """Is a square standing on its corner drawn around this text? Four sloping lines, one on each side."""
    sides = set()
    for ax, ay, bx, by, *_ in slanted:
        if abs(ax - x) > 30 or abs(ay - y) > 30:
            continue
        n, d = math.dist((ax, ay), (bx, by)), math.dist(((ax + bx) / 2, (ay + by) / 2), (x, y))
        if 1.5 * size <= n <= 6 * size and abs(d - n / 2) <= 0.2 * n:
            sides.add(((ax + bx) / 2 > x, (ay + by) / 2 > y))
    return len(sides) == 4


def merge(intervals: Iterable[Tuple[float, float]], gap: float) -> List[List[float]]:
    out: List[List[float]] = []
    for lo, hi in sorted(intervals):
        if out and lo - out[-1][1] <= gap:
            out[-1][1] = max(out[-1][1], hi)
        else:
            out.append([lo, hi])
    return out


def by_position(segs: Iterable[Seg], tol: float = 0.4) -> Dict[float, List[Tuple[float, float]]]:
    """Lines lying on each other, whatever pieces they are drawn in: position -> intervals."""
    out: Dict[float, List[Tuple[float, float]]] = {}
    start = None
    for s in sorted(segs, key=lambda q: q.c):
        if start is None or s.c - start > tol:
            start = s.c
            out[start] = []
        out[start].append((s.lo, s.hi))
    return out


class Lines:
    """Lines of one direction, looked up by where they lie across it."""

    def __init__(self, segs: Iterable[Seg]):
        self.rows: Dict[int, List[Seg]] = defaultdict(list)
        for s in segs:
            self.rows[int(s.c // 2)].append(s)

    def near(self, c0: float, c1: float) -> List[Seg]:
        lo, hi = min(c0, c1), max(c0, c1)
        return [s for k in range(int(lo // 2), int(hi // 2) + 1) for s in self.rows.get(k, ()) if lo <= s.c <= hi]


def split_grid(segs: List[Seg]) -> Tuple[List[Seg], List[Tuple[bool, float, float, float]]]:
    """Take out the grid: dash-dot lines (long and short strokes in turn) that run far."""
    by_line: Dict[tuple, List[Seg]] = defaultdict(list)
    for s in segs:
        by_line[(s.horizontal, round(s.c, 1), s.width, s.color)].append(s)
    grid_ids = set()
    grids: List[Tuple[bool, float, float, float]] = []
    for (horizontal, c, _w, _col), group in by_line.items():
        group.sort(key=lambda s: s.lo)
        chain = [group[0]]
        chains = []
        for s in group[1:]:
            if 0.5 < s.lo - chain[-1].hi < 14:
                chain.append(s)
            else:
                chains.append(chain)
                chain = [s]
        chains.append(chain)
        for ch in chains:
            if len(ch) < 5:
                continue
            lengths = [s.length for s in ch]
            short = [v for v in lengths if v < 0.3 * max(lengths)]
            # dashes are all alike; a dash-dot line has dots between its strokes
            if len(short) < 0.3 * len(ch) or max(lengths) < 15 or ch[-1].hi - ch[0].lo < 120:
                continue
            grids.append((horizontal, c, ch[0].lo, ch[-1].hi))
            grid_ids.update(id(s) for s in ch)
    return [s for s in segs if id(s) not in grid_ids], grids


def from_centimetres(texts: List[Text]) -> List[Text]:
    """
    A sheet drawn in centimetres writes its dimensions with one decimal ("440.0") and its bars as
    "Ø12X707@18cm". Written again in mm, the way the rest of this module reads them.
    """
    written = [t for t in texts if CM_RE.match(t.text) and float(t.text) >= 100]
    if len(written) < 6 or any(NUMBER_RE.match(t.text) and int(t.text) >= 1000 for t in texts):
        return texts
    out: List[Text] = []
    copy = lambda t, text: Text(text, t.bbox, t.horizontal, t.index, t.angle, t.long, t.high)
    for t in texts:
        m = CM_BAR_RE.search(t.text)
        if CM_RE.match(t.text):
            out.append(copy(t, str(round(float(t.text) * 10))))
        elif m and (m["spacing"] or m["length"]):
            bar = f"{m['grade']}{m['dia']}"
            before, after = t.text[:m.start()].strip(), re.sub(r"^\s*c/c\b", "", t.text[m.end():], flags=re.IGNORECASE).strip()
            spaced = f"{bar}-{round(float(m['spacing']) * 10)}" if m["spacing"] else f"{m['count'] or 1}{bar}"
            out.append(copy(t, " ".join(x for x in (spaced, before, after) if x)))
            if m["length"]:
                out.append(copy(t, f"L={int(m['length']) * 10}"))
        else:
            out.append(t)
    return out


def find_scale(texts: List[Text], segs: List[Seg]) -> Optional[dict]:
    """
    Points per mm from the written dimensions: each number sits in the middle of two marks across its
    line; the spacing most numbers agree on is the scale. None without at least 3 agreeing numbers.
    """
    across = {True: Lines(s for s in segs if not s.horizontal), False: Lines(s for s in segs if s.horizontal)}
    votes: List[Tuple[float, int]] = []
    for t in texts:
        if not NUMBER_RE.match(t.text) or int(t.text) < 1000:
            continue
        mm = int(t.text)
        m, line = t.along(t.horizontal), t.across(t.horizontal)
        reach = mm * 72 / 25.4 / 20 / 2  # half the length at 1:20, the largest scale looked for
        marks = sorted({round(s.c, 1) for s in across[t.horizontal].near(m - min(reach, 900), m + min(reach, 900))
                        if s.lo - 2 <= line + 9 and s.hi + 2 >= line - 9 or s.lo - 14 <= line <= s.hi + 14})
        left = [c for c in marks if c < m - 3]
        right = [c for c in marks if c > m + 3]
        for a in left:
            b_target = 2 * m - a
            for b in right:
                if abs(b - b_target) <= 1.6:
                    k = (b - a) / mm
                    if 20 <= 1 / (k * MM_PER_PT) <= 500:
                        votes.append((math.log(k), t.index))
    if not votes:
        return None
    votes.sort()
    best: Tuple[int, float] = (0, 0.0)
    tol = 0.006
    j = 0
    for i in range(len(votes)):
        j = max(j, i)
        while j < len(votes) and votes[j][0] - votes[i][0] <= 2 * tol:
            j += 1
        n = len({v[1] for v in votes[i:j]})
        if n > best[0]:
            window = sorted(v[0] for v in votes[i:j])
            best = (n, window[len(window) // 2])
    if best[0] < 3:
        return None
    k = math.exp(best[1])
    return {"pt_per_mm": k, "ratio": round(1 / (k * MM_PER_PT), 1), "agreeing": best[0]}


def scale_from_bars(texts: List[Text], segs: List[Seg]) -> Optional[dict]:
    """
    Without dimensions that can be read: bars are drawn to scale beside their printed length ("L=3000").
    The scale that most of them agree on, at least four.
    """
    # bars are drawn heavier than everything beside them
    lines = {h: Lines(q for q in join_dashes((s for s in segs if s.horizontal == h and s.width >= 0.7), gap=9, loose=True) if q.length >= 20) for h in (True, False)}
    votes: List[Tuple[float, int]] = []
    for t in texts:
        m = LENGTH_RE.match(t.text)
        if not m:
            continue
        h, mm = t.horizontal, int(m.group(1))
        c, at = t.across(h), t.along(h)
        # letters of a stroke font in a row look like a short dashed line
        beside = [q for q in lines[h].near(c - 1.2 * t.size, c + 1.2 * t.size) if q.lo - 5 <= at <= q.hi + 5 and q.length >= 1.6 * t.long]
        for q in beside:
            ratio = mm / (q.length * MM_PER_PT)
            if 20 <= ratio <= 500:
                votes.append((math.log(ratio), t.index))
    votes.sort()
    best: Tuple[int, float] = (0, 0.0)
    for i, (v, _) in enumerate(votes):
        window = [q for q in votes[i:] if q[0] - v <= 0.12]
        n = len({q[1] for q in window})
        if n > best[0]:
            best = (n, window[len(window) // 2][0])
    return {"ratio": math.exp(best[1]), "agreeing": best[0]} if best[0] >= 4 else None


def fallback_scale(frames: List[tuple], stated: Optional[float], printed: Optional[float]) -> Optional[dict]:
    """
    The scale when the sheet has no dimensions that can be read: from the bars drawn beside their printed
    length, or the one in the title as the other sheets of the set show it was printed (`printed`: 1.1 when
    a sheet that says 1:100 is really at 1:110). The title alone proves nothing.
    """
    bars = max((r for r in (scale_from_bars(t, s) for t, s in frames) if r), key=lambda r: r["agreeing"], default=None)
    if bars:
        return {"pt_per_mm": 1 / (bars["ratio"] * MM_PER_PT), "ratio": round(bars["ratio"], 1), "agreeing": bars["agreeing"], "from": "bars"}
    if stated and printed:
        ratio = stated * printed
        return {"pt_per_mm": 1 / (ratio * MM_PER_PT), "ratio": round(ratio, 1), "agreeing": 0, "from": "set"}
    return None


def find_sets(texts: List[Text], segs: List[Seg], k: float, skip: set, dots: Sequence[Tuple[float, float]] = (),
              heads: Sequence[Box] = ()) -> List[dict]:
    """
    Additional bars: "T12-200" + "L =2400" beside a drawn bar, and the width printed on the arrow
    that crosses the bar. The width is taken from the order of the texts in the file and from where
    the numbers lie; the two end marks of its arrow, W apart, confirm it.
    """
    marks = {True: Lines(s for s in segs if s.horizontal and 2 < s.length < 16),
             False: Lines(s for s in segs if not s.horizontal and 2 < s.length < 16)}
    shafts = {True: Lines(s for s in segs if s.horizontal and s.length >= 16),
              False: Lines(s for s in segs if not s.horizontal and s.length >= 16)}
    numbers = [t for t in texts if NUMBER_RE.match(t.text) and 300 <= int(t.text) <= 20000]
    lengths = [t for t in texts if LENGTH_RE.match(t.text)]
    used_lengths: set = set()

    def confirmed(t: Text) -> Optional[Tuple[float, float, float]]:
        """The arrow of width text `t`: (line position, from, to) when its end marks are W apart."""
        w = int(t.text) * k
        h = t.horizontal
        m, c = t.along(h), t.across(h)
        best = None
        for s in shafts[h].near(c - 16, c + 16):
            if not (s.lo - 4 <= m <= s.hi + 4) or not (w * 0.5 <= s.length <= w * 1.06):
                continue
            ends = sorted({round(x.c, 2) for x in marks[not h].near(s.lo - 20, s.hi + 20)
                           if x.lo - 1 <= s.c <= x.hi + 1})
            for a in ends:
                for b in ends:
                    err = abs((b - a) - w) / w
                    if b > a and err <= 0.02 and a <= s.lo + 4 and b >= s.hi - 4 and (best is None or err < best[0]):
                        best = (err, s.c, a, b)
        return best[1:] if best else None

    arrows = {t.index: confirmed(t) for t in numbers}
    thin = {h: Lines(q for q in join_dashes((s for s in segs if s.horizontal == h), gap=0.5, loose=True) if 300 * k <= q.length <= 40000 * k) for h in (True, False)}

    def drawn_width(h: bool, axis: float, at: float, reach: float) -> Optional[int]:
        """The arrow that crosses the bar where a dot is drawn on it, measured from end to end."""
        found = set()
        for x, y in dots:
            along, across = (x, y) if h else (y, x)
            if abs(across - axis) > 3 or abs(along - at) > reach:
                continue
            for q in thin[not h].near(along - 1.5, along + 1.5):
                if q.lo - 1 <= across <= q.hi + 1:
                    lo, hi = q.lo, q.hi
                    for x0, y0, x1, y1 in heads:  # the line stops where a filled arrowhead begins
                        c0, c1, e0, e1 = (x0, x1, y0, y1) if h else (y0, y1, x0, x1)
                        if c0 - 1 <= q.c <= c1 + 1:
                            lo, hi = e0 if abs(e1 - q.lo) <= 1 else lo, e1 if abs(e0 - q.hi) <= 1 else hi
                    found.add((round(abs(along - at)), -round((hi - lo) / k)))
        return -min(found)[1] if found else None

    out: List[dict] = []
    for t in texts:
        m = SPACED_RE.match(t.text)
        if not m or t.index in skip:
            continue
        bar = bar_of(m)
        if not bar:
            continue
        h = t.horizontal
        # L = ... beside it, same direction
        near = [l for l in lengths if l.horizontal == h and l.index not in used_lengths
                and abs(l.across(h) - t.across(h)) < 3.2 * t.size
                and abs(l.along(h) - t.along(h)) < 14]
        near.sort(key=lambda l: (abs(l.index - t.index) != 1, abs(l.across(h) - t.across(h))))
        length = near[0] if near else None
        item = {**bar, "spacing": int(m.group("spacing")), "text": t.text, "horizontal": h,
                "both_faces": bool(BOTH_RE.search(m.group("rest"))),
                "length_mm": None, "width_mm": None, "width_from": None,
                "bbox": [round(v, 1) for v in t.bbox], "index": t.index, "indexes": [t.index]}
        if not length:
            out.append(item)
            continue
        used_lengths.add(length.index)
        item["length_mm"] = int(LENGTH_RE.match(length.text).group(1))
        item["indexes"].append(length.index)
        item["bbox"] = [round(v, 1) for v in (min(t.bbox[0], length.bbox[0]), min(t.bbox[1], length.bbox[1]),
                                              max(t.bbox[2], length.bbox[2]), max(t.bbox[3], length.bbox[3]))]
        axis = (t.across(h) + length.across(h)) / 2  # the bar is drawn between its two texts
        reach = item["length_mm"] * k + 12

        def crosses(n: Text) -> bool:
            a = arrows[n.index]
            return bool(a) and a[1] - 4 <= axis <= a[2] + 4 and abs(a[0] - t.along(h)) <= reach

        across = [n for n in numbers if n.horizontal != h]
        by_order = next((n for n in across if n.index == max(t.index, length.index) + 1
                         and math.dist((n.x, n.y), (t.x, t.y)) <= reach + int(n.text) * k), None)
        by_place = sorted((n for n in across if crosses(n)),
                          key=lambda n: abs(arrows[n.index][0] - t.along(h)))
        if by_order and crosses(by_order):
            item.update(width_mm=int(by_order.text), width_from="text and arrow", width_index=by_order.index)
        elif by_order:
            item.update(width_mm=int(by_order.text), width_from="text", width_index=by_order.index)
        elif by_place:
            item.update(width_mm=int(by_place[0].text), width_from="arrow", width_index=by_place[0].index)
        if dots:
            item["_drawn"] = drawn_width(h, axis, t.along(h), reach)
        out.append(item)
    # one arrow belongs to one bar: a width found only by place may not take another bar's
    owners: Dict[int, int] = defaultdict(int)
    for s in out:
        if s["width_mm"] and s["width_from"] != "arrow":
            owners[s["width_index"]] += 1
    for s in out:
        if s["width_from"] == "arrow" and owners[s["width_index"]]:
            s.update(width_mm=None, width_from=None)
            s.pop("width_index")
        drawn = s.pop("_drawn", None)
        if drawn and not s["width_mm"]:
            s.update(width_mm=drawn, width_from="drawn")
        if "width_index" in s:
            s["indexes"].append(s.pop("width_index"))
    taken = {n for s in out for n in s["indexes"]}
    dashed = {h: join_dashes(s for s in segs if s.horizontal == h) for h in (True, False)}
    for s in out:
        if not s["length_mm"]:
            s.update(drawn_bar(s, dashed[s["horizontal"]], [(n, arrows[n.index]) for n in numbers if n.index not in taken], k))
    return out


def drawn_bar(s: dict, lines: List[Seg], arrows: List[tuple], k: float) -> dict:
    """A bar without a printed length: the line drawn beside its note, and the width printed on the arrow it meets."""
    h = s["horizontal"]
    x0, y0, x1, y1 = s["bbox"]
    lo, hi, c0, c1 = (x0, x1, y0, y1) if h else (y0, y1, x0, x1)
    size = c1 - c0
    beside = [q for q in lines if 300 * k <= q.length <= 6000 * k and min(abs(q.c - c0), abs(q.c - c1)) <= 0.6 * size
              and min(q.hi, hi) - max(q.lo, lo) >= 0.5 * (hi - lo)]
    if not beside:
        return {}
    bar = min(beside, key=lambda q: min(abs(q.c - c0), abs(q.c - c1)))
    met = [(n, a) for n, a in arrows if a and n.horizontal != h and a[1] - 2 <= bar.c <= a[2] + 2 and bar.lo - 3 <= a[0] <= bar.hi + 3]
    if len({int(n.text) for n, _ in met}) != 1:
        return {}
    return {"drawn_length_mm": round(bar.length / k), "drawn_width_mm": int(met[0][0].text)}


def find_starters(sets: List[dict], texts: List[Text], k: float) -> None:
    """Stair starters: a row of crosses beside their note, one for each bar."""
    near = lambda s, t: math.dist((t.x, t.y), center(s["bbox"])) < 2000 * k
    for s in sets:
        if s["length_mm"] or not any(re.search(r"STARTER", t.text, re.IGNORECASE) and near(s, t) for t in texts):
            continue
        s["starter"] = True
        rows = [len(t.text.replace(" ", "")) for t in texts if re.fullmatch(r"(?:\+\s*){3,}", t.text) and near(s, t)]
        if len(rows) == 1:
            s["drawn_count"] = rows[0]


def center(bb: Sequence[float]) -> Tuple[float, float]:
    return (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2


THICKNESS_NOTE_RE = re.compile(r"\bSLAB\s+(?:THICKNESS|THK\.?)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(CM|MM)\b", re.IGNORECASE)
#: a plan of the foundations, also "FOUNDATION BOTTOM REINFORCEMENT"
BELOW_RE = re.compile(r"\b(FOUNDATIONS?|FOOTINGS?|RAFT)\b", re.IGNORECASE)


def find_counted(texts: List[Text], segs: List[Seg], k: float, skip: set) -> List[dict]:
    """Counted bars beside a drawn bar: "3T12 T&B". The length is that of the drawn line."""
    lines = {h: Lines(s for s in segs if s.horizontal == h ) for h in (True, False)}
    out = []
    for t in texts:
        m = COUNTED_RE.match(t.text)
        if not m or t.index in skip:
            continue
        bar = bar_of(m)
        if not bar:
            continue
        h = t.horizontal
        # bars are drawn heavier than outlines
        heavy = by_position(s for s in lines[h].near(t.across(h) - 3 * t.size, t.across(h) + 3 * t.size) if s.width >= 0.7)
        best = None
        for c, iv in heavy.items():
            for lo, hi in merge(iv, 1.0):
                if lo - 6 <= t.along(h) <= hi + 6 and hi - lo >= 500 * k:
                    d = abs(c - t.across(h))
                    if best is None or d < best[0]:
                        best = (d, hi - lo)
        printed = next((int(LENGTH_RE.match(l.text)[1]) for l in texts if l.bbox == t.bbox and LENGTH_RE.match(l.text)), None)  # "4Ø16X160cm"
        out.append({**bar, "count": int(m.group("count")), "faces": 2 if BOTH_RE.search(m.group("rest")) else 1, **({"printed": True} if printed else {}),
                    "length_mm": printed or (round(best[1] / k) if best else None), "text": t.text,
                    "horizontal": h, "bbox": [round(v, 1) for v in t.bbox], "index": t.index})
    return out


def find_mesh_notes(texts: List[Text]) -> Tuple[List[dict], set]:
    """"T10-200 TOP" over "T12-200 BOT", in one text or two."""
    faces = [(t, "top" if t.text.upper().startswith("TOP") else "bottom") for t in texts
             if re.match(r"^(TOP|BOT|BOTT|BOTTOM|BTM)\.?$", t.text, re.IGNORECASE)]
    layers = []
    used: set = set()
    for t in texts:
        m = SPACED_RE.match(t.text)
        bar = bar_of(m) if m else None
        if not bar:
            continue
        rest = re.sub(r"^\s*MM\b", "", m.group("rest").strip().upper()).strip()
        face = "top" if re.match(r"^TOP\b", rest) else "bottom" if re.match(r"^(BOT|BTM)", rest) else None
        short = {"T": "top", "B": "bottom"}.get(rest.strip("(). "))
        if not face and not rest:
            h = t.horizontal
            near = [(f, name) for f, name in faces if f.horizontal == h
                    and abs(f.across(h) - t.across(h)) < 0.6 * t.size
                    and abs(f.along(h) - t.along(h)) < 6 * t.size]
            if near:
                face = min(near, key=lambda q: abs(q[0].along(h) - t.along(h)))[1]
        if face or short:
            layers.append({**bar, "spacing": int(m.group("spacing")), "face": face or short, "t": t, "short": not face})
    # "T10@150 T" alone is an additional bar; over "T12@150 B" it is the mesh
    near = lambda a, b: a["face"] != b["face"] and a["t"].horizontal == b["t"].horizontal and math.dist((a["t"].x, a["t"].y), (b["t"].x, b["t"].y)) < 4 * a["t"].size
    lengths = [t for t in texts if LENGTH_RE.match(t.text)]
    layers = [l for l in layers if not l["short"] or (any(near(l, o) for o in layers) and not any(
        math.dist((n.x, n.y), (l["t"].x, l["t"].y)) < 3 * l["t"].size for n in lengths))]
    used.update(l["t"].index for l in layers)
    notes = []
    tops = [l for l in layers if l["face"] == "top"]
    bottoms = [l for l in layers if l["face"] == "bottom"]
    for top in tops:
        pair = [b for b in bottoms if math.dist((b["t"].x, b["t"].y), (top["t"].x, top["t"].y)) < 4 * top["t"].size]
        notes.append({"top": top, "bottom": pair[0] if pair else None})
        if pair:
            bottoms.remove(pair[0])
    notes += [{"top": None, "bottom": b} for b in bottoms]
    clean = lambda l: l and {x: l[x] for x in ("dia", "grade", "spacing")}
    return [{"top": clean(n["top"]), "bottom": clean(n["bottom"]),
             "horizontal": (n["top"] or n["bottom"])["t"].horizontal,
             "bbox": [round(v, 1) for v in (n["top"] or n["bottom"])["t"].bbox]} for n in notes], used


def mesh_of_stairs(mesh: List[dict], stairs: List[tuple], k: float) -> Tuple[List[dict], List[dict]]:
    """
    A stair has "T10-150 TOP" over "T16-150 BOT" of its own beside its flights, once along them and
    once across. They are bars of the stair, one layer each, when the floor has another mesh elsewhere.
    """
    at = lambda m: any(x0 - 1500 * k <= x <= x1 + 1500 * k and y0 - 1500 * k <= y <= y1 + 1500 * k
                       for x, y in [center(m["bbox"])] for x0, y0, x1, y1 in stairs)
    floor = [m for m in mesh if not at(m)]
    general = [(m["top"], m["bottom"]) for m in floor]
    if not floor or all((m["top"], m["bottom"]) in general for m in mesh):  # a note of the floor may stand beside a stair
        return mesh, []
    layers: Dict[tuple, dict] = {}
    for m in mesh:
        for face in ("top", "bottom") if at(m) else ():
            b = m[face]
            if b:
                layers.setdefault((face, m["horizontal"], b["dia"], b["spacing"]), {
                    **b, "text": f"{b['grade']}{b['dia']}-{b['spacing']} {'TOP' if face == 'top' else 'BOT'}", "length_mm": None, "width_mm": None, "width_from": None,
                    "both_faces": False, "horizontal": m["horizontal"], "stair": True, "stair_layer": True, "bbox": m["bbox"]})
    return floor, list(layers.values())


def mesh_by_direction(sets: List[dict]) -> Tuple[List[dict], List[dict]]:
    """A mesh written once along each direction ("T12/200 T" across and up, the same for B), not as one note."""
    found: Dict[tuple, List[dict]] = defaultdict(list)
    for s in sets:
        m = re.search(r"\d\s*(T|B)$", s["text"].strip().upper())
        if m and not s["length_mm"] and not s["stair"]:
            found[(m[1], s["dia"], s["grade"], s["spacing"])].append(s)
    both = {k: v for k, v in found.items() if len({s["horizontal"] for s in v}) == 2}
    sides = [k[0] for k in both]
    if not both or len(sides) != len(set(sides)):
        return [], sets
    used = [s for v in both.values() for s in v]
    layer = {k[0]: {"dia": k[1], "grade": k[2], "spacing": k[3]} for k in both}
    return [{"top": layer.get("T"), "bottom": layer.get("B"), "bbox": used[0]["bbox"],
             "notes": [s["bbox"] for s in used]}], [s for s in sets if not any(s is u for u in used)]


def outline_test(segs: List[Seg]):
    """Is the outline of a filled rectangle drawn as well? A section arrow has none."""
    lines = {h: Lines(s for s in segs if s.horizontal == h) for h in (True, False)}

    def outlined(bb: Sequence[float]) -> bool:
        sides = 0
        for h, c, lo, hi in ((True, bb[1], bb[0], bb[2]), (True, bb[3], bb[0], bb[2]),
                             (False, bb[0], bb[1], bb[3]), (False, bb[2], bb[1], bb[3])):
            drawn = merge(((max(s.lo, lo), min(s.hi, hi)) for s in lines[h].near(c - 0.8, c + 0.8)
                           if s.hi > lo and s.lo < hi), 0.8)
            sides += sum(b - a for a, b in drawn) >= 0.8 * (hi - lo)
        return sides >= 3

    return outlined


def find_columns(fills: List[dict], segs: List[Seg], k: float) -> List[Tuple[float, float, float, float]]:
    """Grey filled rectangles the size of a column, with their outline drawn (section arrows have none)."""
    outlined = outline_test(segs)
    out: List[Tuple[float, float, float, float]] = []
    for f in fills:
        if not f["square"] or not 0.3 <= sum(f["fill"]) / max(1, len(f["fill"])) <= 0.92:
            continue
        x0, y0, x1, y1 = f["bbox"]
        a, b = sorted(((x1 - x0) / k, (y1 - y0) / k))
        if 140 <= a <= 1500 and b <= 3000 and b <= 8 * a and outlined(f["bbox"]):
            out.append(f["bbox"])
    merged: List[Tuple[float, float, float, float]] = []
    for bb in sorted(set(out), key=lambda q: -(q[2] - q[0]) * (q[3] - q[1])):
        if not any(bb[0] >= m[0] - 1 and bb[1] >= m[1] - 1 and bb[2] <= m[2] + 1 and bb[3] <= m[3] + 1 for m in merged):
            merged.append(bb)
    return merged


OTHER_ELEMENT_RE = re.compile(
    r"\b(?:WALLS?|RAFT|PILES?|CORE|DOME|VAULT|RAMP|POST[- ]?TENSION\w*|HOLLOW|WAFFLE|RIBBED|HORDI|FLAT SLAB|DROP PANELS?|"
    r"TYPICAL\s+(?:FLOORS?|PLANS?|SLABS?)|TYP\.?\s+(?:FLOORS?|PLANS?|SLABS?)|REPEATED|FLOORS)\b|^(?:SW|RW|W)\s*-?\d{1,2}$|حائط|حوائط|جدار|لبشة|خوازيق|متكرر", re.IGNORECASE)


def mesh_drawn_out(mesh: List[dict], sets: List[dict], floor, k: float) -> Tuple[List[dict], List[dict]]:
    """
    The general mesh is sometimes drawn out once: its bars one after the other across the floor, lapping,
    each with its length. They are the mesh, not bars beside it. Returns (sets without them, them).
    """
    layers = {(m[f]["dia"], m[f]["spacing"]) for m in mesh for f in ("top", "bottom") if m[f]}
    x0, y0, x1, y1 = floor.bounds
    own: List[dict] = []
    for h, across in ((True, (x1 - x0) / k), (False, (y1 - y0) / k)):
        line = [s for s in sets if s["horizontal"] == h and s["length_mm"] and not s["width_mm"] and not s.get("stair") and (s["dia"], s["spacing"]) in layers]
        if len({(s["dia"], s["spacing"]) for s in line}) == 1 and 0.9 * across <= sum(s["length_mm"] for s in line) <= 1.25 * across:
            own += line
    return [s for s in sets if not any(s is o for o in own)], own


def find_other_elements(texts: List[Text], fills: List[dict], outlined, k: float) -> List[str]:
    """What is on a plan that this reader does not take off: words and marks for it, and filled shapes as long as a wall."""
    out = {t.strip()[:60] for t in (t.text for t in texts) if OTHER_ELEMENT_RE.search(t.strip())}
    for f in fills:
        if not f["square"] or not sum(f["fill"]) / max(1, len(f["fill"])) <= 0.92:
            continue
        a, b = sorted(((f["bbox"][2] - f["bbox"][0]) / k, (f["bbox"][3] - f["bbox"][1]) / k))
        if 120 <= a <= 600 and 1500 < b and b > 4 * a and outlined(f["bbox"]):
            out.add("a filled shape as long as a wall")
    return sorted(out)[:12]


def first_number(s: str, last: bool = False) -> int:
    nums = [int(x) for x in re.findall(r"\d+", s)]
    return max(nums) if last else nums[0]


def without_axes(segs: List[Seg], columns: List[tuple]) -> List[Seg]:
    """Axes drawn as plain lines: they lie on the middle of one column after the other, the edge of a beam does not."""
    def on_middle(s: Seg) -> bool:
        sides = ((y0, y1) if s.horizontal else (x0, x1) for x0, y0, x1, y1 in columns)
        return sum(abs(s.c - (c0 + c1) / 2) < 0.12 * (c1 - c0) for c0, c1 in sides) >= 2
    return [s for s in segs if not on_middle(s)]


def find_frames(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float) -> set:
    """
    "F-1" is a footing on a foundation plan and a frame on a floor: there the marks stand on the beams.
    The notes that are marks of frames, all of them or none.
    """
    marks = [t for t in texts if FRAME_RE.match(t.text)]
    if len(marks) < 3:
        return set()
    ids = {t.index for t in marks}
    on = [b for b in _find_beams(marks, segs, columns, k, {}, ids) if b.get("strip")
          and b["strip"][0] - 2 <= center(b["bbox"])[0] <= b["strip"][2] + 2 and b["strip"][1] - 2 <= center(b["bbox"])[1] <= b["strip"][3] + 2]
    return ids if len(on) >= 0.7 * len(marks) else set()


def find_beams(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float, frames: Iterable[int] = ()) -> List[dict]:
    """Beams of the view; beams under a slab are often drawn dashed, so a second look joins the dashes."""
    beams = find_drawn_beams(texts, segs, columns, k, frames)
    if all(b.get("length_clear_mm") is not None or b.get("piece_mm") or b.get("same_as") for b in beams):
        return beams
    whole = find_drawn_beams(texts, join_dashes(segs, gap=max(6.0, 250 * k), loose=True), columns, k, frames)
    found = lambda bs: sum(1 for b in bs if b.get("length_clear_mm"))
    return whole if found(whole) > found(beams) else beams


def find_drawn_beams(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float, frames: Iterable[int] = ()) -> List[dict]:
    """Marks without a size on the plan (tie beams, frames) first show their usual width."""
    first = _find_beams(texts, segs, columns, k, {}, frames)
    widths: Dict[str, List[int]] = defaultdict(list)
    for b in first:
        if b["b_mm"] is None and b.get("width_drawn_mm"):
            widths[b["mark"]].append(b["width_drawn_mm"])
    usual = {m: sorted(w)[len(w) // 2] for m, w in widths.items()}
    return _find_beams(texts, segs, columns, k, usual, frames) if usual else first


def _find_beams(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float, usual: Dict[str, int], frames: Iterable[int] = ()) -> List[dict]:
    """
    Beam marks and the span each one names. A beam is two parallel lines one beam width apart beside
    its mark; the span ends at the first column, or where both lines stop.
    """
    lines = {h: Lines(s for s in segs if s.horizontal == h) for h in (True, False)}
    out: List[dict] = []
    for t in texts:
        m = BEAM_RE.match(t.text)
        tie = TIE_RE.match(t.text)
        if not m and not tie and t.index not in frames:
            continue
        h = t.horizontal
        pos, c0 = t.along(h), t.across(h)
        tie = tie or (m and TIE_MARK_RE.match(m.group("mark")))
        beam = {"mark": m.group("mark") if m else clean_mark(t.text) if t.index in frames else t.text, "text": t.text,
                "b_mm": first_number(m.group("b"), last=True) if m else None,
                "h_mm": first_number(m.group("h"), last=True) if m else None,
                "stepped": bool(m and ("/" in m.group("b") or "/" in m.group("h"))),
                "tie": bool(tie), "horizontal": h, "bbox": [round(v, 1) for v in t.bbox]}
        cover = {c: merge(iv, max(0.8, 60 * k)) for c, iv in by_position(lines[h].near(c0 - 900 * k, c0 + 900 * k)).items()}

        def at(c: float) -> Optional[List[float]]:
            # the mark may sit a little past the end of a short beam
            slack = 0.5 * ((t.bbox[2] - t.bbox[0]) if h else (t.bbox[3] - t.bbox[1]))
            best = [iv for iv in cover[c] if iv[0] - slack <= pos <= iv[1] + slack and iv[1] - iv[0] >= 300 * k]
            return max(best, key=lambda iv: (iv[0] <= pos <= iv[1], iv[1] - iv[0])) if best else None

        cs = sorted(c for c in cover if at(c))
        best = None
        for i, a in enumerate(cs):
            for b in cs[i + 1:]:
                width = (b - a) / k
                if beam["b_mm"]:
                    err = abs(width - beam["b_mm"]) / beam["b_mm"]
                    if err > 0.05:
                        continue
                elif usual.get(beam["mark"]):
                    err = abs(width - usual[beam["mark"]]) / usual[beam["mark"]]
                    if err > 0.1:
                        continue
                elif not 180 <= width <= 650:
                    continue
                else:
                    err = 0.0
                ia, ib = at(a), at(b)
                lo, hi = max(ia[0], ib[0]), min(ia[1], ib[1])
                if hi - lo < 250 * k:
                    continue
                dist = 0 if a <= c0 <= b else min(abs(a - c0), abs(b - c0))
                score = (round(dist / (60 * k)), err)
                if best is None or score < best[0]:
                    best = (score, a, b, lo, hi)
        if not best:
            beam["length_clear_mm"] = None
            out.append(beam)
            continue
        _, a, b, lo, hi = best
        mid = min(max(pos, lo + 1), hi - 1)
        beam["width_drawn_mm"] = round((b - a) / k)

        def walk(sign: int) -> Tuple[float, Optional[tuple], str]:
            """From the mark to the end of the span: (face, column, what ends it)."""
            cols = []
            for col in columns:
                l0, l1, p0, p1 = (col[0], col[2], col[1], col[3]) if h else (col[1], col[3], col[0], col[2])
                if p1 > a + 0.25 * (b - a) and p0 < b - 0.25 * (b - a):
                    face = l0 if sign > 0 else l1
                    if (face - mid) * sign > -2:
                        cols.append((abs(face - mid), face, col))
            col = min(cols, key=lambda q: q[0]) if cols else None
            ends = []
            for c in (a, b):
                iv = cover[c]
                end = mid
                while True:  # follow the line over the gap a crossing beam leaves
                    nxt = [x for x in iv if x[0] - 0.8 <= end <= x[1] + 0.8]
                    e = (max(x[1] for x in nxt) if sign > 0 else min(x[0] for x in nxt)) if nxt else end
                    if abs(e - end) > 0.5:
                        end = e
                        continue
                    gap = [x for x in iv if 0 < ((x[0] - end) if sign > 0 else (end - x[1])) <= 450 * k]
                    if not gap:
                        break
                    end = min(x[0] for x in gap) if sign > 0 else max(x[1] for x in gap)
                ends.append(end)
            # at a corner one edge stops a beam width before the other; a longer one is another line
            near, far = sorted(ends, key=lambda e: e * sign)
            line_end = far if abs(far - near) <= max(700 * k, 1.5 * (b - a)) else near
            if col and (col[1] - line_end) * sign <= 60 * k:
                return col[1], col[2], "column"
            return line_end, None, "beam"

        end_hi, col_hi, kind_hi = walk(1)
        end_lo, col_lo, kind_lo = walk(-1)
        centre = lambda col: ((col[0] + col[2]) / 2 if h else (col[1] + col[3]) / 2)
        half = (b - a) / 2
        c_hi = centre(col_hi) if col_hi else end_hi + half
        c_lo = centre(col_lo) if col_lo else end_lo - half
        beam.update({
            "length_clear_mm": round((end_hi - end_lo) / k), "length_centre_mm": round((c_hi - c_lo) / k),
            "ends": [kind_lo, kind_hi],
            "strip": [round(v, 2) for v in ((end_lo, a, end_hi, b) if h else (a, end_lo, b, end_hi))],
        })
        out.append(beam)
    # which ends are carried on by another beam in the same line
    solved = [b for b in out if b.get("strip")]
    for b in solved:
        h = b["horizontal"]
        lo, hi = (b["strip"][0], b["strip"][2]) if h else (b["strip"][1], b["strip"][3])
        mid = (b["strip"][1] + b["strip"][3]) / 2 if h else (b["strip"][0] + b["strip"][2]) / 2
        cont = [False, False]
        for o in solved:
            if o is b or o["horizontal"] != h:
                continue
            olo, ohi = (o["strip"][0], o["strip"][2]) if h else (o["strip"][1], o["strip"][3])
            omid = (o["strip"][1] + o["strip"][3]) / 2 if h else (o["strip"][0] + o["strip"][2]) / 2
            if abs(omid - mid) > 200 * k:
                continue
            if abs(olo - hi) < 900 * k:
                cont[1] = True
            if abs(lo - ohi) < 900 * k:
                cont[0] = True
        b["continues"] = cont
    # two marks on one span, or one span inside another: count it once
    def run(q: dict) -> Tuple[float, float, float]:
        x0, y0, x1, y1 = q["strip"]
        return (x0, x1, (y0 + y1) / 2) if q["horizontal"] else (y0, y1, (x0 + x1) / 2)

    for b in sorted(solved, key=lambda q: -q["length_clear_mm"]):
        lo, hi, mid = run(b)
        for o in solved:
            if o is b or o.get("same_as") or not o["length_clear_mm"] or o["horizontal"] != b["horizontal"]:
                continue
            olo, ohi, omid = run(o)
            shared = min(hi, ohi) - max(lo, olo)
            if abs(omid - mid) < 100 * k and shared > 0.5 * (ohi - olo):
                if (hi - lo) - shared > 250 * k:
                    # it runs on past the other one: a short piece of its own that could not be told apart
                    b["length_clear_mm"] = b["length_centre_mm"] = None
                    b["piece_mm"] = round((hi - lo - shared) / k)
                else:
                    b["same_as"] = o["bbox"]
                break
    return out


def join_dashes(segs: Iterable[Seg], gap: float = 6.0, any_style: bool = False, loose: bool = False) -> List[Seg]:
    """Lines as a reader sees them: dashes and touching pieces of one line joined into one. `loose`: also when they lie a hair apart."""
    groups: Dict[tuple, List[Seg]] = defaultdict(list)
    start: Dict[tuple, float] = {}
    for s in sorted(segs, key=lambda q: q.c):
        pen = (s.horizontal,) + ((0, ()) if any_style else (s.width, s.color))
        if not loose:
            start[pen] = round(s.c, 1)
        elif pen not in start or s.c - start[pen] > 0.25:
            start[pen] = s.c
        groups[(pen[0], start[pen], *pen[1:])].append(s)
    out = []
    for (h, start_c, w, col), g in groups.items():
        c = max(g, key=lambda s: s.length).c if loose else start_c
        for lo, hi in merge(((s.lo, s.hi) for s in g), gap):
            out.append(Seg(h, c, lo, hi, w, col))
    return out


def without_dimensions(texts: List[Text], segs: List[Seg], k: float) -> List[Seg]:
    """The drawing without its dimension lines: lines that carry a number as long as they are."""
    lines = {h: Lines(s for s in segs if s.horizontal == h) for h in (True, False)}
    cut: Dict[int, List[Tuple[float, float]]] = defaultdict(list)
    for t in texts:
        if not re.match(r"^\d{2,5}$", t.text):
            continue
        half = int(t.text) * k / 2
        h = t.horizontal
        m, c = t.along(h), t.across(h)
        for s in lines[h].near(c - 1.3 * t.size, c + 1.3 * t.size):
            if s.width <= 0.6 and s.lo <= m - half + 3 and s.hi >= m + half - 3 and half > 0:
                cut[id(s)].append((m - half - 3, m + half + 3))
    out = []
    for s in segs:
        if id(s) not in cut:
            out.append(s)
            continue
        pos = s.lo
        for lo, hi in merge(cut[id(s)], 0):
            if lo - pos > 1:
                out.append(Seg(s.horizontal, s.c, pos, lo, s.width, s.color))
            pos = max(pos, hi)
        if s.hi - pos > 1:
            out.append(Seg(s.horizontal, s.c, pos, s.hi, s.width, s.color))
    return out


def find_openings(segs: List[Seg], slanted: List[tuple], k: float) -> List[Tuple[float, float, float, float]]:
    """Openings: rectangles with both diagonals drawn, whole or dashed."""
    tol = 60 * k
    usable = [s for s in join_dashes(segs, any_style=True) if 150 * k <= s.length]
    hs, vs = Lines(s for s in usable if s.horizontal), Lines(s for s in usable if not s.horizontal)
    strokes = []
    for ax, ay, bx, by, *_ in slanted:
        if ax > bx:
            ax, ay, bx, by = bx, by, ax, ay
        strokes.append(((ax + bx) / 2, (ay + by) / 2, math.atan2(by - ay, bx - ax), math.dist((ax, ay), (bx, by)),
                        ax, min(ay, by), bx, max(ay, by)))
    strokes.sort(key=lambda s: s[4])
    starts = [s[4] for s in strokes]

    def crossed(x0: float, y0: float, x1: float, y1: float) -> float:
        """How much of the shorter-drawn diagonal is there, 0 to 1."""
        w, h = x1 - x0, y1 - y0
        diag = math.hypot(w, h)
        drawn = {1: 0.0, -1: 0.0}
        for mx, my, ang, n, a0, b0, a1, b1 in strokes[bisect_left(starts, x0 - 1):bisect_right(starts, x1 + 1)]:
            if a1 > x1 + 1 or b0 < y0 - 1 or b1 > y1 + 1:
                continue
            for sign in (1, -1):
                line = math.atan2(h * sign, w)
                off = abs((mx - x0) * math.sin(line) - (my - (y0 if sign > 0 else y1)) * math.cos(line))
                if abs(ang - line) < 0.1 and off < 0.02 * diag + 0.5:
                    drawn[sign] += n
        return min(drawn.values()) / diag

    found = []
    seen = set()
    for row in list(vs.rows.values()):
        for v0 in row:
            for v1 in vs.near(v0.c + 150 * k, v0.c + 6000 * k):
                lo, hi = max(v0.lo, v1.lo), min(v0.hi, v1.hi)
                if hi - lo < 150 * k:
                    continue
                # an edge may stop a little short where a beam or column meets the corner
                across = sorted({round(s.c, 1) for s in hs.near(lo - tol, hi + tol)
                                 if min(s.hi, v1.c) - max(s.lo, v0.c) >= 0.6 * (v1.c - v0.c)})
                for a, b in ((a, b) for i, a in enumerate(across) for b in across[i + 1:] if b - a >= 150 * k):
                    key = (round(v0.c), round(a), round(v1.c), round(b))
                    if key in seen:
                        continue
                    seen.add(key)
                    share = crossed(v0.c, a, v1.c, b)
                    if share >= 0.25:
                        found.append((round(share, 2), v0.c, a, v1.c, b))
    # several rectangles around the same diagonals: the one they reach from corner to corner
    out: List[Tuple[float, float, float, float]] = []
    for _share, *o in sorted(found, key=lambda q: (-q[0], -(q[3] - q[1]) * (q[4] - q[2]))):
        if not any(min(o[2], q[2]) - max(o[0], q[0]) > tol and min(o[3], q[3]) - max(o[1], q[1]) > tol for q in out):
            out.append(tuple(o))
    return out


def find_stairs(segs: List[Seg], openings: List[tuple], k: float) -> List[Tuple[float, float, float, float]]:
    """
    Stairs: flights are equal lines one tread (230 to 330 mm) apart, five or more of them, or three
    beside another flight. A stair is the box around its flights and the well between them.
    """
    flights: List[Tuple[int, tuple]] = []
    lines = join_dashes(segs)
    for h in (True, False):
        groups: Dict[tuple, List[Seg]] = defaultdict(list)
        for s in lines:
            if s.horizontal == h and 700 * k <= s.length <= 2500 * k:
                groups[(round(s.lo / 3), round(s.hi / 3))].append(s)
        for g in groups.values():
            cs = sorted({round(s.c, 1) for s in g})
            run = [cs[0]]
            for c in cs[1:] + [math.inf]:
                if 230 * k <= c - run[-1] <= 330 * k:
                    run.append(c)
                    continue
                if len(run) >= 3:
                    lo, hi = min(s.lo for s in g), max(s.hi for s in g)
                    flights.append((len(run), (lo, run[0], hi, run[-1]) if h else (run[0], lo, run[-1], hi)))
                run = [c]
    near = lambda a, b: min(a[2], b[2]) - max(a[0], b[0]) > -300 * k and min(a[3], b[3]) - max(a[1], b[1]) > -300 * k
    stairs: List[List[float]] = []
    for n, bb in sorted(flights, reverse=True):
        hit = next((s for s in stairs if near(s, bb)), None)
        if hit:
            hit[:] = [min(hit[0], bb[0]), min(hit[1], bb[1]), max(hit[2], bb[2]), max(hit[3], bb[3])]
        elif n >= 5:
            stairs.append(list(bb))
    for st in stairs:
        for o in openings:
            if near(st, o) and (o[2] - o[0]) * (o[3] - o[1]) >= (1000 * k) ** 2:
                st[:] = [min(st[0], o[0]), min(st[1], o[1]), max(st[2], o[2]), max(st[3], o[3])]
    return [tuple(s) for s in stairs]


def find_outline(texts: List[Text], segs: List[Seg], beams: List[dict], columns: List[tuple], k: float):
    """
    The floor's edge. The lines the beam edges are drawn with close most of it; thinner lines are
    added only when they are needed to join every beam into one floor. Small gaps are closed by
    growing the lines, filling what they enclose and shrinking it back.
    """
    strips = [box(*b["strip"]) for b in beams if b.get("strip")]
    if not HAS_SHAPELY or len(strips) < 3:
        return None
    solid = unary_union(strips + [box(*c) for c in columns])
    share: Dict[float, float] = defaultdict(float)
    lines = {h: Lines(s for s in segs if s.horizontal == h) for h in (True, False)}
    for b in beams:
        if b.get("strip"):
            x0, y0, x1, y1 = b["strip"]
            sides = ((y0, x0, x1), (y1, x0, x1)) if b["horizontal"] else ((x0, y0, y1), (x1, y0, y1))
            for c, lo, hi in sides:
                for s in lines[b["horizontal"]].near(c - 0.5, c + 0.5):
                    share[s.width] += max(0.0, min(s.hi, hi) - max(s.lo, lo))
    total = sum(share.values()) or 1.0
    main = {w for w, v in share.items() if v >= 0.08 * total}
    drawn = [s for s in without_dimensions(texts, segs, k) if s.length >= 40 * k and
             (not s.color or sum(s.color) / len(s.color) < 0.3)]
    thinner = sorted({s.width for s in drawn if s.width < min(main or {0}) and s.width > 0}, reverse=True)
    steps = [main | set(thinner[:i]) for i in range(len(thinner) + 1)]
    best = None
    for n, widths in enumerate(steps):
        net = [LineString([(s.lo, s.c), (s.hi, s.c)] if s.horizontal else [(s.c, s.lo), (s.c, s.hi)])
               for s in drawn if s.width in widths]
        for gap in (40, 80, 150):
            grown = unary_union(net + [solid]).buffer(gap * k, join_style=2)
            parts = [Polygon(g.exterior) for g in getattr(grown, "geoms", [grown])]
            floor = unary_union(parts).buffer(-(gap + 60) * k, join_style=2).buffer(60 * k, join_style=2)
            pieces = [g for g in getattr(floor, "geoms", [floor]) if g.intersection(solid).area > 0.02 * solid.area]
            if not pieces:
                continue
            main_piece = max(pieces, key=lambda g: g.area)
            joined = main_piece.intersection(solid).area / solid.area
            if joined >= 0.97 and main_piece.area >= 0.6 * solid.convex_hull.area:
                return {"polygon": main_piece, "gap_mm": gap, "extra_lines": n}
            if best is None or main_piece.area > best.area:
                best = main_piece
    return None


def width_beside(bbox: Sequence[float], lines: List[tuple]) -> Optional[float]:
    """Width of the heaviest line that runs along a note: the bar it belongs to."""
    (x, y), high = center(bbox), min(bbox[2] - bbox[0], bbox[3] - bbox[1])
    at = LineString([(x - 1, y), (x + 1, y)])
    return max((q[4] for q in lines if LineString([q[:2], q[2:4]]).distance(at) < 1.2 * high), default=None)


def find_floor(lines: List[tuple], solid, inside: Sequence[Tuple[float, float]], k: float, notes: Sequence[Tuple[float, float]] = ()):
    """
    The floor's edge where beams do not frame it (flat slabs, buildings at an angle): the shape that the
    lines as heavy as the columns and beams enclose. It has to hold the columns, beams and mesh notes;
    thinner lines are added only when it does not. `lines` are (ax, ay, bx, by, width). Two roofs far apart
    on one plan are two shapes: then each has to hold a mesh note of its own (`notes`).
    """
    if not HAS_SHAPELY or (len(inside) < 3 and len(notes) < 2):
        return None
    near = prep(solid.boundary.buffer(0.6)) if not solid.is_empty else None
    share: Dict[float, float] = defaultdict(float)
    strings = [(q[4], LineString([q[:2], q[2:4]])) for q in lines]
    if near:
        for w, g in strings:
            if near.contains(g):
                share[w] += g.length
    total = sum(share.values())
    main = {w for w, v in share.items() if v >= 0.1 * total} if total else set()
    widths = sorted({w for w, _ in strings if w > 0}, reverse=True)
    least = min(main) if main else (widths[0] if widths else 0)
    points = [Point(*p) for p in inside]
    for w in [least] + [x for x in widths if x < least][:2]:
        net = [g for x, g in strings if x >= w]
        if not net:
            continue
        runs = linemerge(unary_union(net)) if len(net) > 1 else net[0]
        runs = list(getattr(runs, "geoms", [runs]))
        for gap in (40, 100, 200):
            # run by run: growing the whole network at once takes minutes on a busy plan
            grown = unary_union([g.buffer(gap * k, join_style=2, cap_style=2) for g in runs] + [solid.buffer(gap * k, join_style=2)])
            parts = unary_union([Polygon(g.exterior) for g in getattr(grown, "geoms", [grown])])
            # a dimension or grid line that sticks out is thin: it goes when the shape is shrunk and grown again
            floor = parts.buffer(-(gap + 250) * k, join_style=2).buffer(250 * k, join_style=2)
            pieces = [g for g in getattr(floor, "geoms", [floor]) if any(g.buffer(200 * k).contains(p) for p in points)]
            held = sum(any(g.buffer(200 * k).contains(p) for g in pieces) for p in points)
            own = len(pieces) > 1 and all(g.area >= 8 * (1000 * k) ** 2 and any(g.contains(Point(*n)) for n in notes) for g in pieces)
            if pieces and held >= 0.9 * len(points) and (own or len(points) >= 3 and sum(g.area for g in pieces) >= 0.5 * MultiPoint(points).convex_hull.area):
                return unary_union(pieces)
    return None


# ---------------------------------------------------------------------------------------------
# Schedules and notes
# ---------------------------------------------------------------------------------------------

def text_kind(text: str) -> Optional[str]:
    for kind, rx in (("bar", SPACED_RE), ("bar", COUNTED_RE)):
        m = rx.match(text)
        if m and bar_of(m):
            return kind
    if LENGTH_RE.match(text) or (NUMBER_RE.match(text) and 300 <= int(text) <= 20000):
        return "length"
    return None


def note_lines(texts: List[Text]) -> List[str]:
    """Written lines, joined where the file keeps them in pieces."""
    rows: List[List[Text]] = []
    for t in sorted((t for t in texts if t.horizontal), key=lambda t: (t.y, t.x)):
        if rows and abs(rows[-1][-1].y - t.y) < 3 and t.bbox[0] - rows[-1][-1].bbox[2] < 40 and t.x > rows[-1][-1].x:
            rows[-1].append(t)
        else:
            rows.append([t])
    lines = []
    for r in rows:
        line = western_digits("".join(t.text for t in r))
        lines.append(re.sub(r"\s+", " ", line))
    return lines


STEEL_WORD_RE = re.compile(r"\bBARS?\b|STIRRUP|\bLINKS?\b|BRANCH|REINF|REBAR|\bMESH\b|\bLAPS?\b|SPLICE|\bTYP", re.IGNORECASE)


def read_notes(lines: List[str]) -> dict:
    """Rules written on the sheet that change how bars are counted."""
    out: dict = {}
    for line in lines:
        m = re.search(r"SIDE BARS\s*(\d)\s*[TYØ](\d{1,2})\s*[-@]\s*(\d{2,3})\s*.*DEPTH.*?THAN\s*(\d{3,4})", line, re.IGNORECASE)
        if m:
            out["side_bars"] = {"count": int(m[1]), "dia": int(m[2]), "spacing": int(m[3]), "over_depth_mm": int(m[4]), "text": line}
        if re.search(r"C1\b.*EXTERNAL SPANS? ONLY", line, re.IGNORECASE):
            out["c1_external_only"] = {"text": line}
        m = re.search(r"WIDTH.*?(?:THAN|OVER)\s*(\d{3,4}).*?\b4 BRANCHES", line, re.IGNORECASE)
        if m:
            out["four_branches"] = {"from_width_mm": int(m[1]), "text": line}
        m = re.search(r"ALL TIE ?BEAMS ARE\s*\(?\s*([A-Z]{1,3}\s*\d{1,2}[A-Z]?)\b", line, re.IGNORECASE)
        if m:
            out["all_tie_beams"] = {"mark": clean_mark(m[1]), "text": line}
        m = re.search(r"FOUNDATION LEVEL IS\s*\(?\s*-?\s*(\d{1,2}(?:\.\d+)?)\s*M?\s*\)?\s*FROM GROUND FLOOR", line, re.IGNORECASE)
        if m:
            out["foundation_below_ground_m"] = {"value": float(m[1]), "text": line}
        if re.search(r"BROKEN BEAMS?", line, re.IGNORECASE):
            note = {"text": line}
            m = re.search(r"SIDE BARS\s*(\d)\s*[TYØ](\d{1,2})[\s\-@.]+(\d{2,3})\b", line, re.IGNORECASE)
            if m:
                note["side"] = {"count": int(m[1]), "dia": int(m[2]), "spacing": int(m[3])}
            out["broken_beams"] = note
    return out


SECTION_TITLE_RE = re.compile(r"^(?:TYP(?:ICAL|\.)?\s+)?(?:SECTION|SEC\.?|DETAIL)\s*\(?\s*[A-Z0-9]{1,3}(?:\s*-\s*[A-Z0-9]{1,3})?\s*\)?$", re.IGNORECASE)


def find_section_bars(texts: List[Text], taken: List[Sequence[float]]) -> Optional[dict]:
    """
    Bar notes outside every plan and table: the steel drawn in sections and details. It is often the same
    steel as on the plans, but not always (parapets, kerbs, beams without a mark), and code cannot tell.
    """
    free = lambda t: not any(b[0] <= t.x <= b[2] and b[1] <= t.y <= b[3] for b in taken)
    bars = [t for t in texts if text_kind(t.text) == "bar" and free(t)]
    if not bars:
        return None
    titles = [t for t in texts if SECTION_TITLE_RE.match(t.text.strip()) and free(t)]
    named = {min(titles, key=lambda q: math.hypot(q.x - t.x, q.y - t.y)).text.strip() for t in bars} if titles else set()
    return {"sections": sorted(named, key=lambda s: [int(x) for x in re.findall(r"\d+", s)]),
            "bars": sorted({t.text.strip() for t in bars}), "notes": len(bars),
            "bbox": [round(f(v), 1) for f, v in ((min, [t.bbox[0] for t in bars]), (min, [t.bbox[1] for t in bars]),
                                                 (max, [t.bbox[2] for t in bars]), (max, [t.bbox[3] for t in bars]))]}


# ---------------------------------------------------------------------------------------------
# One sheet
# ---------------------------------------------------------------------------------------------

def find_levels(texts: List[Text]) -> List[float]:
    """Printed levels of the concrete: "T.O.C (+3.90)", or the figure above or below "T.O.S"."""
    levels = [float(m.group(1)) for m in (TOC_RE.search(western_digits(t.text)) for t in texts) if m]
    figures = [(t, LEVEL_RE.match(western_digits(t.text.strip()))) for t in texts]
    figures = [(t, float(m.group(1))) for t, m in figures if m]
    for w in (t for t in texts if LEVEL_WORD_RE.match(t.text.strip())):
        near = [(math.dist((t.x, t.y), (w.x, w.y)), v) for t, v in figures if abs(t.x - w.x) < 4 * w.size and abs(t.y - w.y) < 2.5 * w.size]
        if near:
            levels.append(min(near)[1])
    return levels


FLOOR_SHORT = {"GF": "GROUND FLOOR", "SF": "SECOND FLOOR", "TF": "THIRD FLOOR", "RF": "ROOF FLOOR"}


def find_named_levels(texts: List[Text]) -> List[dict]:
    """A level mark with a floor's short name under or over it, as sections have them: "+7.90" and "SF"."""
    signed = [(t, float(western_digits(t.text.strip()))) for t in texts if re.fullmatch(r"[+-]\d{1,3}\.\d{2,3}", western_digits(t.text.strip()))]
    out = []
    for w in texts:
        floor = FLOOR_SHORT.get(w.text.strip().upper().replace(".", ""))
        near = [(math.dist((t.x, t.y), (w.x, w.y)), v) for t, v in signed if abs(t.x - w.x) < 4 * w.size and abs(t.y - w.y) < 2.5 * w.size] if floor else []
        if near:
            out.append({"title": floor, "levels": [min(near)[1]]})
    return out


def read_page(page, drawings: List[dict], views: List[dict], tables: List[dict], scales: Optional[List[dict]] = None,
              printed: Optional[float] = None, polygons: Sequence[dict] = ()) -> dict:
    """Everything this sheet says about steel, per plan view, plus its schedules and notes."""
    texts = from_centimetres(read_texts(page))
    printed_at: set = set()
    for t in list(texts):  # the same words printed twice on one spot are one note
        at = (t.text, round(t.x), round(t.y))
        if at in printed_at:
            texts.remove(t)
        printed_at.add(at)
    schedules = [s for s in (read_schedule(t, texts) for t in tables) if s]
    stated = next((s.get("ratio") for s in scales or [] if s.get("ratio")), None)
    lines = note_lines(texts)
    result = {"schedules": schedules, "shape_codes": read_shape_codes(tables), "notes": read_notes(lines),
              "note_lines": [x[:300] for x in lines if len(x.split()) >= 4 and STEEL_WORD_RE.search(x)][:80], "levels": find_named_levels(texts), "views": []}
    segs = slanted = fills = None
    if not any(s["kind"] == "column" for s in schedules) and sum(1 for t in texts if re.fullmatch(r"MAIN\s*BARS?", t.text.strip(), re.IGNORECASE)) >= 1:
        segs, slanted, fills = read_lines(drawings)
        standing = read_standing_columns(texts, segs, 1 / (stated * (printed or 1) * MM_PER_PT) if stated else None)
        if standing:
            schedules.append(standing)
    strokes: Optional[List[Tuple[float, float]]] = None
    plans: List[Sequence[float]] = []
    standing_at = [s["bbox"] for s in schedules if s["table_id"] == "standing"]
    in_schedule = lambda t: any(s["bbox"][0] <= t.x <= s["bbox"][2] and s["bbox"][1] <= t.y <= s["bbox"][3] for s in schedules)
    for v in views:
        title = v.get("title") or ""
        if re.search(r"SCHEDULE|SECTION|DETAIL|NOTE", title, re.IGNORECASE) and not re.search(r"\bPLAN\b", title, re.IGNORECASE):
            continue
        x0, y0, x1, y1 = v["bbox"]
        if not title and any(o is not v and o.get("title") and o["bbox"][0] <= x0 + 1 and o["bbox"][1] <= y0 + 1
                             and x1 <= o["bbox"][2] + 1 and y1 <= o["bbox"][3] + 1 for o in views):
            continue  # a piece of the plan around it, which reads it already
        inside = lambda x, y: x0 <= x <= x1 and y0 <= y <= y1
        vt = [t for t in texts if inside(t.x, t.y) and not in_schedule(t)]
        foundation = bool(re.search(r"(FOUNDATIONS?|FOOTINGS?)\b.*\bPLAN\b", title, re.IGNORECASE)) and v.get("kind_hint") == "plan"
        if re.search(r"\bPLAN\b", title, re.IGNORECASE) and find_levels(vt):
            result["levels"].append({"title": title, "levels": find_levels(vt)})
        if not any(SPACED_RE.match(t.text) or BEAM_RE.match(t.text) or TIE_RE.match(t.text) or COUNTED_RE.match(t.text)
                   or FOOTING_RE.match(t.text) or COLUMN_RE.match(t.text) for t in vt) and not foundation:
            continue
        if any(b[0] <= (x0 + x1) / 2 <= b[2] and b[1] <= (y0 + y1) / 2 <= b[3] for b in standing_at):
            continue  # the sketches of a column schedule
        if segs is None:
            segs, slanted, fills = read_lines(drawings)
        if strokes is None:
            strokes, curves, sections = ring_points(drawings), curve_lines(drawings), cut_sections(drawings, polygons)
        vs = [s for s in segs if inside(*((s.lo, s.c) if s.horizontal else (s.c, s.lo)))]
        view = read_view(vt, vs, [q for q in slanted if inside(q[0], q[1])],
                         [f for f in fills if inside(f["bbox"][0], f["bbox"][1])], stated, strokes, printed,
                         [q for q in curves if inside(q[0], q[1])], [q for q in sections if inside(*q[0])], foundation, bool(BELOW_RE.search(title)))
        # bars alone make no plan, nor does one beam: a wall or a detail drawn large, or without a name
        large = (view["scale"] or {}).get("ratio", 100) < 45
        is_plan = any(view["marks"].values()) or view["mesh"] or (view["beams"] and not large) or view.get("footprints")
        if not re.search(r"\bPLAN\b", title, re.IGNORECASE) and not is_plan and (not title or large):
            continue
        result["views"].append({"view_id": v["id"], "title": title, **view})
        plans.append(v["bbox"])
    result["section_bars"] = find_section_bars(texts, plans + [t["bbox"] for t in tables])
    return result


def find_drops(frames: List[Frame], bodies: List[List[Seg]], thickness: List[dict], k: float) -> List[dict]:
    """
    Drop panels: rectangles with their own thickness written in them, whole or dashed, where the slab is
    thicker than the thinnest figure. At the edge of a floor one side may be the edge itself, which runs on.
    """
    tol, out = 60 * k, []
    thickness = [t for t in thickness if t["mm"] > min(x["mm"] for x in thickness)]
    # a second time with wider gaps: notes, columns and dimensions are drawn over the dashes
    for f, body, gap in [(f, body, gap) for gap in (250 * k, 1000 * k) for f, body in zip(frames, bodies)]:
        lines = join_dashes((q for q in body if q.width <= 3), gap=gap, loose=True)
        sides = {h: [q for q in lines if q.horizontal == h and q.length >= 800 * k] for h in (True, False)}
        for t in thickness:
            if any(d["at"] == t["at"] for d in out):
                continue
            x, y = f.turn.to(*t["at"])
            best = None
            near = {h: [q for q in sides[h] if q.lo <= a + tol and q.hi >= a - tol and abs(q.c - c) <= 4500 * k]
                    for h, a, c in ((True, x, y), (False, y, x))}
            split = lambda h, c: ([q for q in near[h] if q.c < c], [q for q in near[h] if q.c > c])
            (above, below), (left, right) = split(True, y), split(False, x)
            fits = lambda q, lo, hi: 2 if abs(q.lo - lo) <= tol and abs(q.hi - hi) <= tol else 1 if q.lo <= lo + tol and q.hi >= hi - tol else 0
            for l in left:
                for r in right:
                    if not 1000 * k <= r.c - l.c <= 6000 * k:
                        continue
                    for a in above:
                        one = fits(a, l.c, r.c)
                        if not one:
                            continue
                        for b in below:
                            own = [one, fits(b, l.c, r.c), fits(l, a.c, b.c), fits(r, a.c, b.c)]
                            size = (r.c - l.c) * (b.c - a.c)
                            if 1000 * k <= b.c - a.c <= 6000 * k and 0 not in own and sum(own) >= 7 and (not best or size < best[0]):
                                best = (size, (l.c, a.c, r.c, b.c))
            if best:
                out.append({"mm": t["mm"], "at": t["at"], "quad": f.turn.quad(best[1])})
    return out


def thickness_areas(rest, rooms: List, thickness: List[dict], k: float, drops: Sequence[dict] = ()) -> List[dict]:
    """
    The slab area of each printed thickness, drop panels around columns first and on their own.
    The slab area of each printed thickness. A part between beams with one printed figure is certain;
    where a part has several figures, or none, every spot takes the nearest one (`split`).
    """
    if drops and HAS_SHAPELY:
        by_mm: Dict[int, Any] = {}
        for d in drops:
            by_mm[d["mm"]] = unary_union([g for g in (by_mm.get(d["mm"]), Polygon(d["quad"])) if g is not None])
        own = unary_union(list(by_mm.values()))
        others = [t for t in thickness if not own.contains(Point(*t["at"]))]
        cut = [p for g in rooms for d in [g.difference(own)] for p in getattr(d, "geoms", [d]) if p.area]
        m2 = lambda g: g.area / (k * 1000) ** 2
        out = []
        for mm, g in sorted(by_mm.items()):
            n = sum(d["mm"] == mm for d in drops)
            out.append({"mm": mm, "area_m2": round(m2(g.intersection(rest)), 3), "split": False, "drop": n})
            # the same figure without a closed rectangle is a drop as large as the others, unless it stands alone between beams
            alone = lambda t: any(p.contains(Point(*t["at"])) and m2(p) < 0.2 * m2(rest) and sum(p.contains(Point(*o["at"])) for o in others) == 1 for p in cut)
            loose = [t for t in others if t["mm"] == mm and not alone(t)]
            if loose and len(loose) < len(others):  # something has to say how thick the rest is
                others = [t for t in others if t not in loose]
                out.append({"mm": mm, "area_m2": round(len(loose) * m2(g) / n, 3), "split": True, "drop": len(loose)})
        left = m2(rest.difference(own))
        share = 1 - min(1, sum(x["area_m2"] for x in out if x["split"]) / left) if left else 0
        return out + [{**x, "area_m2": round(x["area_m2"] * share, 3)} for x in thickness_areas(rest.difference(own), cut, others, k)]
    if not thickness:
        return []
    if len({t["mm"] for t in thickness}) == 1:
        return [{"mm": thickness[0]["mm"], "area_m2": round(rest.area / (k * 1000) ** 2, 3), "split": False}]
    step = 200 * k
    figures = {id(g): {t["mm"] for t in thickness if g.contains(Point(*t["at"]))} for g in rooms}
    parts = [(prep(g), figures[id(g)]) for g in rooms]
    x0, y0, x1, y1 = rest.bounds
    spots: Dict[Tuple[int, bool], int] = defaultdict(int)
    inside = prep(rest)
    y = y0 + step / 2
    while y < y1:
        x = x0 + step / 2
        while x < x1:
            p = Point(x, y)
            if inside.contains(p):
                own = next((f for g, f in parts if g.contains(p)), None)
                mm = next(iter(own)) if own and len(own) == 1 else min(thickness, key=lambda t: math.dist(t["at"], (x, y)))["mm"]
                # over a beam there is no room: the figure of the nearest part is meant either way
                spots[(mm, own is not None and len(own) != 1)] += 1
            x += step
        y += step
    total = sum(spots.values()) or 1
    whole = rest.area / (k * 1000) ** 2
    return [{"mm": mm, "area_m2": round(whole * n / total, 3), "split": split} for (mm, split), n in sorted(spots.items())]


class Frame:
    """What lies in one direction of a plan, turned level: its notes, lines and filled shapes."""

    def __init__(self, turn: Turn, texts: List[Text], lines: List[tuple], segs: Optional[List[Seg]], fills: List[dict]):
        self.turn = turn
        if not turn.deg:
            self.texts, self.segs, self.slanted, self.fills = texts, segs or [], lines, fills
            return
        self.texts = []
        for t in texts:
            x, y = turn.to(t.x, t.y)
            level = abs(math.cos(math.radians(t.angle - turn.deg))) >= 0.5
            w, h = (t.long, t.high) if level else (t.high, t.long)
            self.texts.append(Text(t.text, (x - w / 2, y - h / 2, x + w / 2, y + h / 2), level, t.index))
        self.segs, self.slanted = [], []
        for ax, ay, bx, by, width, color in lines + [(q.lo, q.c, q.hi, q.c, q.width, q.color) if q.horizontal else
                                                     (q.c, q.lo, q.c, q.hi, q.width, q.color) for q in segs or []]:
            (ax, ay), (bx, by) = turn.to(ax, ay), turn.to(bx, by)
            off = max(0.25, 0.012 * math.dist((ax, ay), (bx, by)))
            if abs(ay - by) <= off and abs(ax - bx) > 0.05:
                self.segs.append(Seg(True, (ay + by) / 2, min(ax, bx), max(ax, bx), width, color))
            elif abs(ax - bx) <= off and abs(ay - by) > 0.05:
                self.segs.append(Seg(False, (ax + bx) / 2, min(ay, by), max(ay, by), width, color))
            else:
                self.slanted.append((ax, ay, bx, by, width, color))
        self.fills = []
        for f in fills:
            pts = [turn.to(*p) for p in f["points"]]
            if len(pts) < 4:
                continue
            x0, y0, x1, y1 = min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)
            self.fills.append({"square": fills_rectangle(pts),
                               "bbox": (x0, y0, x1, y1), "fill": f["fill"], "points": pts})


def small_marks(drawings_strokes: Sequence[Tuple[float, float]], fills: List[dict]) -> List[Tuple[float, float]]:
    """Dots that tie a bar to the arrow of its width: small filled shapes, and small circles."""
    dots = {(round((f["bbox"][0] + f["bbox"][2]) / 2, 1), round((f["bbox"][1] + f["bbox"][3]) / 2, 1)) for f in fills
            if f["bbox"][2] - f["bbox"][0] <= 9 and f["bbox"][3] - f["bbox"][1] <= 9}
    return sorted(dots)


def cut_sections(drawings: Iterable[dict], polygons: Iterable[dict]) -> List[List[tuple]]:
    """Outlines that may be columns though they have no fill: hatched shapes, and closed shapes on a column layer."""
    out = [[tuple(q) for q in p["points"]] for p in polygons if p.get("hatched")]
    drawings = list(drawings)
    out += hatched_shapes(drawings) if HAS_SHAPELY else []
    lines = [LineString([tuple(a) for a in i[1:3]]) for d in drawings
             if re.search(r"(^|[^A-Z])COL(S|UMN|UMNS)?([^A-Z]|$)", (d.get("layer") or "").upper()) and sum(d.get("color") or (1, 1, 1)) < 2.7
             for i in d.get("items", []) if i[0] == "l" and tuple(i[1]) != tuple(i[2])] if HAS_SHAPELY else []
    if lines:
        joined = unary_union([x.buffer(1, cap_style=3) for x in lines])  # also over the gaps of a dashed outline
        for g in getattr(joined, "geoms", [joined]):
            edge = g.minimum_rotated_rectangle.buffer(-1, join_style=2)
            # a closed outline, not figures written on that layer
            if not edge.is_empty and g.buffer(0.2).intersection(edge.exterior).length > 0.9 * edge.exterior.length:
                out.append(list(edge.exterior.coords)[:-1])
    return out


def hatched_shapes(drawings: Iterable[dict]) -> List[List[tuple]]:
    """Rectangles that are only filled with close sloping strokes, by their strokes: the ends lie on the outline."""
    by_angle: Dict[int, List[tuple]] = defaultdict(list)
    for d in drawings:
        if sum(d.get("color") or (1, 1, 1)) > 2.7:
            continue
        for i in d.get("items", []):
            if i[0] != "l":
                continue
            a, b = tuple(i[1]), tuple(i[2])
            deg = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180
            if 30 <= deg % 90 <= 60 and 0.2 < math.dist(a, b) <= 60:
                by_angle[round(deg / 2)].append((a, b))
    out = []
    for strokes in by_angle.values():
        if len(strokes) < 6 or len(strokes) > 30000:
            continue
        lines = [LineString(s) for s in strokes]
        joined = unary_union([x.buffer(1.3, cap_style=2, quad_segs=1) for x in lines])
        parts = list(getattr(joined, "geoms", [joined]))
        tree = STRtree(parts)
        own: Dict[int, List[tuple]] = defaultdict(list)
        for s, x in zip(strokes, lines):
            hit = tree.query(x.centroid, predicate="within")
            if len(hit):
                own[int(hit[0])] += s
        for n, ends in own.items():
            if len(ends) < 12:
                continue
            hull = MultiPoint(ends).convex_hull
            edge = hull.minimum_rotated_rectangle
            if edge.geom_type == "Polygon" and 15 < edge.area < 20000 and hull.area > 0.85 * edge.area and parts[n].area > 0.7 * edge.area:
                out.append(list(edge.exterior.coords)[:-1])
    return out


def cut_columns(sections: Sequence[List[tuple]], turns: List[Turn], k: float) -> List[List[Box]]:
    """The sections that have the size of a column, each in the direction it is drawn in."""
    out: List[List[Box]] = [[] for _ in turns]
    for points in sections:
        if not HAS_SHAPELY or len(points) < 4:
            continue
        area = Polygon(points).buffer(0).area
        for n, turn in enumerate(turns):
            q = [turn.to(*p) for p in points]
            b = (min(p[0] for p in q), min(p[1] for p in q), max(p[0] for p in q), max(p[1] for p in q))
            x, y = sorted(((b[2] - b[0]) / k, (b[3] - b[1]) / k))
            if 180 <= x <= 1000 and y <= min(3000, 8 * x) and area >= 0.85 * (b[2] - b[0]) * (b[3] - b[1]):
                out[n].append(b)
                break
    return out


def join_columns(found: List[List[Box]], turns: List[Turn]) -> List[List[Box]]:
    """A column belongs to the direction it is drawn in: one found twice is kept once."""
    seen: List[Tuple[float, float]] = []
    out = []
    for cols, turn in zip(found, turns):
        keep = []
        for c in cols:
            at = turn.back((c[0] + c[2]) / 2, (c[1] + c[3]) / 2)
            if all(math.dist(at, p) > 3 for p in seen):
                seen.append(at)
                keep.append(c)
        out.append(keep)
    return out


def read_view(texts: List[Text], segs: List[Seg], slanted: List[tuple], fills: List[dict], stated: Optional[float],
              strokes: Sequence[Tuple[float, float]] = (), printed: Optional[float] = None, curves: Sequence[tuple] = (),
              sections: Sequence[List[tuple]] = (), foundation: bool = False, below: bool = False) -> dict:
    unread: List[dict] = []
    # section and detail references ("F11" over its sheet number) are not marks
    sheet_refs = [t for t in texts if re.fullmatch(r"[A-Z]{1,3}-?\d{3,4}", t.text)]
    is_ref = lambda t: any(abs(r.x - t.x) < 20 and 0 < r.y - t.y < 2.5 * max(t.size, r.size) for r in sheet_refs)
    marks: Dict[str, List[dict]] = {"footing": [], "column": [], "slab": [], "wall": []}
    for t in texts:
        for kind, rx in (("footing", FOOTING_RE), ("column", COLUMN_RE), ("slab", SLAB_RE), ("wall", WALL_RE)):
            if rx.match(t.text) and not is_ref(t):
                marks[kind].append({"mark": clean_mark(t.text), "bbox": [round(v, 1) for v in t.bbox]})
    levels = find_levels(texts)
    # slab thickness: a number of 100 to 600 written in the middle of a circle or a diamond
    thickness = [{"mm": int(t.text), "at": [round(t.x, 1), round(t.y, 1)]} for t in texts
                 if re.fullmatch(r"[1-6]\d{2}", t.text) and (in_circle(t.x, t.y, t.size, strokes, t.long) or in_diamond(t.x, t.y, t.size, slanted))]
    if not thickness:  # one figure for the whole floor, written out: "SLAB THICKNESS 15cm"
        notes = [(t, m) for t in texts for m in [THICKNESS_NOTE_RE.search(t.text)] if m]
        written = {round(float(m.group(1)) * (10 if m.group(2).upper() == "CM" else 1)) for _, m in notes}
        if len(written) == 1 and 80 <= min(written) <= 600:
            thickness = [{"mm": min(written), "at": [round(notes[0][0].x, 1), round(notes[0][0].y, 1)]}]
    out = {"scale": None, "thickness": thickness, "marks": marks, "levels": levels, "mesh": [], "sets": [], "counted": [], "beams": [],
           "slab": None, "unread": unread}

    notes = [t for t in texts if text_kind(t.text) or BEAM_RE.match(t.text) or TIE_RE.match(t.text)]
    bare = foundation and not marks["footing"]  # the plan has no marks: its long lines say how it is turned
    long_lines = [math.degrees(math.atan2(q[3] - q[1], q[2] - q[0])) for q in slanted if math.dist(q[:2], q[2:4]) >= 40]
    turns = find_turns([t.angle for t in notes] + (long_lines if bare else []), slanted)
    own = [[] for _ in turns]
    for t in texts:
        own[nearest_turn(turns, t.angle) if len(turns) > 1 else 0].append(t)
    frames = [Frame(turn, own[n], slanted, segs, fills) for n, turn in enumerate(turns)]

    scale = max((x for x in (find_scale(f.texts, f.segs) for f in frames) if x), key=lambda x: x["agreeing"], default=None)
    if not scale:
        scale = fallback_scale([(f.texts, f.segs) for f in frames], stated, printed)
    if not scale:
        unread.append({"what": "scale", "reason": "fewer than 3 written dimensions agree with their lines"})
        return out
    k = scale["pt_per_mm"]
    out["scale"] = {**scale, "stated": stated,
                    "differs": bool(stated and abs(scale["ratio"] - stated) / stated > 0.02)}
    in_box = lambda bb, x, y, pad=0.0: bb[0] - pad <= x <= bb[2] + pad and bb[1] - pad <= y <= bb[3] + pad
    rounded = lambda bb: [round(v, 1) for v in bb]
    dots = small_marks(strokes, fills)
    mesh, sets, counted, beams, used = [], [], [], [], set()
    bodies = [split_grid(f.segs)[0] for f in frames]
    columns = join_columns([find_columns(f.fills, body, k) + own for f, body, own in zip(frames, bodies, cut_columns(sections, turns, k))], turns)
    openings, stairs = [], []  # as corner points on the page
    others: set = set()
    for n, (f, body, cols) in enumerate(zip(frames, bodies, columns)):
        turn = f.turn
        f_mesh, f_used = find_mesh_notes(f.texts)
        beam_lines = without_axes(body, cols) if any(FRAME_RE.match(t.text) for t in f.texts) else body
        frame_marks = find_frames(f.texts, beam_lines, cols, k) if not foundation else set()
        if frame_marks:
            bodies[n] = body = beam_lines
            marks["footing"] = [m for m in marks["footing"] if not FRAME_RE.match(m["mark"])]
        f_beams = find_beams(f.texts, body, cols, k, frame_marks)
        others.update(find_other_elements(f.texts, f.fills, outline_test(body), k))
        f_openings = find_openings(body, f.slanted, k) if not turn.deg or f.texts else []
        f_stairs = find_stairs(body, f_openings, k)
        heads = [x["bbox"] for x in f.fills if sum(x["fill"]) < 0.3 and max(x["bbox"][2] - x["bbox"][0], x["bbox"][3] - x["bbox"][1]) <= 20]
        f_sets = find_sets(f.texts, body, k, f_used, [turn.to(*d) for d in dots], heads)
        for x in f_sets:
            cx, cy = center(x["bbox"])
            x["stair"] = any(in_box(st, cx, cy, 600 * k) for st in f_stairs) and not x["length_mm"]
            x.pop("index", None)
        # the other flight of a stair has the same note
        for x in f_sets:
            if not x["length_mm"] and "drawn_length_mm" not in x and not x["stair"] and any(
                    o["stair"] and o["text"] == x["text"] and math.dist(center(o["bbox"]), center(x["bbox"])) <= 4000 * k for o in f_sets):
                x["stair"] = x["stair_by_note"] = True
        find_starters(f_sets, f.texts, k)
        if below:  # strips, laps and columns are dimensioned across the bars: only an arrow of its own says how wide a set is
            for x in f_sets:
                if x["width_from"] in ("text", "drawn"):
                    x.update(width_mm=None, width_from=None)
        f_counted = find_counted(f.texts, body, k, f_used)
        used |= f_used | {i for x in f_sets for i in x.pop("indexes")} | {c.pop("index") for c in f_counted}
        openings += [turn.quad(o) for o in f_openings]
        stairs += [turn.quad(o) for o in f_stairs]
        for x in f_mesh + f_sets + f_counted + f_beams:
            x["bbox"] = rounded(turn.box(x["bbox"])) if turn.deg else x["bbox"]
        for b in f_beams:
            if b.get("strip"):
                b["_solid"] = Polygon(turn.quad(b["strip"])) if HAS_SHAPELY else None
                if turn.deg:
                    b["turn"] = turn.deg
                    b["strip"] = [round(v, 2) for v in turn.box(b["strip"])]
            if b.get("same_as") and turn.deg:
                b["same_as"] = rounded(turn.box(b["same_as"]))
        for m in f_mesh:
            m["horizontal"] = m["horizontal"] != (45 < abs(turn.deg) % 180 < 135)
        mesh, sets, counted, beams = mesh + f_mesh, sets + f_sets, counted + f_counted, beams + f_beams
    mesh, stair_bars = mesh_of_stairs(mesh, [(min(x for x, _ in q), min(y for _, y in q), max(x for x, _ in q), max(y for _, y in q)) for q in stairs], k)
    sets += stair_bars
    for m in mesh:
        m.pop("horizontal")
    out["other_elements"] = sorted(others)[:12]
    column_boxes = [turn.box(c) for turn, cols in zip(turns, columns) for c in cols]
    out.update(mesh=mesh, sets=sets, counted=counted, beams=beams, columns=[rounded(c) for c in column_boxes],
               column_sizes=[sorted((round((c[2] - c[0]) / k), round((c[3] - c[1]) / k))) for cols in columns for c in cols])

    if len(marks["footing"]) >= 3 and not any(b["tie"] for b in beams) and HAS_SHAPELY:
        own = [Polygon(turn.quad(c)).buffer(1) for turn, cols in zip(turns, columns) for c in cols]
        dark = lambda c: not c or sum(c) / len(c) < 0.3
        solid_lines = [(q.lo, q.c, q.hi, q.c) if q.horizontal else (q.c, q.lo, q.c, q.hi) for q in without_dimensions(frames[0].texts, bodies[0], k) if dark(q.color)]
        out["strips"] = find_strips(solid_lines + [q[:4] for q in slanted if dark(q[5])], unary_union(own) if own else None, k)

    if stairs:  # for the picture of the drawing only
        out["stairs"] = [rounded((min(x for x, _ in q), min(y for _, y in q), max(x for x, _ in q), max(y for _, y in q))) for q in stairs]
    if foundation or marks["footing"]:
        joined = lambda f, h: [(c, lo, hi) for c, own in by_position((q for q in f.segs if q.horizontal == h), 0.3).items() for lo, hi in merge(own, 0.6) if hi - lo >= 150 * k]
        pads = [x for f in frames for x in find_footprints(joined(f, True), joined(f, False), f.turn, k)]
        if bare:
            out["footprints"] = pads
        elif pads:  # the marks say which footing it is; the outlines are only shown on the picture
            out["pads"] = [{"bbox": x["bbox"]} for x in pads]

    if not mesh:
        mesh, sets = mesh_by_direction(sets)
        out.update(mesh=mesh, sets=sets)
    single = [b for m in mesh for b in m.pop("notes", [])]  # each beside the one bar drawn for it

    # printed notes and numbers nothing above has used: what the AI may point at
    out["texts"] = [{"id": f"T{t.index}", "kind": kind, "text": t.text, "bbox": [round(v, 1) for v in t.bbox]}
                    for t in texts for kind in [text_kind(t.text)] if kind and t.index not in used]

    solids = [b.pop("_solid") for b in beams if "_solid" in b]
    if not (mesh or marks["slab"] or (thickness and any(not b["tie"] for b in beams))):
        return out
    floor = None
    if len(turns) == 1:
        outline = find_outline(texts, bodies[0], beams, columns[0], k)
        floor = outline and outline["polygon"]
    if floor is None and HAS_SHAPELY:
        quads = [Polygon(turn.quad(c)) for turn, cols in zip(turns, columns) for c in cols]
        black = lambda color: not color or sum(color) / len(color) < 0.3
        lines = [(*f.turn.back(*a), *f.turn.back(*b), q.width) for f, body in zip(frames, bodies)
                 for q in without_dimensions(f.texts, body, k) if q.length >= 40 * k and black(q.color)
                 for a, b in [((q.lo, q.c), (q.hi, q.c)) if q.horizontal else ((q.c, q.lo), (q.c, q.hi))]]
        level = lambda q: any(abs(off_axis(math.degrees(math.atan2(q[3] - q[1], q[2] - q[0])) - t.deg)) < 0.7 for t in turns)
        lines += [q[:5] for q in slanted if black(q[5]) and not level(q)] + [q[:5] for q in curves if black(q[5])]
        inside = [p.centroid.coords[0] for p in quads] + [center(m["bbox"]) for m in mesh] + [center(b) for b in single]
        bars = {w for b in single for w in [width_beside(b, lines)] if w}
        lines = [q for q in lines if q[4] not in bars]
        floor = find_floor(lines, unary_union(solids + quads) if solids or quads else Polygon(), inside, k, [center(m["bbox"]) for m in mesh])
    if floor is None:
        unread.append({"what": "slab outline", "reason": "the edge of the floor does not close"})
        return out
    if len(turns) == 1:
        sets, drawn_out = mesh_drawn_out(mesh, sets, floor, k)
        out.update(sets=sets, **({"mesh_bars": [{"text": s["text"], "length_mm": s["length_mm"], "bbox": s["bbox"]} for s in drawn_out]} if drawn_out else {}))
    m2 = lambda g: g.area / (k * 1000) ** 2
    shape = lambda q: Polygon(q)
    holes = [shape(o) for o in openings if shape(o).intersection(floor).area > 0.5 * shape(o).area]
    void = unary_union(holes) if holes else Polygon()
    stair_u = (unary_union([shape(x) for x in stairs]).intersection(floor).difference(void)) if stairs else Polygon()
    solid = unary_union(solids + [shape(turn.quad(c)) for turn, cols in zip(turns, columns) for c in cols])
    rest = floor.difference(void).difference(stair_u)
    clear = rest.difference(solid.buffer(5 * k, join_style=2))
    rooms = [g for g in getattr(clear, "geoms", [clear]) if m2(g) > 0.3]
    panels: Dict[str, dict] = {}
    for x in marks["slab"]:
        px, py = center(x["bbox"])
        room = next((g for g in rooms if g.contains(Point(px, py))), None)
        if room is None or m2(room) > 0.5 * m2(floor):
            unread.append({"what": f"slab {x['mark']}", "reason": "its panel is not closed by beams"})
            continue
        key = f"{x['mark']}@{round(room.centroid.x)},{round(room.centroid.y)}"
        panels[key] = {"mark": x["mark"], "area_m2": round(m2(room), 3), "bbox": [round(v, 1) for v in room.bounds], "_g": room}
    taken = unary_union([p.pop("_g") for p in panels.values()]) if panels else Polygon()
    # a part of the slab with its own "T10-200 T&B" has that instead of the general mesh, not as well
    own_bars = []
    for x in sets:
        if not x["both_faces"] or x["length_mm"] or x["stair"]:
            continue
        at = Point(*center(x["bbox"]))
        room = next((g for g in rooms if g.contains(at)), None)
        if room is None or m2(room) > 0.2 * m2(floor):
            continue
        x["own_area_m2"] = round(m2(room.difference(taken)), 3)
        own_bars.append({"text": x["text"], "area_m2": x["own_area_m2"], "bbox": [round(v, 1) for v in room.bounds]})
        taken = taken.union(room)
    out["slab"] = {
        "gross_m2": round(m2(floor), 3), "openings_m2": round(m2(void.intersection(floor)), 3),
        "stairs_m2": round(m2(stair_u), 3), "panels": list(panels.values()), "own_bars": own_bars,
        # parts of the floor between beams that the general mesh covers, to link zones with their own mesh note
        "rooms": [{"id": f"Z{i + 1}", "area_m2": round(m2(g), 3), "bbox": [round(v, 1) for v in g.bounds]}
                  for i, g in enumerate(sorted((g for g in rooms if g.intersection(taken).area < 0.5 * g.area),
                                               key=lambda g: -g.area)[:60])],
        "mesh_m2": round(m2(rest.difference(taken)), 3),
        "by_thickness": thickness_areas(rest, rooms, thickness, k, find_drops(frames, bodies, thickness, k)),
        "openings": [[round(f(p[i] for p in o), 1) for f, i in ((min, 0), (min, 1), (max, 0), (max, 1))] for o in openings],
        "outline": [[round(x, 1), round(y, 1)] for x, y in max(getattr(floor, "geoms", [floor]), key=lambda g: g.area).exterior.coords],
    }
    return out
