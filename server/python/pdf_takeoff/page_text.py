#!/usr/bin/env python3
"""
The text lines of a sheet, whichever way the file keeps them. AutoCAD draws its stroke fonts (SHX) as
plain lines and stores what they say in a hidden comment over them ("AutoCAD SHX Text"): without these
comments such a sheet has a title block and nothing else.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Dict, Iterable, List, Sequence, Tuple

import pymupdf

from notation import DIAMETERS

SHX_TITLE = "AutoCAD SHX Text"
CHAR = 0.8    # width of a stroke-font character, as a share of its height
PITCH = 1.5   # from one line of a note to the next
CELL = 20
CAPITAL = 0.72  # height of a capital, as a share of the font size
STRETCH = 1.1  # letters further apart than this are read as separate words

Stroke = tuple  # x, y, x, y, pen


def _proportion(rows: int, chars: int) -> float:
    return max(chars, 1) * CHAR / (1 + (rows - 1) * PITCH)


def _rows(content: str, w: float, h: float) -> List[str]:
    """A note of several lines is kept as one text with two spaces between them; so are wide gaps in one line."""
    parts = [p.strip() for p in re.split(r"\s{2,}|[\r\n]+", content) if p.strip()]
    one = " ".join(parts)
    if len(parts) < 2:
        return [one]
    shape = max(w, h) / max(min(w, h), 0.01)
    off = lambda rows, chars: abs(math.log(shape / max(_proportion(rows, chars), 0.2)))
    return parts if off(len(parts), max(map(len, parts))) < off(1, len(one)) else [one]


def _short_strokes(drawings: Iterable[dict]) -> Dict[Tuple[int, int], List[Stroke]]:
    cells: Dict[Tuple[int, int], List[Stroke]] = {}
    for d in drawings:
        for i in d.get("items", []):
            if i[0] == "l" and d.get("color") and math.dist(i[1], i[2]) <= 12:
                a, b = i[1], i[2]
                pen = (d.get("layer"), round(d.get("width") or 0, 2), d["color"])
                cells.setdefault((int((a[0] + b[0]) // 2 // CELL), int((a[1] + b[1]) // 2 // CELL)), []).append((a[0], a[1], b[0], b[1], pen))
    return cells


def _with_sign(content: str) -> str:
    """AutoCAD leaves the diameter sign out of the comment: "4 18" is drawn as 4Ø18, " 10@10cm" as Ø10@10cm."""
    counted = re.fullmatch(r"\s*(\d{1,2}) (\d{1,2})\s*", content)
    if counted and int(counted[2]) in DIAMETERS:
        return f"{counted[1]}Ø{counted[2]}"
    spaced = re.match(r" (\d{1,2})(?=\s*@\s*\d)", content)
    return f"Ø{content.strip()}" if spaced and int(spaced[1]) in DIAMETERS else content.strip()


def keep_shx(doc) -> None:
    """
    Notes the hidden comments of every sheet where they are seen on the upright page. To be called before
    the rotation of a page is removed: MuPDF moves comments to the wrong place then.
    """
    found: Dict[int, List[Tuple[str, Tuple[float, float, float, float]]]] = {}
    for page in doc:
        for a in page.annots() or []:
            content = _with_sign(a.info.get("content") or "")
            if content and a.info.get("title") == SHX_TITLE:
                r = a.rect * page.rotation_matrix
                r.normalize()
                found.setdefault(page.number, []).append((content, (r.x0, r.y0, r.x1, r.y1)))
    doc.shx = found


def _lie(strokes: Sequence[Stroke], box: Tuple[float, float, float, float], rows: int, chars: int) -> Tuple[float, float, float]:
    """How a label lies: (angle, length along the text, height), from its strokes, else from its box."""
    x0, y0, x1, y1 = box
    w, h = max(x1 - x0, 0.1), max(y1 - y0, 0.1)
    upright = h > 1.6 * w and chars >= 2 and _proportion(rows, chars) > 1.2
    straight = (-90.0, h, w) if upright else (0.0, w, h)
    points = [p for s in strokes for p in ((s[0], s[1]), (s[2], s[3]))]
    if chars < 3 or len(points) < 6:
        return straight

    def spread(deg: float) -> Tuple[float, float]:
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        u, v = [x * c + y * s for x, y in points], [y * c - x * s for x, y in points]
        return max(u) - min(u), max(v) - min(v)

    best = None
    for deg in range(-90, 90, 3):
        along, high = spread(deg)
        size = max(along, 0.1) * max(high, 0.1)
        # a line of text is longer than high; a note of several lines need not be
        if (along >= high or rows > 1) and (best is None or size < best[0]):
            best = (size, float(deg), along, high)
    along, high = spread(straight[0])
    if best is None or best[0] >= 0.8 * along * high:
        return straight
    fine = min((max(a, 0.1) * max(v, 0.1), deg, a, v) for deg in [best[1] + n / 2 for n in range(-5, 6)] for a, v in [spread(deg)])
    return fine[1], fine[2], fine[3]


def _along(strokes: Sequence[Stroke], at: Tuple[float, float], deg: float, size: float) -> List[Tuple[float, float]]:
    """Strokes in a band as high as the letters through the middle of the label, as spans along it."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    out = []
    for q in strokes:
        mx, my = (q[0] + q[2]) / 2 - at[0], (q[1] + q[3]) / 2 - at[1]
        if abs(my * c - mx * s) <= 0.6 * size:
            u = (q[0] - at[0]) * c + (q[1] - at[1]) * s, (q[2] - at[0]) * c + (q[3] - at[1]) * s
            out.append((min(u), max(u)))
    return out


def _letter_heights(labels: List[dict]) -> Dict[object, float]:
    """Height of the capitals per pen, from the labels written level: their boxes are padded and overlap."""
    heights: Dict[object, List[float]] = {}
    for l in labels:
        if l["rows"] == 1 and l["chars"] >= 3 and l["lie"][0] in (0.0, -90.0) and l["lie"][1] > 1.6 * l["lie"][2] and l["strokes"]:
            i = 1 if l["lie"][0] == 0.0 else 0
            ends = [q[n] for q in l["strokes"] for n in (i, i + 2)]
            heights.setdefault(l["pen"], []).append(max(ends) - min(ends))
    return {pen: sorted(v)[len(v) // 5] for pen, v in heights.items() if min(v) > 0}


def _settle(labels: List[dict]) -> None:
    """
    Labels that touch (a bar and its length, side by side) share their boxes, so one alone may seem to lie
    at any angle. They all follow the few directions of the sheet: each takes the one most of its strokes lie in.
    """
    clear = Counter(round(l["lie"][0]) for l in labels if l["chars"] >= 4 and 3 < abs(l["lie"][0]) < 87)
    turns = [d for d, n in clear.items() if sum(clear[d + e] for e in (-1, 0, 1)) >= 3 and n == max(clear[d + e] for e in range(-4, 5))]
    turns += [d - 90 if d > 0 else d + 90 for d in turns]
    capitals = _letter_heights(labels)
    for l in labels:
        high = capitals.get(l["pen"])
        angle, long, tall = l["lie"]
        if l["rows"] > 1 or not high or not l["strokes"] or min(l["box"][2] - l["box"][0], l["box"][3] - l["box"][1]) > 3.5 * high and angle in (0.0, -90.0) and not turns:
            continue
        if turns and l["chars"] >= 4:
            at = ((l["box"][0] + l["box"][2]) / 2, (l["box"][1] + l["box"][3]) / 2)
            w, h = l["box"][2] - l["box"][0], l["box"][3] - l["box"][1]
            square = l["chars"] >= 5 and 0.6 < w / max(h, 0.1) < 1.6  # no level line of text has such a box
            bands = {float(d): _along(l["strokes"], at, d, high) for d in ({*turns} if square else {0, -90, *turns})}
            best = max(bands, key=lambda d: (len(bands[d]), d == angle))
            # the band of another direction must hold clearly fewer strokes, or the box decides
            if len(bands[best]) > 1.15 * len(bands.get(angle, [])):
                angle = best
            if bands.get(angle):
                long = max(b for _, b in bands[angle]) - min(a for a, _ in bands[angle])
        if tall <= 4 * high or angle != l["lie"][0]:
            l["lie"] = (angle, long, high / CAPITAL)


def _without_letters(drawings: list, labels: List[dict]) -> list:
    boxes: Dict[Tuple[int, int], List[tuple]] = {}
    for l in labels:
        x0, y0, x1, y1 = l["box"]
        for cx in range(int(x0 // 40), int(x1 // 40) + 1):
            for cy in range(int(y0 // 40), int(y1 // 40) + 1):
                boxes.setdefault((cx, cy), []).append((x0 - 2, y0 - 2, x1 + 2, y1 + 2, l["pen"]))

    def letter(d: dict) -> bool:
        r = d["rect"]
        if not d.get("color") or d.get("fill") or max(r.width, r.height) > 60 and len(d.get("items", [])) < 10:
            return False
        pen = (d.get("layer"), round(d.get("width") or 0, 2), d["color"])
        return any(b[4] == pen and b[0] <= r.x0 and b[1] <= r.y0 and r.x1 <= b[2] and r.y1 <= b[3]
                   for b in boxes.get((int((r.x0 + r.x1) / 2 // 40), int((r.y0 + r.y1) / 2 // 40)), ()))

    return [d for d in drawings if not letter(d)]


def write_shx(page, drawings: list) -> Tuple[int, list]:
    """
    Writes the stroke-font labels over their strokes as invisible text, in memory only. Everything that
    reads text or tables then sees them like the labels of any other sheet. Returns how many there are,
    and the drawings without the strokes of these letters: letters in a row look like a dashed line.
    """
    found = getattr(page.parent, "shx", {}).get(page.number, [])
    cells = _short_strokes(drawings) if found else {}
    labels = []
    for content, (x0, y0, x1, y1) in found:
        rows = _rows(content, x1 - x0, y1 - y0)
        chars = max(map(len, rows))
        inside = [s for cx in range(int(x0 // CELL), int(x1 // CELL) + 1) for cy in range(int(y0 // CELL), int(y1 // CELL) + 1)
                  for s in cells.get((cx, cy), ()) if x0 - 1 <= min(s[0], s[2]) and max(s[0], s[2]) <= x1 + 1
                  and y0 - 1 <= min(s[1], s[3]) and max(s[1], s[3]) <= y1 + 1]
        pens = Counter(s[4] for s in inside)
        pen = pens.most_common(1)[0][0] if pens else None  # bars and hatching behind a label have other pens
        inside = [s for s in inside if s[4] == pen]
        labels.append({"texts": rows, "rows": len(rows), "chars": chars, "box": (x0, y0, x1, y1), "strokes": inside, "pen": pen,
                       "lie": _lie(inside, (x0, y0, x1, y1), len(rows), chars)})
    _settle(labels)
    for l in labels:
        (turn, wide, high), (x0, y0, x1, y1), rows = l["lie"], l["box"], l["texts"]
        t = math.radians(turn)
        ux, uy = math.cos(t), math.sin(t)  # along the text; (-uy, ux) is down to the next line
        size = high / (1 + (len(rows) - 1) * PITCH)
        for n, text in enumerate(rows):
            down = (n - (len(rows) - 1) / 2) * PITCH * size + 0.35 * size
            natural = pymupdf.get_text_length(text, "helv", size) or 1
            long = min(wide * len(text) / l["chars"], STRETCH * natural)
            at = pymupdf.Point((x0 + x1) / 2 - uy * down - ux * long / 2, (y0 + y1) / 2 + ux * down - uy * long / 2)
            page.insert_text(at, text, fontsize=size, fontname="helv", render_mode=3,
                             morph=(at, pymupdf.Matrix(long / natural, 1) * pymupdf.Matrix(-turn)))
    return len(found), _without_letters(drawings, labels) if labels else drawings


def text_lines(page) -> List[dict]:
    """Every line of text: {text, bbox, angle (degrees, clockwise on the page), size, long}."""
    out = []
    for block in page.get_text("dict").get("blocks", []):
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            text = "".join(s.get("text", "") for s in spans).strip()
            if not text:
                continue
            dx, dy = line.get("dir", (1, 0))
            size = max((s.get("size", 0) for s in spans), default=0)
            x0, y0, x1, y1 = line["bbox"]
            c, s = abs(dx), abs(dy)
            high = 1.2 * size
            long = ((x1 - x0) - high * s) / c if c >= s else ((y1 - y0) - high * c) / s
            out.append({"text": text, "bbox": (x0, y0, x1, y1), "angle": math.degrees(math.atan2(dy, dx)), "size": size, "long": max(long, size * 0.4)})
    return out
