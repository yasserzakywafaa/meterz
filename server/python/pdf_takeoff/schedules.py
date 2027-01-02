#!/usr/bin/env python3
"""
Reinforcement schedules: the bars of every mark, whatever the office calls its columns.

Columns are understood by their words (BOTTOM, TOP, MAIN, HANGERS, LEFT, MIDSPAN, ZONE A, SPACING ...) and
by the letters most beam schedules share: (A) and (B) bottom bars, (C) top bars along the whole beam,
(D) over inner supports, (E) at the outer ends, (F) over the support of a cantilever. What is not
understood is listed in `unread`.
"""
from __future__ import annotations

import json
import re
import sys
from typing import Dict, List, Optional, Tuple

from notation import BAR, CM_SPACING_RE, COLUMN_RE, FOOTING_RE, MARK_RE, SLAB_RE, TIE_RE, WALL_RE, bar_of, clean_mark, western_digits

EMPTY_RE = re.compile(r"[\s_.\-–—]*")
#: bars anywhere in a cell: "3*6R8/m'", "7T12/m'", "T16@150/m'", "18Ø16"
TOKEN_RE = re.compile(rf"(?:(?P<sets>\d)\s*[*×x]\s*)?(?P<count>(?<!\d)\d{{1,2}})?\s*{BAR}(?!\d)"
                      r"(?:\s*[-@/]\s*(?P<spacing>\d{2,3})(?!\d))?(?P<per>\s*/\s*m\b\s*'?)?", re.IGNORECASE)
#: words beside bars that say nothing new
FILLER_RE = re.compile(r"\b(?:VERT(?:ICAL)?|VL|HZ|HORIZONTAL|BARS?|LINKS?|TIES?|STIRRUPS?)\b\.?", re.IGNORECASE)


def add_row_marks(table, rows: List[List[str]], lines: List[dict]) -> List[List[str]]:
    """Put back a schedule's TYPE column when it was drawn outside the grid found_tables() saw."""
    first = [clean_mark(r[0]) if r else "" for r in rows]
    if any(MARK_RE.match(c) for c in first):
        return rows
    x0 = table.bbox[0]
    beside = [l for l in lines if x0 - 90 <= l["bbox"][0] and l["bbox"][2] <= x0 + 2
              and MARK_RE.match(clean_mark(l["text"]))]
    if len(beside) < 2:
        return rows
    marks = []
    for row in table.rows:
        y0, y1 = row.bbox[1], row.bbox[3]
        hit = [l for l in beside if y0 <= (l["bbox"][1] + l["bbox"][3]) / 2 <= y1]
        marks.append(clean_mark(hit[0]["text"]) if len(hit) == 1 else "")
    if sum(1 for m in marks if m) < 2 or len(marks) != len(rows):
        return rows
    return [[m] + r for m, r in zip(marks, rows)]


def parse_bars(cell: str) -> Tuple[List[dict], List[str]]:
    """"3T16+2T12" -> bars; what is not understood comes back as text."""
    bars, unread = [], []
    for part in re.split(r"[+\n,]|\s{2,}", western_digits(cell or "")):
        p = part.strip()
        if EMPTY_RE.fullmatch(p):
            continue
        m = re.match(rf"^(?P<count>\d{{1,2}})?\s*{BAR}(?:\s*[-@/]\s*(?P<spacing>\d{{2,3}}))?$", p, re.IGNORECASE)
        bar = bar_of(m) if m else None
        if bar and (m.group("count") or m.group("spacing")):
            bars.append({**bar, "count": int(m.group("count")) if m.group("count") else None,
                         "spacing": int(m.group("spacing")) if m.group("spacing") else None, "text": p})
            continue
        found, rest = _loose_bars(p)
        if found and EMPTY_RE.fullmatch(FILLER_RE.sub("", rest)):
            bars += found
        else:
            unread.append(p)
    return bars, unread


def _loose_bars(text: str) -> Tuple[List[dict], str]:
    """All bars in a text, and the text without them. So many per metre becomes a spacing."""
    bars = []
    for m in TOKEN_RE.finditer(text):
        bar, count = bar_of(m), int(m.group("count") or 0) or None
        spacing = int(m.group("spacing")) if m.group("spacing") else None
        if not bar or not (count or spacing):
            return [], text
        if m.group("per") and not spacing and count:
            spacing, count = round(1000 / count, 2), None
        bars.append({**bar, "count": int(m.group("sets")) if m.group("sets") else count, "spacing": spacing, "text": m.group(0).strip()})
    return bars, TOKEN_RE.sub(" ", text) if bars else text


def _kind_of(title: str, header: str, marks: List[str]) -> Optional[str]:
    if marks and all(WALL_RE.match(m) for m in marks):
        return "wall"
    if re.search(r"\bFRAME\b", header.upper()) and "STIRRUP" in header.upper():
        return "beam"  # the beams of a floor named after their frames
    for text in (title.upper(), header.upper()):
        for word, kind in (("TIE BEAM", "tie_beam"), ("GROUND BEAM", "tie_beam"), ("GRADE BEAM", "tie_beam"), ("FOOTING", "footing"),
                           ("COLUMN", "column"), ("SLAB", "slab"), ("BEAM", "beam")):
            if word in text:
                return kind
    for rx, kind in ((TIE_RE, "tie_beam"), (FOOTING_RE, "footing"), (COLUMN_RE, "column"), (SLAB_RE, "slab")):
        if marks and all(rx.match(m) for m in marks):
            return kind
    return None


def _beam_role(code: str, group: str, kind: str) -> Optional[str]:
    """What a column of a beam schedule holds, from its own header (`code`) and the ones above it."""
    c = code.strip("() .")
    if re.search(r"STIRRUP|\bLINKS?\b", group):
        zone = re.search(r"ZONE\s*[-–]?\s*\(?\s*([AB])\b", group)
        if zone:
            return "links_ends" if zone[1] == "A" else "links_middle"
        return "links_ends" if c in ("LEFT", "RIGHT") else "links_middle" if c in ("SPAN", "MID", "MIDSPAN", "MIDDLE") else None
    if "BOTTOM" in group or re.search(r"\bBOTT?\b", group):
        return "bottom" if re.fullmatch(r"[AB]|MAIN|ADD|ADDITIONAL", c) or re.search(r"\bBOTT(?:OM)?\b", c) else None
    if re.search(r"\bTOP\b", group):
        if kind == "tie_beam":
            return "top"
        if re.match(r"HANG", c) or c in ("C", "MAIN", "SPAN", "MID", "MIDSPAN", "MIDDLE"):
            return "hangers"
        if re.match(r"(?:TOP )?EXTRA\b", c):
            return "top_inner"
        if re.match(r"TOP REINF", c):
            return "hangers"
        return {"D": "top_inner", "ADD": "top_inner", "E": "top_outer", "F": "top_cantilever", "LEFT": "top_left", "RIGHT": "top_right"}.get(c)
    return "side" if "SIDE" in group else None


def _side_of(text: str) -> Optional[int]:
    """Length first, then width, then depth: 0, 1 or 2 for a footing's column."""
    words = text.upper()
    for rx, n in ((r"THICK|DEPTH|HEIGHT", 2), (r"LONG|LENGTH", 0), (r"SHORT|TRANS|W?I?DTH", 1)):
        if re.search(rx, words):
            return n
    return None


def _storey_cell(text: str) -> Tuple[List[int], List[dict], List[str]]:
    """Sizes, bars and the rest of a column's or wall's cell, in whatever order they are written."""
    sizes: List[int] = []
    bars: List[dict] = []
    rest: List[str] = []
    for part in re.split(r"[\n+]", text):
        p = part.strip()
        size = re.fullmatch(r"(\d{2,4})\s*[Xx×]\s*(\d{2,4})", p)
        if size:
            sizes += [int(size[1]), int(size[2])]
        elif re.fullmatch(r"\d{3,4}", p):
            sizes.append(int(p))
        elif not EMPTY_RE.fullmatch(p):
            found, unread = parse_bars(p)
            bars += found
            rest += unread
    return sizes, bars, rest


def _mend(row: List[str]) -> List[str]:
    """A number that slipped over the line into the cell before: "... HZ. 3" | "T22 VL." """
    for c in range(1, len(row) - 1):
        slipped = re.search(r"(?<=[A-Z.]) (\d{1,2})$", row[c])
        if slipped and re.search(rf"(^|\n){BAR}(?!\s*[-@/\d])", row[c + 1]):
            row[c] = row[c][:slipped.start()]
            row[c + 1] = re.sub(rf"(^|\n)(?={BAR}(?!\s*[-@/\d]))", lambda m: m.group(1) + slipped[1], row[c + 1], count=1)
    return row


def read_schedule(table: dict, texts: list) -> Optional[dict]:
    """A reinforcement schedule as bars per mark. Cells that are not understood are listed."""
    in_mm = lambda text: CM_SPACING_RE.sub(lambda m: f"@{round(float(m[1]) * 10)}", text)
    rows = [_mend([in_mm(western_digits(c)) for c in r]) for r in table["rows"]]
    is_row = lambda r: bool(r and MARK_RE.match(clean_mark(r[0])))
    start = next((i for i, r in enumerate(rows) if is_row(r)), None)
    if not start:
        # a core: several walls in one section, its mark anywhere in the table
        cores = sorted({clean_mark(c) for r in rows for c in r if re.fullmatch(r"(?:CORE|CW)[\s.-]?\d{1,2}", c.strip(), re.IGNORECASE)})
        return {"kind": "wall", "title": "", "table_id": table["id"], "bbox": table["bbox"],
                "rows": [{"mark": m, "unread": ["a core: several walls in one section"]} for m in cores]} if cores else None
    head, body = rows[:start], [r for r in rows[start:] if is_row(r)]
    x0, y0, x1, _ = table["bbox"]
    above = [t for t in texts if t.bbox[0] < x1 and t.bbox[2] > x0 - 90 and 0 <= y0 - t.bbox[3] <= 130
             and re.search(r"SCHEDULE", t.text, re.IGNORECASE)]
    title = min(above, key=lambda t: y0 - t.bbox[3]).text if above else ""
    header = " ".join(c for r in head for c in r)
    marks = [clean_mark(r[0]) for r in body]
    kind = table.get("kind") or _kind_of(title, header, marks)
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
    for mark, r in zip(marks, body):
        row: dict = {"mark": mark, "unread": []}

        def put(key: str, c: int, text: Optional[str] = None) -> None:
            bars, unread = parse_bars(r[c] if text is None else text)
            if bars:
                row.setdefault(key, []).extend(bars)
            row["unread"] += [f"{codes[c] or key}: {u}" for u in unread]

        if kind in ("beam", "tie_beam"):
            _beam_row(r, row, put, kind, codes, groups, len(head))
            _tighter_at_the_ends(row)
            if re.search(r"\(\s*CM\s*\)", header, re.IGNORECASE):
                row.update({k: row[k] * 10 for k in ("b_mm", "h_mm") if row.get(k, 999) <= 200})
        elif kind == "slab":
            for c in range(1, len(r)):
                if r[c].strip() in ("", "-"):
                    continue
                put("bottom" if "BOTTOM" in groups[c] or codes[c] == "A" else "top", c)
        elif kind == "footing":
            _footing_row(r, row, put, codes, groups)
        elif kind in ("column", "wall"):
            _storeys_row(r, row, groups, kind == "wall")
        out_rows.append(row)
    return {"kind": kind, "title": title, "table_id": table["id"], "bbox": table["bbox"], "rows": out_rows}


def _tighter_at_the_ends(row: dict) -> None:
    """Two kinds of stirrups without a place, of one bar size: the closer ones stand at the ends of the span."""
    links = row.get("links", [])
    if len(links) == 2 and links[0]["dia"] == links[1]["dia"] and len({b["spacing"] for b in links} - {None}) == 2:
        ends, middle = sorted(row.pop("links"), key=lambda b: b["spacing"])
        row.update(links_ends=[ends], links_middle=[middle])


def _beam_row(r: List[str], row: dict, put, kind: str, codes: List[str], groups: List[str], heads: int) -> None:
    by_place = any(re.fullmatch(r"\(?[A-F]\)?|LEFT|RIGHT|MAIN|HANG.*|(?:STR\W*)?ZONE.*|DIM.*|(?:TOP )?EXTRA.*", c) and re.search(r"\bTOP\b|BOTT|STIRRUP|LINK", g)
                   for c, g in zip(codes, groups))
    own = lambda c: groups[c].split(" | ")[-2 if heads > 1 else 0]
    for c in range(1, len(r)):
        code, text = re.sub(r"\s*\(\s*[CM]?M\s*\)$", "", codes[c]), r[c].strip()
        if EMPTY_RE.fullmatch(text) or text == "0":
            continue
        toc = re.fullmatch(r"\(?\s*([+-]?\d{1,4}\.\d{2,3})\s*\)?", text)
        spaced = re.search(r"\d\s*[-@]\s*\d{2,3}$", text)
        if "REMARK" in code or code == "NOTES":
            long_bars = re.search(rf"({BAR}\s*[-@]\s*\d{{2,3}})\s*LONG", text, re.IGNORECASE)
            if long_bars:
                put("side", c, long_bars[1])
            elif re.search(r"\d", text):
                row["unread"].append(f"{code}: " + text.replace("\n", " "))
            continue
        if re.match(r"SPACING", code) and re.fullmatch(r"\d{2,3}", text) and re.match(r"DIM|DIA", codes[c - 1]):
            put(_beam_role(code, groups[c], kind) or "links", c, f"{r[c - 1].strip()}@{text}")
            continue
        if re.match(r"DIM|DIA", code) and c + 1 < len(codes) and codes[c + 1].startswith("SPACING"):
            continue
        size = re.fullmatch(r"B|T|H|D|WIDTH|DEPTH|HEIGHT", code)
        if toc:
            row["toc"] = float(toc.group(1))
        elif size and re.fullmatch(r"\d{2,4}", text):
            row["b_mm" if code in ("B", "WIDTH") else "h_mm"] = int(text)
        elif by_place and _beam_role(code, groups[c], kind):
            role = _beam_role(code, groups[c], kind)
            if code == "RIGHT" and role == "links_ends":
                if text.replace(" ", "") != r[c - 2].strip().replace(" ", ""):
                    row["unread"].append(f"{code}: {text}")
            else:
                put(role, c)
        elif re.fullmatch(r"A\d?", code) or (code not in ("C5",) and "BOTT" in own(c) + code and not spaced and kind == "tie_beam"):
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
        elif kind == "tie_beam" and re.fullmatch(r"[2-8]", text):
            row["legs"] = int(text)
        # a merged header can reach over the next column: spaced mild steel is a stirrup, not a side bar
        elif (code == "E" or "SIDE" in own(c)) and not (spaced and re.match(r"(\d+\s*)?R", text)):
            put("side", c)
        elif spaced:
            put("links", c)
        elif "TOP" in groups[c]:
            put("top", c)
        else:
            row["unread"].append(f"{code}: {text}")


def _footing_row(r: List[str], row: dict, put, codes: List[str], groups: List[str]) -> None:
    sizes: Dict[str, List[Tuple[Optional[int], int]]] = {"pc": [], "rc": []}
    bars: Dict[str, List[Tuple[Optional[int], int]]] = {"bottom": [], "top": []}
    for c in range(1, len(r)):
        text = re.sub(r"^[\s_]+", "", r[c].strip())
        name = groups[c].split(" | ")
        if re.fullmatch(r"\d{2,5}", text):
            # the nearest header that says which concrete it is
            which = next(("pc" if p else "rc" for h in reversed(name)
                          for p, q in [(re.search(r"\bP\.?\s?C\b|PLAIN", h), re.search(r"\bR\.?\s?C\b|REINF", h))] if bool(p) != bool(q)), "rc")
            sizes[which].append((_side_of(codes[c]), int(text)))
        elif not EMPTY_RE.fullmatch(text) and "REMARK" not in codes[c]:
            bars["top" if re.search(r"\bTOP\b", groups[c]) else "bottom"].append((_side_of(codes[c]), c))
    for key, found in sizes.items():
        if len(found) >= 3:
            named = {side: v for side, v in found[:3]}
            row[f"{key}_mm"] = [named[0], named[1], named[2]] if set(named) == {0, 1, 2} else [v for _, v in found[:3]]
    for key, found in bars.items():
        # along the length first, then along the width
        for _, c in sorted(found, key=lambda x: x[0]) if {s for s, _ in found} == {0, 1} else found:
            put(key, c)


WALL_BAR_RE = re.compile(rf"({BAR}\s*[-@/]\s*\d{{2,3}})\s*(?P<way>V(?:L|ERT\w*)?|H(?:Z|OR\w*)?|LINKS?|TIES?)\b\.?", re.IGNORECASE)


def _storeys_row(r: List[str], row: dict, groups: List[str], wall: bool = False) -> None:
    storeys: List[dict] = []
    for c in range(1, len(r)):
        span = groups[c].split(" | ")[0]
        text = r[c].strip()
        if "REMARK" in span or EMPTY_RE.fullmatch(text):
            continue
        st = next((s for s in storeys if s["span"] == span), None)
        if not st:
            st = {"span": span, "bars": [], "b_mm": None, "h_mm": None, "shape": None}
            storeys.append(st)
        if re.fullmatch(r"\d{1,2}", text):
            st["shape"] = text
            continue
        for m in WALL_BAR_RE.finditer(text) if wall else ():
            way = m["way"][0].upper()
            st.setdefault({"V": "vertical", "H": "horizontal"}.get(way, "ties"), []).extend(parse_bars(m[1])[0])
        sizes, bars, rest = _storey_cell(WALL_BAR_RE.sub(" ", text) if wall else text)
        if len(sizes) >= 2 and not st["b_mm"]:
            st["b_mm"], st["h_mm"] = sizes[:2]
        row["unread"] += [f"size {v}" for v in sizes[2:]] + rest
        st["bars"] += [b for b in bars if not b["spacing"]]
        links = [b for b in bars if b["spacing"]]
        if links:
            st.setdefault("links", []).extend(links)
    row["storeys"] = storeys


STOREY_RE = re.compile(r"^(?:FROM\s+)?(.+?)\s+TO\s+(.+)$", re.IGNORECASE)


def read_standing_columns(texts: list, segs: list, k: Optional[float]) -> Optional[dict]:
    """
    A column schedule that stands on its side: the marks in one row, and for every storey a row MAIN BARS, a
    row TIES and a sketch of the section. The sketch is drawn to scale, so it gives the size (`k`: points per mm).
    """
    level = [t for t in texts if t.horizontal]
    mains = sorted((t for t in level if re.fullmatch(r"(?:MAIN|VERT\w*)\s*BARS?", t.text.strip(), re.IGNORECASE)), key=lambda t: t.y)
    ties = [t for t in level if re.fullmatch(r"TIES|LINKS|STIRRUPS", t.text.strip(), re.IGNORECASE)]
    marks: List[list] = []
    for t in sorted((t for t in level if COLUMN_RE.match(t.text.strip())), key=lambda t: t.y):
        if marks and abs(marks[-1][0].y - t.y) < t.size:
            marks[-1].append(t)
        else:
            marks.append([t])
    row = max(marks, key=len, default=[])
    if not mains or len(row) < 2:
        return None
    row.sort(key=lambda t: t.x)
    half = min(b.x - a.x for a, b in zip(row, row[1:])) / 2
    names = [t for t in texts if not t.horizontal and STOREY_RE.match(t.text.strip())]
    out = []
    for m in row:
        storeys, unread = [], []
        cell = lambda y, size: [t for t in level if abs(t.x - m.x) < half and abs(t.y - y) < 0.6 * size]
        for n, main in enumerate(mains):
            end = mains[n + 1].y - main.size if n + 1 < len(mains) else main.y + (main.y - mains[n - 1].y if n else 30 * main.size)
            bars, rest = parse_bars(" ".join(t.text for t in cell(main.y, main.size)))
            if not bars:
                continue
            name = min((t for t in names if main.y - main.size <= t.y <= end), key=lambda t: abs(t.y - (main.y + end) / 2), default=None)
            tie = min((t for t in ties if 0 < t.y - main.y < 4 * main.size), key=lambda t: t.y, default=None)
            links, more = parse_bars(" ".join(t.text for t in cell(tie.y, tie.size))) if tie else ([], [])
            st = {"span": re.sub(r"\s+", " ", name.text.strip().upper()) if name else "", "bars": bars, "b_mm": None, "h_mm": None, "shape": None}
            if links:
                st["links"] = links
            size = _sketch_size(segs, m.x, half, (tie or main).y + main.size, end, k)
            if size:
                st.update(b_mm=size[0], h_mm=size[1], size_from="drawn")
            storeys.append(st)
            unread += rest + more
        if storeys:
            out.append({"mark": clean_mark(m.text), "unread": unread, "storeys": storeys})
    if not out:
        return None
    box = [min(t.bbox[0] for t in mains), min(min(t.bbox[1] for t in mains), min(t.bbox[1] for t in row)), row[-1].x + half,
           max(max(t.bbox[3] for t in mains), max(t.bbox[3] for t in row))]
    return {"kind": "column", "title": "", "table_id": "standing", "bbox": [round(v, 1) for v in box], "rows": out}


def _sketch_size(segs: list, x: float, half: float, top: float, bottom: float, k: Optional[float]) -> Optional[Tuple[int, int]]:
    """Width and depth of the section drawn in a cell: its largest two lines that share a corner."""
    if not k:
        return None
    own = [s for s in segs if 150 * k <= s.length and s.length < 1.9 * half and (
        (s.horizontal and top < s.c < bottom and x - half < s.lo and s.hi < x + half)
        or (not s.horizontal and x - half < s.c < x + half and top < s.lo and s.hi < bottom))]
    flat, up = [s for s in own if s.horizontal], [s for s in own if not s.horizontal]
    best = max(((h.length * v.length, h.length, v.length) for h in flat for v in up
                if min(abs(v.c - h.lo), abs(v.c - h.hi)) < 0.7 and min(abs(h.c - v.lo), abs(h.c - v.hi)) < 0.7), default=None)
    if not best:
        return None
    mm = sorted(int(round(v / k / 25) * 25) for v in best[1:])
    return mm[0], mm[1]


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


if __name__ == "__main__":  # tables whose cells were copied by the AI and found on the sheet: [{kind, rows}] on stdin
    copied = [{**t, "id": f"copied-{i}", "bbox": [0, 0, 0, 0]} for i, t in enumerate(json.load(sys.stdin), 1)]
    print(json.dumps([s for s in (read_schedule(t, []) for t in copied) if s]))
