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
from collections import defaultdict
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

try:
    from shapely.geometry import LineString, Point, Polygon, box
    from shapely.ops import polygonize, unary_union
    from shapely.prepared import prep
    HAS_SHAPELY = True
except ImportError:  # pragma: no cover - shapely is in requirements.txt
    HAS_SHAPELY = False

MM_PER_PT = 25.4 / 72.0

BAR = r"(?P<grade>[TYHRDØø∅Φφ])\s*(?P<dia>\d{1,2})"
SPACED_RE = re.compile(rf"^{BAR}\s*(?:-|@|/)\s*(?P<spacing>\d{{2,3}})(?P<rest>.*)$", re.IGNORECASE)
COUNTED_RE = re.compile(rf"^(?P<count>\d{{1,2}})\s*{BAR}(?P<rest>(?!\s*[-@/]\s*\d).*)$", re.IGNORECASE)
LENGTH_RE = re.compile(r"^L\s*[=:]\s*(\d{3,5})$", re.IGNORECASE)
NUMBER_RE = re.compile(r"^\d{3,5}$")
BOTH_RE = re.compile(r"T\s*[&+]\s*B|B\s*[&+]\s*T|E\.?F\.?$", re.IGNORECASE)
BEAM_RE = re.compile(
    r"^(?P<mark>[A-Z]{1,3}\d{1,3}[A-Z]?)\s*\(\s*(?P<b>\d{2,4}(?:\s*/\s*\d{2,4})?)\s*[xX×]\s*"
    r"(?P<h>\d{3,4}(?:\s*/\s*\d{3,4})?)\s*\)$")
TIE_RE = re.compile(r"^(TB|GB|SB)\d{1,2}[A-Z]?$")
FOOTING_RE = re.compile(r"^(F|PF|CF)\d{1,2}[A-Z]?$")
COLUMN_RE = re.compile(r"^C\d{1,2}[A-Z]?$")
SLAB_RE = re.compile(r"^S\d{1,2}[A-Z]?$")
TOC_RE = re.compile(r"T\.?O\.?C\.?\s*\(?\s*([+-]?\d{1,4}\.\d{2,3})", re.IGNORECASE)
DIAMETERS = {6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40}


class Seg:
    """A horizontal or vertical line: `c` across its direction, `lo`..`hi` along it."""
    __slots__ = ("horizontal", "c", "lo", "hi", "width", "color")

    def __init__(self, horizontal: bool, c: float, lo: float, hi: float, width: float, color: tuple):
        self.horizontal, self.c, self.lo, self.hi, self.width, self.color = horizontal, c, lo, hi, width, color

    @property
    def length(self) -> float:
        return self.hi - self.lo


class Text:
    __slots__ = ("text", "bbox", "horizontal", "index", "size")

    def __init__(self, text: str, bbox: Sequence[float], horizontal: bool, index: int):
        self.text, self.bbox, self.horizontal, self.index = text, tuple(bbox), horizontal, index
        self.size = (bbox[3] - bbox[1]) if horizontal else (bbox[2] - bbox[0])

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
    out: List[Text] = []
    for block in page.get_text("dict").get("blocks", []):
        for line in block.get("lines", []):
            t = "".join(s.get("text", "") for s in line.get("spans", [])).strip()
            if t:
                out.append(Text(t, line["bbox"], abs(line.get("dir", (1, 0))[0]) >= 0.5, len(out)))
    return out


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
            fills.append({"square": square, "bbox": (r.x0, r.y0, r.x1, r.y1), "fill": tuple(round(c, 2) for c in d["fill"])})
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
            for a, b in pairs:
                ax, ay, bx, by = float(a[0]), float(a[1]), float(b[0]), float(b[1])
                off = max(0.25, 0.012 * math.dist((ax, ay), (bx, by)))  # drawn a hair off the axis
                if abs(ay - by) <= off and abs(ax - bx) > 0.05:
                    segs.append(Seg(True, (ay + by) / 2, min(ax, bx), max(ax, bx), width, color))
                elif abs(ax - bx) <= off and abs(ay - by) > 0.05:
                    segs.append(Seg(False, (ax + bx) / 2, min(ay, by), max(ay, by), width, color))
                elif math.dist((ax, ay), (bx, by)) > 0.5:
                    slanted.append((ax, ay, bx, by))
    return segs, slanted, fills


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
                for t in (0.02, 0.5, 0.98):
                    u = 1 - t
                    out.append(tuple(u ** 3 * i[1][n] + 3 * u * u * t * i[2][n] + 3 * u * t * t * i[3][n] + t ** 3 * i[4][n]
                                     for n in (0, 1)))
    return out


def in_circle(x: float, y: float, size: float, points: Sequence[Tuple[float, float]]) -> bool:
    """Is a circle drawn around this text? Its strokes lie at one distance, on all sides."""
    rings: Dict[int, set] = defaultdict(set)
    for px, py in points:
        d = math.dist((px, py), (x, y))
        if 0.8 * size <= d <= 3.2 * size:
            side = int((math.atan2(py - y, px - x) + math.pi) / (2 * math.pi) * 12) % 12
            rings[round(d)].add(side)
            rings[round(d) + 1].add(side)
    return any(len(v) >= 10 for v in rings.values())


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


def bar_of(m: "re.Match[str]") -> Optional[dict]:
    dia = int(m.group("dia"))
    if dia not in DIAMETERS:
        return None
    return {"dia": dia, "grade": "R" if m.group("grade").upper() == "R" else "T"}


def find_sets(texts: List[Text], segs: List[Seg], k: float, skip: set) -> List[dict]:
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
        out.append({**bar, "count": int(m.group("count")), "faces": 2 if BOTH_RE.search(m.group("rest")) else 1,
                    "length_mm": round(best[1] / k) if best else None, "text": t.text,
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
        rest = m.group("rest").strip().upper()
        face = "top" if re.match(r"^TOP\b", rest) else "bottom" if re.match(r"^(BOT|BTM)", rest) else None
        if not face and not rest:
            h = t.horizontal
            near = [(f, name) for f, name in faces if f.horizontal == h
                    and abs(f.across(h) - t.across(h)) < 0.6 * t.size
                    and abs(f.along(h) - t.along(h)) < 6 * t.size]
            if near:
                face = min(near, key=lambda q: abs(q[0].along(h) - t.along(h)))[1]
        if face:
            layers.append({**bar, "spacing": int(m.group("spacing")), "face": face, "t": t})
            used.add(t.index)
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
             "bbox": [round(v, 1) for v in (n["top"] or n["bottom"])["t"].bbox]} for n in notes], used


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


def find_beams(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float) -> List[dict]:
    """Beams of the view. Marks without a size on the plan (tie beams) first show their usual width."""
    first = _find_beams(texts, segs, columns, k, {})
    widths: Dict[str, List[int]] = defaultdict(list)
    for b in first:
        if b["b_mm"] is None and b.get("width_drawn_mm"):
            widths[b["mark"]].append(b["width_drawn_mm"])
    usual = {m: sorted(w)[len(w) // 2] for m, w in widths.items()}
    return _find_beams(texts, segs, columns, k, usual) if usual else first


def _find_beams(texts: List[Text], segs: List[Seg], columns: List[tuple], k: float, usual: Dict[str, int]) -> List[dict]:
    """
    Beam marks and the span each one names. A beam is two parallel lines one beam width apart beside
    its mark; the span ends at the first column, or where both lines stop.
    """
    lines = {h: Lines(s for s in segs if s.horizontal == h) for h in (True, False)}
    out: List[dict] = []
    for t in texts:
        m = BEAM_RE.match(t.text)
        tie = TIE_RE.match(t.text)
        if not m and not tie:
            continue
        h = t.horizontal
        pos, c0 = t.along(h), t.across(h)
        beam = {"mark": m.group("mark") if m else t.text, "text": t.text,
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


def join_dashes(segs: Iterable[Seg], gap: float = 6.0, any_style: bool = False) -> List[Seg]:
    """Lines as a reader sees them: dashes and touching pieces of one line joined into one."""
    groups: Dict[tuple, List[Seg]] = defaultdict(list)
    for s in segs:
        groups[(s.horizontal, round(s.c, 1)) + ((0, ()) if any_style else (s.width, s.color))].append(s)
    out = []
    for (h, c, w, col), g in groups.items():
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
    for ax, ay, bx, by in slanted:
        if ax > bx:
            ax, ay, bx, by = bx, by, ax, ay
        strokes.append(((ax + bx) / 2, (ay + by) / 2, math.atan2(by - ay, bx - ax), math.dist((ax, ay), (bx, by)),
                        ax, min(ay, by), bx, max(ay, by)))

    def crossed(x0: float, y0: float, x1: float, y1: float) -> float:
        """How much of the shorter-drawn diagonal is there, 0 to 1."""
        w, h = x1 - x0, y1 - y0
        diag = math.hypot(w, h)
        drawn = {1: 0.0, -1: 0.0}
        for mx, my, ang, n, a0, b0, a1, b1 in strokes:
            if a0 < x0 - 1 or a1 > x1 + 1 or b0 < y0 - 1 or b1 > y1 + 1:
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


# ---------------------------------------------------------------------------------------------
# Schedules and notes
# ---------------------------------------------------------------------------------------------

MARK_RE = re.compile(r"^[A-Z]{1,4}-?\d{1,3}[A-Z]?$")
_ARABIC_DIGITS = {ord(a): str(i) for i, a in enumerate("٠١٢٣٤٥٦٧٨٩")}
_ARABIC_DIGITS.update({ord(a): str(i) for i, a in enumerate("۰۱۲۳۴۵۶۷۸۹")})


def western_digits(text: str) -> str:
    """Arabic digits as 0-9. PDFs of Arabic Windows store "300" as its digits reversed."""
    def fix(m: "re.Match[str]") -> str:
        s = m.group(0).translate(_ARABIC_DIGITS)
        return s[::-1] if len(s) > 1 and s[0] == "0" else s
    return re.sub(r"[٠-٩۰-۹]+", fix, text)


def add_row_marks(table, rows: List[List[str]], lines: List[dict]) -> List[List[str]]:
    """Put back a schedule's TYPE column when it was drawn outside the grid found_tables() saw."""
    first = [r[0].replace(" ", "") if r else "" for r in rows]
    if any(MARK_RE.match(c) for c in first):
        return rows
    x0 = table.bbox[0]
    beside = [l for l in lines if x0 - 90 <= l["bbox"][0] and l["bbox"][2] <= x0 + 2
              and MARK_RE.match(l["text"].strip().replace(" ", ""))]
    if len(beside) < 2:
        return rows
    marks = []
    for row in table.rows:
        y0, y1 = row.bbox[1], row.bbox[3]
        hit = [l for l in beside if y0 <= (l["bbox"][1] + l["bbox"][3]) / 2 <= y1]
        marks.append(hit[0]["text"].strip().replace(" ", "") if len(hit) == 1 else "")
    if sum(1 for m in marks if m) < 2 or len(marks) != len(rows):
        return rows
    return [[m] + r for m, r in zip(marks, rows)]


def parse_bars(cell: str) -> Tuple[List[dict], List[str]]:
    """"3T16+2T12" -> bars; what is not understood comes back as text."""
    bars, unread = [], []
    for part in re.split(r"[+\n,]|\s{2,}", western_digits(cell or "")):
        p = part.strip()
        if not p or re.fullmatch(r"[-–—.]+", p):
            continue
        m = re.match(rf"^(?P<count>\d{{1,2}})?\s*{BAR}(?:\s*[-@/]\s*(?P<spacing>\d{{2,3}}))?$", p, re.IGNORECASE)
        bar = bar_of(m) if m else None
        if not bar or not (m.group("count") or m.group("spacing")):
            unread.append(p)
            continue
        bars.append({**bar, "count": int(m.group("count")) if m.group("count") else None,
                     "spacing": int(m.group("spacing")) if m.group("spacing") else None, "text": p})
    return bars, unread


def _kind_of(title: str, header: str, marks: List[str]) -> Optional[str]:
    for text in (title.upper(), header.upper()):
        for word, kind in (("TIE BEAM", "tie_beam"), ("GROUND BEAM", "tie_beam"), ("FOOTING", "footing"),
                           ("COLUMN", "column"), ("SLAB", "slab"), ("BEAM", "beam")):
            if word in text:
                return kind
    for rx, kind in ((TIE_RE, "tie_beam"), (FOOTING_RE, "footing"), (COLUMN_RE, "column"), (SLAB_RE, "slab")):
        if marks and all(rx.match(m) for m in marks):
            return kind
    return None


def read_schedule(table: dict, texts: List[Text]) -> Optional[dict]:
    """A reinforcement schedule as bars per mark. Cells that are not understood are listed."""
    rows = [[western_digits(c) for c in r] for r in table["rows"]]
    start = next((i for i, r in enumerate(rows) if r and MARK_RE.match(r[0].replace(" ", ""))), None)
    if not start:
        return None
    head, body = rows[:start], [r for r in rows[start:] if r and MARK_RE.match(r[0].replace(" ", ""))]
    x0, y0, x1, _ = table["bbox"]
    above = [t for t in texts if t.bbox[0] < x1 and t.bbox[2] > x0 - 90 and 0 <= y0 - t.bbox[3] <= 130
             and re.search(r"SCHEDULE", t.text, re.IGNORECASE)]
    title = min(above, key=lambda t: y0 - t.bbox[3]).text if above else ""
    header = " ".join(c for r in head for c in r)
    marks = [r[0].replace(" ", "") for r in body]
    kind = _kind_of(title, header, marks)
    if not kind:
        return None
    n = max(len(r) for r in rows)
    cell = lambda r, c: r[c].replace("\n", " ").strip().upper() if c < len(r) else ""
    groups, codes = [], []
    for c in range(n):
        above_c = []
        for r in head:
            j = c
            while j > 0 and not cell(r, j):  # a merged header belongs to the columns after it
                j -= 1
            above_c.append(cell(r, j))
        groups.append(" | ".join(above_c))
        codes.append(next((cell(r, c) for r in reversed(head) if cell(r, c)), ""))

    out_rows = []
    for r in body:
        row: dict = {"mark": r[0].replace(" ", ""), "unread": []}

        def put(key: str, c: int) -> None:
            bars, unread = parse_bars(r[c])
            if bars:
                row.setdefault(key, []).extend(bars)
            row["unread"] += [f"{codes[c] or key}: {u}" for u in unread]

        if kind in ("beam", "tie_beam"):
            for c in range(1, len(r)):
                code, text = codes[c], r[c].strip()
                if not text or text == "-":
                    continue
                toc = re.fullmatch(r"\(?\s*([+-]?\d{1,4}\.\d{2,3})\s*\)?", text)
                spaced = re.search(r"\d\s*[-@]\s*\d{2,3}$", text)
                if toc:
                    row["toc"] = float(toc.group(1))
                elif code in ("B", "T", "H", "D") and re.fullmatch(r"\d{2,4}", text):
                    row["b_mm" if code == "B" else "h_mm"] = int(text)
                elif re.fullmatch(r"A\d?", code) or (code not in ("C5",) and "BOTTOM" in groups[c].split(" | ")[-2 if len(head) > 1 else 0]
                                                     and not spaced and kind == "tie_beam"):
                    put("bottom", c)
                elif code == "C1":
                    put("top_external", c)
                elif re.search(r"C[234]", code):
                    put("top", c)
                elif code == "C5" or "COMMON" in groups[c]:
                    if MARK_RE.match(text.split("-")[0].split("\n")[0]):
                        row["common_between"] = text.replace("\n", ", ")
                    else:
                        put("common", c)
                elif code == "C6" or "HANGER" in groups[c]:
                    put("hangers", c)
                elif code == "F1" or code == "G1":
                    put("links_ends" if code == "F1" else "links_middle", c)
                elif code in ("F2", "G2"):
                    put("links_inner", c)
                elif spaced:
                    put("links", c)
                elif kind == "tie_beam" and re.fullmatch(r"[2-8]", text):
                    row["legs"] = int(text)
                elif code == "E" or "SIDE" in groups[c].split(" | ")[-2 if len(head) > 1 else 0]:
                    put("side", c)
                elif "TOP" in groups[c]:
                    put("top", c)
                else:
                    row["unread"].append(f"{code}: {text}")
        elif kind == "slab":
            for c in range(1, len(r)):
                if r[c].strip() in ("", "-"):
                    continue
                put("bottom" if "BOTTOM" in groups[c] or codes[c] == "A" else "top", c)
        elif kind == "footing":
            pc, rc = [], []
            for c in range(1, len(r)):
                text = r[c].strip()
                if re.fullmatch(r"\d{2,5}", text):
                    (pc if re.search(r"\bP\.?C\b|PLAIN", groups[c].split(" | ")[0]) else rc).append(int(text))
                elif text not in ("", "-"):
                    put("top" if re.search(r"\bTOP\b", groups[c]) else "bottom", c)
            if len(rc) >= 3:
                row["rc_mm"] = rc[:3]
            if len(pc) >= 3:
                row["pc_mm"] = pc[:3]
        elif kind == "column":
            storeys = []
            for c in range(1, len(r)):
                span = groups[c].split(" | ")[0]
                text = r[c].strip()
                if "REMARK" in span or text in ("", "-"):
                    continue
                st = next((s for s in storeys if s["span"] == span), None)
                if not st:
                    st = {"span": span, "bars": [], "b_mm": None, "h_mm": None, "shape": None}
                    storeys.append(st)
                size = re.fullmatch(r"(\d{2,4})\s*[Xx×]\s*(\d{2,4})", text)
                if size:
                    st["b_mm"], st["h_mm"] = int(size.group(1)), int(size.group(2))
                elif re.fullmatch(r"\d{1,2}", text):
                    st["shape"] = text
                else:
                    bars, unread = parse_bars(text)
                    st["bars"] += bars
                    row["unread"] += unread
            row["storeys"] = storeys
        out_rows.append(row)
    return {"kind": kind, "title": title, "table_id": table["id"], "bbox": table["bbox"], "rows": out_rows}


def read_shape_codes(tables: List[dict]) -> List[dict]:
    """Link shapes: "SHAPE 2" above "10 BARS / 2R8-200 / STIRRUPS"."""
    out = []
    for t in tables:
        for a, b in zip(t["rows"], t["rows"][1:]):
            for c, name in enumerate(a):
                m = re.fullmatch(r"SHAPE\s*(\d{1,2})", name.strip(), re.IGNORECASE)
                if not m or c >= len(b):
                    continue
                links = [x for part in b[c].split("\n") for x in parse_bars(part)[0] if x["spacing"]]
                bars = re.search(r"(\d{1,2})\s*BARS", b[c], re.IGNORECASE)
                if links:
                    out.append({"shape": m.group(1), "links": links, "bars": int(bars.group(1)) if bars else None})
    return out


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

def read_page(page, drawings: List[dict], views: List[dict], tables: List[dict], scales: Optional[List[dict]] = None) -> dict:
    """Everything this sheet says about steel, per plan view, plus its schedules and notes."""
    texts = read_texts(page)
    schedules = [s for s in (read_schedule(t, texts) for t in tables) if s]
    lines = note_lines(texts)
    result = {"schedules": schedules, "shape_codes": read_shape_codes(tables), "notes": read_notes(lines),
              "note_lines": [x[:300] for x in lines if len(x.split()) >= 4 and STEEL_WORD_RE.search(x)][:80], "views": []}
    segs = slanted = fills = None
    strokes: List[Tuple[float, float]] = []
    plans: List[Sequence[float]] = []
    stated = next((s.get("ratio") for s in scales or [] if s.get("ratio")), None)
    for v in views:
        title = v.get("title") or ""
        if re.search(r"SCHEDULE|SECTION|DETAIL|NOTE", title, re.IGNORECASE):
            continue
        x0, y0, x1, y1 = v["bbox"]
        inside = lambda x, y: x0 <= x <= x1 and y0 <= y <= y1
        vt = [t for t in texts if inside(t.x, t.y)]
        if not any(SPACED_RE.match(t.text) or BEAM_RE.match(t.text) or TIE_RE.match(t.text) or COUNTED_RE.match(t.text)
                   or FOOTING_RE.match(t.text) or COLUMN_RE.match(t.text) for t in vt):
            continue
        if segs is None:
            segs, slanted, fills = read_lines(drawings)
            strokes = ring_points(drawings)
        vs = [s for s in segs if inside(*((s.lo, s.c) if s.horizontal else (s.c, s.lo)))]
        result["views"].append({"view_id": v["id"], "title": title,
                                **read_view(vt, vs, [q for q in slanted if inside(q[0], q[1])],
                                            [f for f in fills if inside(f["bbox"][0], f["bbox"][1])], stated, strokes)})
        plans.append(v["bbox"])
    result["section_bars"] = find_section_bars(texts, plans + [t["bbox"] for t in tables])
    return result


def thickness_areas(rest, rooms: List, thickness: List[dict], k: float) -> List[dict]:
    """
    The slab area of each printed thickness. A part between beams with one printed figure is certain;
    where a part has several figures, or none, every spot takes the nearest one (`split`).
    """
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


def read_view(texts: List[Text], segs: List[Seg], slanted: List[tuple], fills: List[dict], stated: Optional[float],
              strokes: Sequence[Tuple[float, float]] = ()) -> dict:
    unread: List[dict] = []
    # section and detail references ("F11" over its sheet number) are not marks
    sheet_refs = [t for t in texts if re.fullmatch(r"[A-Z]{1,3}-?\d{3,4}", t.text)]
    is_ref = lambda t: any(abs(r.x - t.x) < 20 and 0 < r.y - t.y < 2.5 * max(t.size, r.size) for r in sheet_refs)
    marks: Dict[str, List[dict]] = {"footing": [], "column": [], "slab": []}
    for t in texts:
        for kind, rx in (("footing", FOOTING_RE), ("column", COLUMN_RE), ("slab", SLAB_RE)):
            if rx.match(t.text) and not is_ref(t):
                marks[kind].append({"mark": t.text, "bbox": [round(v, 1) for v in t.bbox]})
    levels = [float(m.group(1)) for m in (TOC_RE.search(western_digits(t.text)) for t in texts) if m]
    # slab thickness: a number of 100 to 600 written in the middle of a circle
    thickness = [{"mm": int(t.text), "at": [round(t.x, 1), round(t.y, 1)]} for t in texts
                 if re.fullmatch(r"[1-6]\d{2}", t.text) and in_circle(t.x, t.y, t.size, strokes)]
    out = {"scale": None, "thickness": thickness, "marks": marks, "levels": levels, "mesh": [], "sets": [], "counted": [], "beams": [],
           "slab": None, "unread": unread}

    scale = find_scale(texts, segs)
    if not scale:
        unread.append({"what": "scale", "reason": "fewer than 3 written dimensions agree with their lines"})
        return out
    k = scale["pt_per_mm"]
    out["scale"] = {**scale, "stated": stated,
                    "differs": bool(stated and abs(scale["ratio"] - stated) / stated > 0.02)}
    body, _grid = split_grid(segs)
    mesh, used = find_mesh_notes(texts)
    columns = find_columns(fills, body, k)
    beams = find_beams(texts, body, columns, k)
    out["other_elements"] = find_other_elements(texts, fills, outline_test(body), k)
    openings = find_openings(body, slanted, k)
    stairs = find_stairs(body, openings, k)
    in_box = lambda bb, x, y, pad=0.0: bb[0] - pad <= x <= bb[2] + pad and bb[1] - pad <= y <= bb[3] + pad
    sets = find_sets(texts, body, k, used)
    for s in sets:
        cx, cy = (s["bbox"][0] + s["bbox"][2]) / 2, (s["bbox"][1] + s["bbox"][3]) / 2
        s["stair"] = any(in_box(st, cx, cy, 600 * k) for st in stairs) and not s["length_mm"]
        s.pop("index", None)
    # the other flight of a stair has the same note
    for s in sets:
        if not s["length_mm"] and "drawn_length_mm" not in s and not s["stair"] and any(
                o["stair"] and o["text"] == s["text"] and math.dist(center(o["bbox"]), center(s["bbox"])) <= 4000 * k for o in sets):
            s["stair"] = s["stair_by_note"] = True
    find_starters(sets, texts, k)
    counted = find_counted(texts, body, k, used)
    used = used | {i for s in sets for i in s.pop("indexes")} | {c.pop("index") for c in counted}
    out.update(mesh=mesh, sets=sets, counted=counted, beams=beams,
               columns=[[round(v, 1) for v in c] for c in columns])

    # printed notes and numbers nothing above has used: what the AI may point at
    out["texts"] = [{"id": f"T{t.index}", "kind": kind, "text": t.text, "bbox": [round(v, 1) for v in t.bbox]}
                    for t in texts for kind in [text_kind(t.text)] if kind and t.index not in used]

    outline = find_outline(texts, body, beams, columns, k) if mesh or marks["slab"] else None
    if outline:
        m2 = lambda g: g.area / (k * 1000) ** 2
        floor = outline["polygon"]
        holes = [box(*o) for o in openings if box(*o).intersection(floor).area > 0.5 * box(*o).area]
        stair = [box(*s) for s in stairs]
        void = unary_union(holes) if holes else Polygon()
        stair_u = (unary_union(stair).intersection(floor).difference(void)) if stair else Polygon()
        solid = unary_union([box(*b["strip"]) for b in beams if b.get("strip")] + [box(*c) for c in columns])
        rest = floor.difference(void).difference(stair_u)
        clear = rest.difference(solid.buffer(5 * k, join_style=2))
        rooms = [g for g in getattr(clear, "geoms", [clear]) if m2(g) > 0.3]
        panels: Dict[str, dict] = {}
        for s in marks["slab"]:
            px, py = (s["bbox"][0] + s["bbox"][2]) / 2, (s["bbox"][1] + s["bbox"][3]) / 2
            room = next((g for g in rooms if g.contains(Point(px, py))), None)
            if room is None or m2(room) > 0.5 * m2(floor):
                unread.append({"what": f"slab {s['mark']}", "reason": "its panel is not closed by beams"})
                continue
            key = f"{s['mark']}@{round(room.centroid.x)},{round(room.centroid.y)}"
            panels[key] = {"mark": s["mark"], "area_m2": round(m2(room), 3), "bbox": [round(v, 1) for v in room.bounds], "_g": room}
        taken = unary_union([p.pop("_g") for p in panels.values()]) if panels else Polygon()
        # a part of the slab with its own "T10-200 T&B" has that instead of the general mesh, not as well
        own = []
        for s in sets:
            if not s["both_faces"] or s["length_mm"] or s["stair"]:
                continue
            at = Point((s["bbox"][0] + s["bbox"][2]) / 2, (s["bbox"][1] + s["bbox"][3]) / 2)
            room = next((g for g in rooms if g.contains(at)), None)
            if room is None or m2(room) > 0.2 * m2(floor):
                continue
            s["own_area_m2"] = round(m2(room.difference(taken)), 3)
            own.append({"text": s["text"], "area_m2": s["own_area_m2"], "bbox": [round(v, 1) for v in room.bounds]})
            taken = taken.union(room)
        out["slab"] = {
            "gross_m2": round(m2(floor), 3), "openings_m2": round(m2(void.intersection(floor)), 3),
            "stairs_m2": round(m2(stair_u), 3), "panels": list(panels.values()), "own_bars": own,
            # parts of the floor between beams that the general mesh covers, to link zones with their own mesh note
            "rooms": [{"id": f"Z{i + 1}", "area_m2": round(m2(g), 3), "bbox": [round(v, 1) for v in g.bounds]}
                      for i, g in enumerate(sorted((g for g in rooms if g.intersection(taken).area < 0.5 * g.area),
                                                   key=lambda g: -g.area)[:60])],
            "mesh_m2": round(m2(rest.difference(taken)), 3),
            "by_thickness": thickness_areas(rest, rooms, thickness, k),
            "openings": [[round(v, 1) for v in o] for o in openings],
            "outline": [[round(x, 1), round(y, 1)] for x, y in floor.exterior.coords],
        }
    elif mesh or marks["slab"]:
        unread.append({"what": "slab outline", "reason": "the edge of the floor does not close"})
    return out
