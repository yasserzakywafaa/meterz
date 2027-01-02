#!/usr/bin/env python3
"""
Rebar schedules exported from Revit (or typed by a QS) → steel by element, floor and bar size.

A Revit office that models its reinforcement sends the bar lists with the model: one Excel or CSV
schedule per element and floor ("حصر حديد سقف البدروم", "Raft rebar schedule"...). Each row is a bar
set: partition, rebar number, mark, quantity, bar diameter, bar length, the number of identical
members ("NUMBERS OF RFT") and usually the weight Revit computed. This reader:

- finds the header row and its columns by name (English or Arabic, any order);
- takes each row's weight from the schedule when it gives one (Revit groups identical sets, so the
  weight column is the only reliable total for grouped rows), otherwise quantity × length × members
  × the bar's unit weight;
- tells detail schedules from summaries (rows of "<varies>") and from copies (a bending schedule or
  an "extras" sheet whose bars are all in another schedule), so no bar is counted twice;
- names each schedule's element group and floor from its title and partition.

Usage: python3 rebar_schedule.py <file.xlsx|file.csv> [...]   (JSON between QTO_JSON_START / QTO_JSON_END)
"""

from __future__ import annotations

import collections
import csv
import io
import json
import os
import re
import statistics
import sys
from typing import Any, Dict, List, Optional, Tuple

# kg per metre: d² / 162.2 (steel 7850 kg/m³)
def kg_per_m(d: float) -> float:
    return d * d / 162.2


HEADERS = {
    "partition": r"^(partition|no|القسم|الجزء)$",
    "rebar_no": r"(rebar\s*number|bar\s*mark|^mark\s*no|رقم\s*السيخ)",
    "comments": r"^(comments?|ملاحظات)$",
    "mark": r"^(mark|label|العنصر|العلامة)$",
    "quantity": r"^(quantity|qty|no\.?\s*of\s*bars|عدد\s*الاسياخ|العدد)$",
    "dia": r"(bar\s*diameter|diameter|^dia\b|^ø|القطر)",
    # a total length is quantity x bar length already: checked before the per-bar length
    "total_length": r"(total\s*(bar\s*)?length|الطول\s*الكلي|اجمالي\s*الطول|إجمالي\s*الطول)",
    "length": r"(bar\s*length|^length|الطول)",
    "members": r"(numbers?\s*of\s*rft|no\.?\s*of\s*members|members|عدد\s*العناصر|التكرار)",
    "weight": r"(w[-\s]*total|total\s*weight|^weight|weight\s*\(kg\)|الوزن)",
}

GROUPS = [  # (BOQ group, pattern on the schedule's title and partition)
    ("Raft", r"(RAFT|لبش|\bMAT\b)"),
    ("Tie beams", r"(TIE\s*BEAM|\bTB\d|GROUND\s*BEAM|ميد|سمل)"),
    ("Isolated footings", r"(FOOTING|FOUNDATION|قواعد|قاعدة)"),
    ("Stairs", r"(STAIR|سلم|سلالم|درج)"),
    # first match wins: the specific groups come before the general ones
    ("Core walls", r"(CORE|SHEAR|\bSW[-_ ]?\d|كور)"),
    ("Walls", r"(\bRW|RETAIN|سانده|ساندة|حوائط|حائط|WALL)"),
    ("Columns", r"(COL|اعمد|أعمد|عمود)"),
    ("Beams", r"(BEAM|كمر)"),
    # "GROUND SLAB" is often the ground floor's suspended slab: only explicit on-grade names here
    ("Slab on grade", r"(ON[-_ ]?GRADE|\bSOG\b|GROUND[-_ ]?BEARING|على\s*(ال)?(ارض|أرض|التربة))"),
    ("Suspended slabs", r"(SLAB|سقف|بلاط|اسقف)"),
]

# One sheet often holds several elements: a "columns" schedule with the cores, the stairs beside them
# and mesh layers. The member's mark and the row's comment are more exact than the sheet's title.
MEMBERS = [  # (group, pattern on the mark, pattern on the comment)
    ("Core walls", r"^\s*(CORE|SHEAR|SW)[-_ ]?\d", r"(\bCORES?\b|SHEAR)"),
    ("Stairs", r"^\s*(STAIR|ST[-_ ]?\d)", r"(STAIR|سلم|سلالم|درج)"),
    ("Tie beams", None, r"(TIE[-_ ]?BEAM|ميد|سمل)"),
    ("Beams", None, r"(BEAM|كمر)"),
]
# B1, T2, B2-STAG, ADD-B-X, TOP: layers of a mesh, never bars of a column
LAYER = re.compile(r"^\s*([BT][12]|TOP|BOTTOM|ADD[-_ ][BT])(?![A-Z0-9])", re.I)

FLOORS = [  # (floor, pattern) – Arabic schedule titles name the floor in words
    ("Foundation", r"(لبش|RAFT|FOUND|قواعد)"),
    ("Basement", r"(بدروم|BASEMENT|\bB\d?\b)"),
    ("Ground floor", r"(ارضي|أرضي|GROUND|\bGF\b)"),
    ("First floor", r"(الاول|الأول|FIRST|\b1ST\b|\b1F\b)"),
    ("Second floor", r"(الثاني|SECOND|\b2ND\b|\b2F\b)"),
    ("Third floor", r"(الثالث|THIRD|\b3RD\b|\b3F\b)"),
    ("Fourth floor", r"(الرابع|FOURTH|\b4TH\b|\b4F\b)"),
    ("Roof", r"(سطح|ROOF)"),
]

# the specific level for the copy check: two basements are both "Basement" in the BOQ, but B1's
# schedule is not a copy of B2's
ORDINALS = {"اول": 1, "الاول": 1, "الأول": 1, "ثاني": 2, "الثاني": 2, "ثالث": 3, "الثالث": 3, "رابع": 4, "الرابع": 4}
LEVEL_RE = re.compile(r"(?:BASEMENT|بدروم|\bB)\s*[-_ ]?\s*(\d{1,2}|اول|الاول|الأول|ثاني|الثاني|ثالث|الثالث|رابع|الرابع)\b", re.I)

# a workbook is read up to these sizes: a schedule has a few thousand rows at most
MAX_SHEETS = 40
MAX_ROWS = 20000
MAX_COLS = 80

VARIES = re.compile(r"varies|متغير", re.I)
NUM = re.compile(r"-?\d+(?:[.,]\d+)?")


def _num(v: Any) -> Optional[float]:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if not s or VARIES.search(s):
        return None
    m = NUM.search(s.replace(",", "") if s.count(",") and "." in s else s.replace(",", "."))
    return float(m.group(0)) if m else None


def _unit(text: str) -> str:
    """"mm" or "m" when a header or cell names the unit ("Bar Length (mm)", "12.5 m"), else ""."""
    t = text.strip().lower()
    if re.search(r"(\bmm\b|ملم|مم\b|millimet)", t):
        return "mm"
    if re.search(r"(\(m\)|\[m\]|\bin\s+m\b|\d\s*m$|\bmetres?\b|\bmeters?\b|متر|\(م\))", t):
        return "m"
    return ""


def _weight_unit(text: str) -> float:
    """kg per unit a weight header or cell names: 1000 for tonnes, 1 for kg, 0 when it names none."""
    t = text.strip().lower()
    if re.search(r"(\bkgs?\b|كجم|كيلو|kilo)", t):
        return 1.0
    if re.search(r"(\(t\)|\[t\]|\btons?\b|\btonnes?\b|\d\s*t$|طن)", t):
        return 1000.0
    return 0.0


def _sheets(path: str) -> List[Tuple[str, List[List[Any]]]]:
    """(sheet title, rows) of every sheet that has data: a workbook may hold a cover or summary tab
    and one tab per floor."""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".csv":
        with open(path, "rb") as fh:
            raw = fh.read()
        # Revit writes its schedules as UTF-16
        text = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig", errors="replace")
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t") if text.strip() else csv.excel
        except csv.Error:
            # a title or preamble can confuse the sniffer: take the separator used most in the first lines
            head = "\n".join(text.splitlines()[:30])
            sep = max(",;\t", key=head.count)

            class dialect(csv.excel):  # noqa: N801
                delimiter = sep
        rows = []
        for r in csv.reader(io.StringIO(text), dialect):
            rows.append(r[:MAX_COLS])
            if len(rows) >= MAX_ROWS:
                break
        return [(os.path.splitext(os.path.basename(path))[0], rows)]
    import openpyxl  # noqa: WPS433

    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    sheets = []
    try:
        for ws in wb.worksheets[:MAX_SHEETS]:
            rows = []
            for r in ws.iter_rows(values_only=True, max_col=MAX_COLS):
                rows.append(list(r))
                if len(rows) >= MAX_ROWS:
                    break
            if any(any(c not in (None, "") for c in r) for r in rows):
                sheets.append((ws.title, rows))
    finally:
        wb.close()
    return sheets


def _header(rows: List[List[Any]]) -> Tuple[int, Dict[str, int]]:
    """Index of the header row and the column of each field."""
    best = (-1, {})
    for i, r in enumerate(rows[:15]):
        cols: Dict[str, int] = {}
        for j, c in enumerate(r):
            name = str(c or "").strip().lower()
            if not name:
                continue
            for field, pat in HEADERS.items():
                if field not in cols and re.search(pat, name, re.I):
                    cols[field] = j
                    break
        if "dia" in cols and len(cols) > len(best[1]):
            best = (i, cols)
    return best


def _match(table, text: str, default: str) -> str:
    for name, pat in table:
        if re.search(pat, text, re.I):
            return name
    return default


def _member_group(part: str, comment: str, mark: str, sheet_group: str) -> str:
    """The element group one row names; "" when it names none and the sheet's own counts."""
    own = _match(GROUPS, part, "") if part and not VARIES.search(part) else ""
    if (own or sheet_group) in ("Columns", "Walls", "Suspended slabs", "Raft", "Other reinforcement"):
        for group, by_mark, by_comment in MEMBERS:
            if (by_mark and re.search(by_mark, mark, re.I)) or re.search(by_comment, comment, re.I):
                return group
    if (own or sheet_group) == "Columns" and LAYER.match(comment) and (not mark or LAYER.match(mark)):
        return "Other reinforcement"
    return own


def _split_by_member(s: Dict[str, Any]) -> List[Dict[str, Any]]:
    """A detail sheet whose rows name several element groups (a Revit export of beams and columns
    together) becomes one schedule per group, "file.xlsx › Beams"; rows that name none stay with the
    sheet's own group."""
    rows = s.pop("_rows", [])
    s["sheet_group"] = s["group"]
    if s.get("kind") != "detail":
        return [s]
    by: Dict[str, List[int]] = collections.defaultdict(list)
    for i, r in enumerate(rows):
        by[r["group"] or s["group"]].append(i)
    if len(by) < 2:
        return [s]
    out = []
    # the sheet's own group first: it carries what is said about the whole sheet
    for g, idx in sorted(by.items(), key=lambda kv: kv[0] != s["group"]):
        mine = [rows[i] for i in idx]
        dia: Dict[int, float] = collections.defaultdict(float)
        for r in mine:
            dia[r["dia"]] += r["kg"]
        calc = [r["kg"] for r in mine if r["calculated"]]
        t = dict(s)
        t.update(file=s["file"] if g == s["group"] else f"{s['file']} › {g}", group=g, rows=len(mine), kg=round(sum(dia.values()), 2),
                 by_dia={str(k): round(v, 2) for k, v in sorted(dia.items())}, given_total_kg=None,
                 unmeasured_rows=sum(1 for r in mine if r["unmeasured"]), calculated_rows=len(calc), calculated_kg=round(sum(calc), 2),
                 signatures=[s["signatures"][i] for i in idx], row_kg=[s["row_kg"][i] for i in idx], scope=[s["scope"][i] for i in idx],
                 notes=[] if out else list(s["notes"]))
        out.append(t)
    return out


def read_schedules(path: str) -> List[Dict[str, Any]]:
    """One schedule per sheet with data (and per element group when a sheet's partitions name
    several); a workbook with several sheets is named "file.xlsx › sheet"."""
    return [t for s in _read_sheets(path) for t in _split_by_member(s)]


def _read_sheets(path: str) -> List[Dict[str, Any]]:
    sheets = _sheets(path)
    name = os.path.basename(path)
    if not sheets:
        return [_read(name, "", [])]
    if len(sheets) == 1:
        return [_read(name, sheets[0][0], sheets[0][1])]
    out = []
    for title, rows in sheets:
        s = _read(f"{name} › {title}", title, rows)
        # a cover or notes tab without a bar table is not reported as a schedule
        if s["kind"] != "not_a_schedule":
            out.append(s)
    return out or [_read(name, sheets[0][0], sheets[0][1])]


def read_schedule(path: str) -> Dict[str, Any]:
    """The first schedule of a file (one-sheet files and tests)."""
    return read_schedules(path)[0]


def _read(name: str, sheet: str, rows: List[List[Any]]) -> Dict[str, Any]:
    out: Dict[str, Any] = {"file": name, "title": "", "rows": 0, "kind": "detail", "kg": 0.0, "given_total_kg": None,
                           "by_dia": {}, "unmeasured_rows": 0, "group": "", "floor": "", "signatures": [], "row_kg": [], "scope": [],
                           "calculated_rows": 0, "calculated_kg": 0.0, "_rows": [], "notes": []}
    hi, cols = _header(rows)
    if hi < 0:
        out["kind"] = "not_a_schedule"
        out["notes"].append("no bar diameter column found")
        return out
    title = " ".join(str(c) for r in rows[:hi] for c in r if c not in (None, "")) or sheet or os.path.splitext(name)[0]
    out["title"] = title.strip()
    data = rows[hi + 1:]
    def col_values(f):
        return [v for r in data for v in [_num(r[cols[f]]) if f in cols and cols[f] < len(r) else None] if v]

    def in_mm(f, threshold):
        """Whether a length column is in millimetres: its header or cells say so, else by size."""
        if f not in cols:
            return False
        unit = _unit(str(rows[hi][cols[f]] or ""))
        if not unit:
            cells = [str(r[cols[f]]) for r in data[:200] if cols[f] < len(r) and isinstance(r[cols[f]], str)]
            units = [u for u in (_unit(c) for c in cells) if u]
            unit = max(set(units), key=units.count) if units else ""
        if unit:
            return unit == "mm"
        values = col_values(f)
        return bool(values) and statistics.median(values) > threshold

    def kg_per_unit() -> float:
        """Weights in tonnes ("Total Weight (t)") are turned into kg; kg is the default."""
        if "weight" not in cols:
            return 1.0
        unit = _weight_unit(str(rows[hi][cols["weight"]] or ""))
        if not unit:
            cells = [str(r[cols["weight"]]) for r in data[:200] if cols["weight"] < len(r) and isinstance(r[cols["weight"]], str)]
            units = [u for u in (_weight_unit(c) for c in cells) if u]
            unit = max(set(units), key=units.count) if units else 1.0
        return unit

    w_kg = kg_per_unit()
    if w_kg != 1.0:
        out["notes"].append("weights read in tonnes")
    mm = in_mm("length", 60)  # a bar's length in mm
    total_mm = in_mm("total_length", 600)  # a set's total length in mm
    partitions: collections.Counter = collections.Counter()
    by_dia: Dict[int, float] = collections.defaultdict(float)
    varies = 0
    n = 0

    def cell(r, f):
        j = cols.get(f)
        return r[j] if j is not None and j < len(r) else None

    for r in data:
        vals = [c for c in r if c not in (None, "")]
        if not vals:
            continue
        joined = " ".join(str(c) for c in vals)
        dia = _num(cell(r, "dia"))
        if re.search(r"grand\s*total|الاجمالي|الإجمالي|total", joined, re.I) or dia is None:
            # a total row: "Grand total: 1379 | 60351.12" or a lone number under the weight column
            w = _num(cell(r, "weight"))
            nums = [x for x in (_num(c) for c in vals) if x is not None]
            if w or nums:
                out["given_total_kg"] = w * w_kg if w else max(nums) * w_kg
            continue
        d = int(round(dia))
        if not 6 <= d <= 50:
            continue
        n += 1
        part = str(cell(r, "partition") or "").strip()
        if part and not VARIES.search(part):
            partitions[part] += 1
        q, ln, mem, w = _num(cell(r, "quantity")), _num(cell(r, "length")), _num(cell(r, "members")), _num(cell(r, "weight"))
        # a summary groups bars across members: its partition or mark reads "<varies>". A floor's
        # schedule grouped by mark (length "<varies>", weight given) is still a detail schedule.
        if VARIES.search(str(cell(r, "partition") or "")) or ("mark" in cols and VARIES.search(str(cell(r, "mark") or ""))):
            varies += 1
        if ln is not None and mm:
            ln /= 1000
        tl = _num(cell(r, "total_length"))
        if tl is not None and total_mm:
            tl /= 1000
        # a set repeated over 0 members has no steel; no number there means one member
        times = 1 if mem is None else mem
        calculated = unmeasured = False
        if w is not None and w > 0:
            kg = w * w_kg
        elif tl:
            # already quantity x length: only the members it repeats over multiply it
            kg = tl * times * kg_per_m(d)
            calculated = True
        elif q and ln:
            kg = q * ln * times * kg_per_m(d)
            calculated = True
        else:
            out["unmeasured_rows"] += 1
            unmeasured = True
            kg = 0.0
        # a sheet with weights leaves some rows empty: its own total misses them
        calculated = calculated and kg > 0 and "weight" in cols
        if calculated:
            out["calculated_rows"] += 1
            out["calculated_kg"] += kg
        by_dia[d] += kg
        out["row_kg"].append(kg)
        comment, mark = (str(cell(r, f) or "").strip() for f in ("comments", "mark"))
        out["_rows"].append({"part": part, "comment": comment, "mark": mark, "dia": d, "kg": kg, "calculated": calculated, "unmeasured": unmeasured})
        out["scope"].append((part, comment, d))
        out["signatures"].append("|".join(str(x) for x in (part, cell(r, "rebar_no"), d, ln and round(ln, 3), q, cell(r, "mark"))))
    out["rows"] = n
    out["kg"] = round(sum(by_dia.values()), 2)
    out["by_dia"] = {str(k): round(v, 2) for k, v in sorted(by_dia.items())}
    out["has_weights"] = "weight" in cols
    if n and varies >= max(2, 0.5 * n):
        out["kind"] = "summary"
    part = partitions.most_common(1)[0][0] if partitions else ""
    stem = os.path.splitext(name)[0]
    text = f"{out['title']} {part} {stem}"
    out["partition"] = part
    out["group"] = _match(GROUPS, text, "Other reinforcement")
    for row in out["_rows"]:
        row["group"] = _member_group(row["part"], row["comment"], row["mark"], out["group"])
    out["floor"] = _match(FLOORS, out["title"], "") or _match(FLOORS, stem, "") or _match(FLOORS, part, "")
    out["level"] = _level(out["floor"], out["title"], stem, part)
    out["calculated_kg"] = round(out["calculated_kg"], 2)
    weighed = out["kg"] - out["calculated_kg"]
    if out["given_total_kg"] and out["kg"] and min(abs(out["given_total_kg"] - v) for v in (out["kg"], weighed)) > max(5, 0.01 * out["kg"]):
        out["notes"].append(f"rows add up to {out['kg']:.0f} kg, the sheet's total says {out['given_total_kg']:.0f} kg")
    return out


def _level(floor: str, *texts: str) -> str:
    """The floor with its number when it has one: "Basement 2" for B2 / بدروم ثاني."""
    if floor != "Basement":
        return floor
    for t in texts:
        m = LEVEL_RE.search(t or "")
        if m:
            n = m.group(1)
            return f"Basement {ORDINALS.get(n, n)}"
    return floor


def combine(schedules: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Detail schedules count; copies and summaries are listed and used as checks."""
    det = [s for s in schedules if s["kind"] == "detail" and s["rows"]]
    # a copy: (nearly) every bar of it is in a bigger schedule – a bending schedule without weights,
    # or an "extras" sheet cut out of a floor's schedule
    for s in sorted(det, key=lambda s: s["rows"]):
        mine = set(s["signatures"])
        if not mine:
            continue
        for o in det:
            if o is s or o["kind"] != "detail" or o["rows"] < s["rows"]:
                continue
            if o["rows"] == s["rows"]:
                # same size: the one with weights stays; with equal weights, the first by file name
                ow, sw = bool(o.get("has_weights")), bool(s.get("has_weights"))
                if ow < sw or (ow == sw and o["file"] > s["file"]):
                    continue
            # a copy is of the same element group and floor: other floors can share bar sets
            if s.get("floor") and o.get("floor") and s["floor"] != o["floor"]:
                continue
            # B1 and B2 are both "Basement": numbered levels must match too
            sl, ol = s.get("level") or "", o.get("level") or ""
            if sl != s.get("floor") and ol != o.get("floor") and sl != ol:
                continue
            if s["group"] != o["group"] and "Other reinforcement" not in (s["group"], o["group"]):
                continue
            other = set(o["signatures"])
            # compare without the rebar number when a bending schedule renumbers the bars
            # fields: partition, bar number, diameter, length, quantity, member mark
            def key(x, keep):
                return "|".join(x.split("|")[i] for i in keep) if keep else x

            def share_on(keep):
                m = {key(x, keep) for x in mine}
                return len(m & {key(x, keep) for x in other}) / len(m) if m else 0.0

            strict = len(mine & other) / len(mine)
            marks = all(x.split("|")[5] not in ("", "None") for x in mine | other)
            if marks:
                # different members can share bar sets: the marks must match, or the bar numbers must
                # (a sheet cut out of a floor's schedule and relabelled keeps its bar numbers)
                tries = [(strict, None), (share_on((0, 2, 3, 4, 5)), (0, 2, 3, 4, 5)), (share_on((0, 1, 2, 3, 4)), (0, 1, 2, 3, 4))]
                share, keep = max(tries, key=lambda t: t[0])
                relabelled = share >= 0.85 and max(tries[0][0], tries[1][0]) < 0.85
            else:
                # a bending schedule without marks may renumber the bars
                share, keep = max([(strict, None), (share_on((0, 2, 3, 4)), (0, 2, 3, 4))], key=lambda t: t[0])
                relabelled = False
            if share >= 0.85:
                s["kind"] = "copy"
                s["copy_of"] = o["file"]
                s["notes"].append(f"{share:.0%} of its bars are in {o['file']}"
                                  + (" under other member marks" if relabelled else "") + ": not counted again")
                # the bars that are not in the other schedule still count
                theirs = {key(x, keep) for x in other}
                extra = collections.defaultdict(float)
                for sig, kg in zip(s["signatures"], s.get("row_kg") or []):
                    if key(sig, keep) not in theirs:
                        extra[sig.split("|")[2]] += kg
                if sum(extra.values()) > 0:
                    s["extra_kg"] = round(sum(extra.values()), 2)
                    s["extra_by_dia"] = {d: round(v, 2) for d, v in extra.items()}
                    s["notes"].append(f"its other bars ({s['extra_kg']:.0f} kg) are not in {o['file']} and are counted")
                break
    counted = [s for s in schedules if s["kind"] == "detail" and s["rows"]]
    lines: Dict[Tuple[str, str], Dict[str, Any]] = {}
    by_dia: Dict[str, float] = collections.defaultdict(float)
    for s in counted + [s for s in schedules if s["kind"] == "copy" and s.get("extra_kg")]:
        copy = s["kind"] == "copy"
        k = (s["group"], s["floor"])
        ln = lines.setdefault(k, {"group": s["group"], "floor": s["floor"], "kg": 0.0, "by_dia": collections.defaultdict(float), "files": [], "unmeasured_rows": 0})
        ln["kg"] += s["extra_kg"] if copy else s["kg"]
        ln["unmeasured_rows"] += 0 if copy else s.get("unmeasured_rows", 0)
        ln["files"].append(s["file"])
        for d, v in (s["extra_by_dia"] if copy else s["by_dia"]).items():
            ln["by_dia"][d] += v
            by_dia[d] += v
    checks = []
    for s in schedules:
        if s["kind"] != "summary":
            continue
        # only the bars the summary is about: its comments ("COLUMN STARTERS") against those of the detail
        # sheets, so that stairs listed in a columns sheet do not hide missing column bars
        about = {c.lower() for _, c, _ in s.get("scope") or [] if c and not VARIES.search(c)}
        same = [c for c in counted if s["group"] in (c["group"], c.get("sheet_group"))]
        detail: Dict[int, float] = collections.defaultdict(float)
        files = []
        for c in same:
            used = [(d, kg) for (part, com, d), kg in zip(c.get("scope") or [], c.get("row_kg") or []) if not about or {part.lower(), com.lower()} & about]
            for d, kg in used:
                detail[d] += kg
            name = c["file"].split(" › ")[0] if c["group"] != c.get("sheet_group") else c["file"]
            if used and name not in files:
                files.append(name)
        given = s["kg"] or s["given_total_kg"] or 0
        gaps = {d: float(s["by_dia"].get(str(d), 0)) - detail.get(d, 0) for d in sorted({*map(int, s["by_dia"]), *detail})} if s["kg"] else {}
        checks.append({"summary": s["file"], "summary_kg": round(given, 1), "group": s["group"], "detail_kg": round(sum(detail.values()), 1), "detail_files": files,
                       "gap_by_dia": {str(d): round(v, 1) for d, v in gaps.items() if abs(v) > max(50, 0.01 * given) / 5}})
    # a floor whose columns have links only, while other floors list bigger bars: its main bars are missing
    links_only = []
    for g in ("Columns", "Core walls"):
        floors: Dict[str, int] = collections.defaultdict(int)
        for c in counted:
            if c["group"] == g and c["kg"] > 0:
                floors[c["floor"]] = max(floors[c["floor"]], *(int(d) for d, kg in c["by_dia"].items() if kg > 0))
        if max(floors.values(), default=0) >= 12:
            links_only += [{"group": g, "floor": f, "max_dia": d} for f, d in floors.items() if d <= 10]
    order = [g for g, _ in GROUPS] + ["Other reinforcement"]
    floors = [f for f, _ in FLOORS] + [""]
    out_lines = sorted(lines.values(), key=lambda l: (order.index(l["group"]), floors.index(l["floor"]) if l["floor"] in floors else 99))
    for l in out_lines:
        l["kg"] = round(l["kg"], 1)
        l["by_dia"] = {d: round(v, 1) for d, v in sorted(l["by_dia"].items(), key=lambda kv: int(kv[0]))}
    for s in schedules:
        s.pop("signatures", None)
        s.pop("row_kg", None)
        s.pop("scope", None)
        s.pop("_rows", None)
    return {
        "schedules": schedules,
        "lines": out_lines,
        "by_dia": {d: round(v, 1) for d, v in sorted(by_dia.items(), key=lambda kv: int(kv[0]))},
        "total_kg": round(sum(l["kg"] for l in out_lines), 1),
        "checks": checks,
        "links_only": links_only,
    }


def main(argv: List[str]) -> int:
    if len(argv) < 2:
        print("usage: rebar_schedule.py <schedule.xlsx|.csv> [...]", file=sys.stderr)
        return 2
    scheds = []
    for p in argv[1:]:
        try:
            scheds.extend(read_schedules(p))
        except Exception as exc:  # one unreadable file does not stop the others
            scheds.append({"file": os.path.basename(p), "kind": "error", "rows": 0, "kg": 0.0, "notes": [f"{type(exc).__name__}: {exc}"[:300]],
                           "signatures": [], "by_dia": {}})
    print("QTO_JSON_START")
    print(json.dumps(combine(scheds), ensure_ascii=False, default=str))
    print("QTO_JSON_END")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
