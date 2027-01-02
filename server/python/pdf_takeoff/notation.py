#!/usr/bin/env python3
"""How bars and marks are written on drawings: one place for every pattern the reader knows."""
from __future__ import annotations

import re
from typing import Optional

BAR = r"(?P<grade>[TYHRDØø∅Φφ])\s*(?P<dia>\d{1,2})"
SPACED_RE = re.compile(rf"^{BAR}\s*(?:-|@|/)\s*(?P<spacing>\d{{2,3}})(?P<rest>.*)$", re.IGNORECASE)
COUNTED_RE = re.compile(rf"^(?P<count>\d{{1,2}})\s*{BAR}(?P<rest>(?!\s*[-@/]\s*\d).*)$", re.IGNORECASE)
LENGTH_RE = re.compile(r"^L\s*[=:]\s*(\d{3,5})$", re.IGNORECASE)
NUMBER_RE = re.compile(r"^\d{3,5}$")
BOTH_RE = re.compile(r"T\s*[&+]\s*B|B\s*[&+]\s*T|E\.?F\.?$", re.IGNORECASE)
BEAM_RE = re.compile(
    r"^(?P<mark>\d?[A-Z]{1,3}\d{0,3}[A-Z]?\*?)\s*\(\s*(?P<b>\d{2,4}(?:\s*/\s*\d{2,4})?)\s*[xX×]\s*"
    r"(?P<h>\d{3,4}(?:\s*/\s*\d{3,4})?)\s*\)\.?\s*(?:\(?INV(?:ERTED)?\b.*)?$")
TIE_RE = re.compile(r"^(TB|GB|SB)\d{1,2}[A-Z]?$")
TIE_MARK_RE = re.compile(r"^(TB|GB)\d{0,2}[A-Z]?$")
FOOTING_RE = re.compile(r"^(F|PF|C\.?\s?F)[\s-]?\d{1,2}[A-Z]?\*?$")
COLUMN_RE = re.compile(r"^C-?\d{1,2}[A-Z]?\*?$")
SLAB_RE = re.compile(r"^S\d{1,2}[A-Z]?$")
WALL_RE = re.compile(r"^(?:WALL|CORE|SW|CW|W)[\s.-]?\d{1,2}[A-Z]?$")
TOC_RE = re.compile(r"T\.?O\.?C\.?\s*\(?\s*([+-]?\d{1,4}\.\d{2,3})", re.IGNORECASE)
#: the words of a level mark whose figure stands above or below them
LEVEL_WORD_RE = re.compile(r"^T\.?O\.?(?:C|S\.?S|S)\.?$", re.IGNORECASE)
LEVEL_RE = re.compile(r"^\(?\s*([+-]?\d{1,3}\.\d{2,3})\s*\)?$")
#: sheets drawn in centimetres: "440.0" on a dimension, "Ø12@18cm" or "Ø12X707@18cm" (7.07 m long) on a bar
CM_RE = re.compile(r"^(\d{1,4}\.\d)$")
CM_BAR_RE = re.compile(rf"(?P<count>\d{{1,2}})?\s*{BAR}\s*(?:X\s*(?P<length>\d{{2,4}}))?\s*(?:cm)?\s*(?:@\s*(?P<spacing>\d{{1,2}}(?:\.\d)?)\s*cm\b)?", re.IGNORECASE)
#: bars of a schedule in centimetres: "Ø10@10cmc/c"
CM_SPACING_RE = re.compile(r"@\s*(\d{1,2}(?:\.\d)?)\s*cm\s*(?:c\s*/\s*c)?", re.IGNORECASE)
#: the marks of frames, used for the beams of a floor: "F-1" on a foundation plan is a footing
FRAME_RE = re.compile(r"^F-?\d{1,2}$")
DIAMETERS = {6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40}
MARK_RE = re.compile(r"^[A-Z]{1,4}-?\d{1,3}[A-Z]?\*?$")

_ARABIC_DIGITS = {ord(a): str(i) for i, a in enumerate("٠١٢٣٤٥٦٧٨٩")}
_ARABIC_DIGITS.update({ord(a): str(i) for i, a in enumerate("۰۱۲۳۴۵۶۷۸۹")})


def clean_mark(text: str) -> str:
    """One spelling per mark: "C.F1", "CF 1" and "CF-1" are CF1, "F01" is F1."""
    t = re.sub(r"[\s.\-_]", "", text.upper())
    t = re.sub(r"^(\d?[A-Z]+)0+(?=\d)", r"\1", t)
    return re.sub(r"^CW(?=\d)", "CORE", re.sub(r"^(?:WALL|SW)(?=\d)", "W", t))


def western_digits(text: str) -> str:
    """Arabic digits as 0-9. PDFs of Arabic Windows store "300" as its digits reversed."""
    def fix(m: "re.Match[str]") -> str:
        s = m.group(0).translate(_ARABIC_DIGITS)
        return s[::-1] if len(s) > 1 and s[0] == "0" else s
    return re.sub(r"[٠-٩۰-۹]+", fix, text)


def bar_of(m: "re.Match[str]") -> Optional[dict]:
    dia = int(m.group("dia"))
    if dia not in DIAMETERS:
        return None
    return {"dia": dia, "grade": "R" if m.group("grade").upper() == "R" else "T"}
