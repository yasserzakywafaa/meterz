#!/usr/bin/env python3
"""
BIM model reader for the takeoff.

Reads a Revit project (.rvt, with the open-source Apache-2.0 ``rvt`` reader: no Revit needed) or an
IFC model (.ifc, with IfcOpenShell) and writes one list of structural elements: what each one is
(footing, plain concrete, tie beam, beam, column, slab, slab on grade, RC wall/parapet), its level,
its section and size, its plan footprint, where the geometry came from, and the reinforcement
written in its parameters (10T12, T12-200, 4T16...).

No quantity is computed here: the TypeScript side (bimTakeoff + dwgHybrid/calculator.ts) turns the
elements into volumes, bar weights and BOQ lines with the same rules as the drawing takeoff, so a
model and its drawings can be compared line by line.

Usage: python3 bim_reader.py <model.rvt|model.ifc>   (JSON between QTO_JSON_START / QTO_JSON_END)
"""

from __future__ import annotations

import collections
import csv
import io
import json
import math
import os
import re
import sys
from typing import Any, Dict, List, Optional, Tuple

FT = 0.3048

BAR_COUNT_RE = re.compile(r"^\s*(?:(\d{1,2})\s*[xX×]\s*)?(\d{1,3})\s*[TRYØ]\s*(\d{1,2})\s*$", re.I)   # 10T12, 2X2T10
BAR_SPACING_RE = re.compile(r"^\s*[TRYØ]\s*(\d{1,2})\s*(?:[-@/]|\s+@?\s*)(\d{2,3})\s*$", re.I)       # T12-200, T10@150
PLAIN_RE = re.compile(r"(\bP\.?C\b|PC[-_ ]|PLAIN|LEAN|BLINDING)", re.I)
MASONRY_RE = re.compile(r"(CMU|BLOCK|BRICK|MASONRY|HOLLOW|AAC|GYPSUM|PARTITION|STUD|CURTAIN|GLAZ)", re.I)
RC_WALL_RE = re.compile(r"(\bRC\b|RC[-_ ]|CONCRETE|C\d{2}|PARPT|PARAPET|SHEAR|RETAIN|CORE|\bRW\d*\b|\bSW[-_ ]?\d|RAMP)", re.I)
# shear / core walls: the BOQ (and the rebar schedules) list them apart from other walls
CORE_WALL_RE = re.compile(r"(CORE|SHEAR|\bSW[-_ ]?\d)", re.I)
PARAPET_RE = re.compile(r"(PARPT|PARAPET|UPSTAND)", re.I)
SOG_RE = re.compile(r"(ON[-_ ]?GRADE|SOG\b|GROUND[-_ ]?SLAB|GROUND[-_ ]?BEARING|BASESLAB)", re.I)
TIE_RE = re.compile(r"(\bTB\d*|TIE[-_ ]?BEAM|GROUND[-_ ]?BEAM|GRADE[-_ ]?BEAM|PLINTH)", re.I)
FOUNDATION_LEVEL_RE = re.compile(r"(FOUND|FOOTING|FDN|FNDN|PILE|BASEMENT[-_ ]?SLAB)", re.I)
STRIP_RE = re.compile(r"(STRIP|WALL[-_ ]?FOUND|CONTINUOUS)", re.I)
RAFT_RE = re.compile(r"(RAFT|\bMAT\b|لبشة|لبشه)", re.I)
# thickness written in a type name: "240 mm", "25 cm", "SLAB 25", "RAFT 90", "RAFT-PC-10" (bare: cm up
# to 100, so "SLAB 200" / "FLOOR 150" are millimetres)
THK_MM_RE = re.compile(r"(\d{2,4})\s*mm\b", re.I)
THK_CM_EXPLICIT_RE = re.compile(r"(\d{1,3}(?:\.\d)?)\s*cm\b", re.I)
THK_BARE_RE = re.compile(r"(?:SLAB|RAFT|PC|SOG|FLOOR|TOPPING|STAIR)[-_ ]*(\d{1,4})\s*$", re.I)


def thickness_from_name(name: str, model: float = 0.0) -> float:
    """Thickness (m) written in a floor type's name, 0 when none: Revit offices name floor types by it.

    A bare number ("SLAB 25", "FLOOR 100") may be cm or mm: the reading nearer the model's stored
    thickness is taken; without one, cm up to 100 and mm above."""
    name = (name or "").strip()
    m = THK_MM_RE.search(name)
    if m and 50 <= int(m.group(1)) <= 3000:
        return int(m.group(1)) / 1000
    m = THK_CM_EXPLICIT_RE.search(name)
    if m and 5 <= float(m.group(1)) <= 300:
        return float(m.group(1)) / 100
    m = THK_BARE_RE.search(name)
    if m:
        v = int(m.group(1))
        readings = [x for x, ok in ((v / 100, 5 <= v <= 300), (v / 1000, 50 <= v <= 3000)) if ok]
        if model > 0 and readings:
            return min(readings, key=lambda x: abs(math.log(x / model)))
        if 5 <= v <= 100:
            return v / 100
        if 100 < v <= 3000:
            return v / 1000
    return 0.0


# ---------------------------------------------------------------------------
# reinforcement strings
# ---------------------------------------------------------------------------

def parse_bars(params: List[Tuple[str, str]], kind: str) -> List[Dict[str, Any]]:
    """Bar notation in parameter values → bar sets the calculator understands.

    kind: "footing" | "beam" | "column" | "slab" | "wall". A footing's "10T12" is one mesh layer of
    10 bars (the calculator spaces them over the footing); "T12-200" is a mesh layer at 200.
    Beams/columns: "nTd" = n main bars, "Td-s" = links (once per distinct value)."""
    out: List[Dict[str, Any]] = []
    seen = set()
    for name, value in params:
        v = str(value or "").strip()
        if not v or v in ("-", "---", "--"):
            continue
        m = BAR_COUNT_RE.match(v)
        s = BAR_SPACING_RE.match(v)
        if m:
            mult = int(m.group(1) or 1)
            n, d = int(m.group(2)) * mult, int(m.group(3))
            if kind in ("footing", "slab"):
                out.append({"role": "mesh_count", "dia_mm": d, "count": n, "spacing_mm": 0, "layers": 1, "source": f"{name}={v}"})
            else:
                out.append({"role": "longitudinal", "dia_mm": d, "count": n, "spacing_mm": 0, "layers": 0, "source": f"{name}={v}"})
        elif s:
            d, sp = int(s.group(1)), int(s.group(2))
            if kind in ("footing", "slab", "wall"):
                out.append({"role": "mesh", "dia_mm": d, "count": 0, "spacing_mm": sp, "layers": 1, "source": f"{name}={v}"})
            elif v.upper() not in seen:  # beams/columns: a spacing is a link
                seen.add(v.upper())
                out.append({"role": "links", "dia_mm": d, "count": 0, "spacing_mm": sp, "layers": 0, "source": f"{name}={v}"})
    return out[:16]


# ---------------------------------------------------------------------------
# Revit (.rvt)
# ---------------------------------------------------------------------------

def _f(row: Dict[str, str], k: str) -> float:
    try:
        return float(row.get(k) or 0.0)
    except ValueError:
        return 0.0


def _len_param(params: Dict[str, float], names: Tuple[str, ...], lo=0.05, hi=5.0) -> float:
    """First type/instance length parameter with one of these names, in metres."""
    for n in names:
        v = params.get(n.lower())
        if isinstance(v, (int, float)) and lo <= v * FT <= hi:
            return round(v * FT, 4)
    return 0.0


def read_rvt(path: str) -> Dict[str, Any]:
    import warnings as _w

    import rvt  # Apache-2.0 reader, pip install rvt

    warnings: List[str] = []
    with _w.catch_warnings(record=True) as caught:
        _w.simplefilter("always")
        f = rvt.RevitFile(path)
        decoded = f.decoded_elements()
        rows = list(csv.DictReader(io.StringIO(f.schedule_csv(kind="elements", metric=True))))
    for c in caught:
        msg = str(c.message)
        if "saved graphics" in msg or "not measured" in msg:
            warnings.append("Model geometry comes from element bounding boxes (this Revit version's saved shapes are not read): "
                            "rectangular members are exact; an L-shaped or cut slab is over-measured.")
    meta = {}
    try:
        meta = f.metadata(redact=True) or {}
    except Exception:
        pass
    by_id = {e.get("id"): e for e in decoded if e.get("id") is not None}
    # bars modelled in the project: the reader lists them, without size or length
    rebar_objects = 0
    try:
        with _w.catch_warnings():
            _w.simplefilter("ignore")
            rebar_objects = count_rebar(f.saved_elements())
    except Exception:
        pass

    levels: Dict[str, float] = {}
    for r in rows:
        if r.get("level") and r.get("level_elevation_m"):
            levels[r["level"]] = _f(r, "level_elevation_m")

    elements = []
    for r in rows:
        try:
            rid = int(r["revit_element_id"])
        except (KeyError, ValueError):
            continue
        d = by_id.get(rid, {})
        fields = {x.get("name"): x.get("value") for x in d.get("fields", [])}
        named: List[Tuple[str, str]] = []
        nums: Dict[str, float] = {}
        mark = type_name = ""
        filt = ""
        for p in d.get("parameters", []):
            name, val = p.get("name"), p.get("value")
            pid = p.get("parameter_id")
            if pid == -1002001 and isinstance(val, str):
                type_name = type_name or val
            elif pid == -1001203 and isinstance(val, str):
                mark = mark or val
            if not name:
                continue
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                nums.setdefault(name.lower(), float(val))
            elif isinstance(val, str):
                if name in ("ECG_Type", "ECG_Filter", "Structural Material", "Material"):
                    filt += " " + val
                if re.search(r"(type|mark)$", name, re.I) and val and not mark and not name.startswith("ECG_"):
                    mark = val
                named.append((name, val))
        type_name = type_name or str(fields.get("m_type_name") or "")
        name = r.get("name") or ""
        text = " ".join([name, type_name, filt, r.get("material") or "", str(fields.get("m_family_name") or "")])
        ifc = r.get("ifc_type", "")
        w, dp, h = _f(r, "width_m"), _f(r, "depth_m"), _f(r, "height_m")
        x, y, z = _f(r, "x_m"), _f(r, "y_m"), _f(r, "z_m")
        rot = _f(r, "rotation_deg")
        el: Dict[str, Any] = {
            "id": str(rid), "ifc_type": ifc, "name": name, "type_name": type_name, "mark": mark,
            "level": r.get("level") or "", "x": x, "y": y, "z": z, "rotation_deg": rot,
            "bbox": [w, dp, h], "geometry": r.get("body_source") or "bbox",
            "exact_profile": (r.get("profile_resolved") or "").lower() == "true",
            "material": r.get("material") or "",
        }
        if ifc == "IFCFOOTING":
            plain = bool(PLAIN_RE.search(text))
            cat = "blinding" if plain else ("strip_footing" if STRIP_RE.search(text) else "raft" if RAFT_RE.search(text) else "footing")
            thk = _len_param(nums, ("thickness", "foundation thickness", "depth", "h")) or h
            el.update(category=cat, length=max(w, dp), width=min(w, dp), depth=thk, height=0.0,
                      tag=(type_name or mark).replace("PC-", "") if plain else (type_name or mark),
                      bars=[] if plain else parse_bars(named, "footing"))
        elif ifc == "IFCCOLUMN":
            b = _len_param(nums, ("b col", "b", "width", "w"))
            hh = _len_param(nums, ("h col", "h", "depth", "d"))
            sec = sorted([b or min(w, dp), hh or max(w, dp)])
            el.update(category="column", length=sec[1], width=sec[0], depth=0.0, height=h,
                      tag=mark or type_name, bars=parse_bars(named, "column"))
        elif ifc == "IFCBEAM":
            b = _len_param(nums, ("b", "width", "w", "bw"))
            hh = _len_param(nums, ("h", "t", "d", "depth", "height"))
            length = max(w, dp)
            lvl = el["level"]
            tie = bool(TIE_RE.search(text) or TIE_RE.search(mark or "") or (lvl and FOUNDATION_LEVEL_RE.search(lvl)))
            el.update(category="tie_beam" if tie else "beam", length=length, width=b or min(w, dp), depth=hh or h,
                      height=0.0, tag=mark or type_name, bars=parse_bars(named, "beam"))
        elif ifc == "IFCSLAB":
            model_thk = round(float(fields.get("m_slab_type_thickness") or 0) * FT, 4)
            name_thk = thickness_from_name(type_name, model_thk)
            # the type name wins: a generic "240 mm" floor stored with no thickness, or a "RAFT-PC-10"
            # whose stored value is the whole compound type, would otherwise read its bounding box
            thk = name_thk or model_thk or h
            if name_thk and model_thk and abs(name_thk - model_thk) > 0.02:
                warnings.append(f"Floor type {type_name}: {model_thk:.2f} m in the model, {name_thk:.2f} m in its name; the name is used.")
            if PLAIN_RE.search(text) and not re.search(r"SLAB\s*\d", type_name, re.I):
                el.update(category="blinding", length=max(w, dp), width=min(w, dp), depth=thk, height=0.0,
                          tag=type_name or "PC", area=w * dp, bars=[])
            elif RAFT_RE.search(type_name or name):
                el.update(category="raft", length=max(w, dp), width=min(w, dp), depth=thk, height=0.0,
                          tag=type_name or "RAFT", area=w * dp, bars=parse_bars(named, "footing"))
            else:
                sog = bool(SOG_RE.search(text))
                el.update(category="slab_on_grade" if sog else "slab", length=max(w, dp), width=min(w, dp),
                          depth=thk, height=0.0, tag=type_name or mark, area=w * dp, bars=parse_bars(named, "slab"))
        elif ifc == "IFCWALL":
            rc = bool(RC_WALL_RE.search(text)) and not MASONRY_RE.search(text)
            thk = min(w, dp)
            wall = "core_wall" if CORE_WALL_RE.search(text) else "wall"
            el.update(category=wall if rc else "excluded", length=max(w, dp), width=thk, depth=0.0, height=h,
                      tag=("parapet" if PARAPET_RE.search(text) else type_name or mark),
                      bars=parse_bars(named, "wall"),
                      note="" if rc else "not concrete (masonry/partition): not measured")
        elif ifc in ("IFCSTAIR", "IFCSTAIRFLIGHT", "IFCRAMP"):
            if not (w and dp):
                continue  # the stair itself: its flights and landings carry the concrete
            # a flight: its sloped run × width × (waist + half a riser). The box height is the rise,
            # not a thickness, so the box volume would count the air under the flight.
            run = max(w, dp)
            slope = math.hypot(run, h) if h and h < 6 else run
            waist = thickness_from_name(type_name) or 0.2
            depth = round(waist + 0.08, 3)
            el.update(category="stair", length=round(slope, 3), width=min(w, dp), depth=depth, height=0.0,
                      tag=type_name or "Stair flight", bars=[], volume=round(slope * min(w, dp) * depth, 3),
                      note="flight: sloped length × width × (waist + half riser), an estimate")
        else:
            continue
        elements.append(el)

    _place_floors(elements, levels)
    return {
        "format": "rvt",
        "source": {"revit_version": meta.get("revit_version") or f.version, "build": f.build,
                   "title": meta.get("title") or os.path.splitext(os.path.basename(path))[0]},
        "levels": [{"name": k, "elevation_m": v} for k, v in sorted(levels.items(), key=lambda kv: kv[1])],
        "elements": elements,
        "rebar_objects": rebar_objects,
        "warnings": warnings,
    }


def count_rebar(saved: List[Dict[str, Any]]) -> int:
    """Sets of bars among a Revit file's saved elements (bar types, shapes and settings are not bars)."""
    return sum(1 for e in saved if e.get("class_name") in ("Rebar", "RebarInSystem", "RebarContainer"))


def _place_floors(elements: List[Dict[str, Any]], levels: Dict[str, float]) -> None:
    """The floor a beam or slab serves = the level nearest its top (Revit's reference level is often
    the storey below); columns keep their base level and get the levels they pass."""
    lv = sorted(levels.items(), key=lambda kv: kv[1])
    for e in elements:
        if not lv:
            e["floor"] = e.get("level") or ""
            continue
        if e["category"] in ("beam", "slab", "slab_on_grade", "wall", "core_wall"):
            # beams and slabs: their top; walls and parapets: their base (they stand on a floor)
            top = e["z"] + (e["bbox"][2] if e["category"] == "beam" else e["depth"] if e["category"] not in ("wall", "core_wall") else 0.0)
            e["floor"] = min(lv, key=lambda kv: abs(kv[1] - top))[0]
        else:
            e["floor"] = e.get("level") or lv[0][0]


# ---------------------------------------------------------------------------
# IFC (.ifc)
# ---------------------------------------------------------------------------

IFC_CATS = {
    "IfcFooting": "footing", "IfcColumn": "column", "IfcBeam": "beam", "IfcSlab": "slab",
    "IfcWall": "wall", "IfcWallStandardCase": "wall", "IfcStair": "stair", "IfcStairFlight": "stair",
    "IfcPile": "other", "IfcMember": "beam", "IfcPlate": "slab",
}


def read_ifc(path: str) -> Dict[str, Any]:
    import ifcopenshell
    import ifcopenshell.util.element as ue

    model = ifcopenshell.open(path)
    warnings: List[str] = []
    levels: Dict[str, float] = {}
    for s in model.by_type("IfcBuildingStorey"):
        try:
            levels[s.Name or s.GlobalId] = float(s.Elevation or 0.0) * _ifc_length_unit(model)
        except Exception:
            pass
    unit = _ifc_length_unit(model)
    geom = _geom_settings()
    elements: List[Dict[str, Any]] = []
    seen = set()
    for cls, cat0 in IFC_CATS.items():
        try:
            items = model.by_type(cls)
        except Exception:
            continue
        for p in items:
            if p.id() in seen or (cls == "IfcWall" and p.is_a("IfcWallStandardCase")):
                continue
            seen.add(p.id())
            psets = {}
            try:
                psets = ue.get_psets(p)
            except Exception:
                pass
            q = _quantities(psets)
            mat = _material_name(p)
            ptype = str(getattr(p, "PredefinedType", "") or "")
            ty = ue.get_type(p)
            type_name = (getattr(ty, "Name", None) or "") if ty else ""
            text = " ".join([p.Name or "", type_name, ptype, mat, p.ObjectType or ""])
            container = ue.get_container(p)
            level = getattr(container, "Name", "") or ""
            shape = _shape_info(geom, p) if geom else None
            bx = shape["bbox"] if shape else [0.0, 0.0, 0.0]
            vol = q.get("netvolume") or q.get("grossvolume") or (shape["volume"] if shape else 0.0)
            length = q.get("length") or max(bx[0], bx[1])
            width = q.get("width") or min(bx[0], bx[1])
            depth = q.get("depth") or q.get("height") or bx[2]
            cat = cat0
            if cat0 == "footing":
                cat = "blinding" if PLAIN_RE.search(text) else ("strip_footing" if "STRIP" in ptype or STRIP_RE.search(text) else "raft" if RAFT_RE.search(text) else "footing")
            elif cat0 == "beam":
                cat = "tie_beam" if (TIE_RE.search(text) or FOUNDATION_LEVEL_RE.search(level)) else "beam"
            elif cat0 == "slab":
                cat = "slab_on_grade" if ("BASESLAB" in ptype or SOG_RE.search(text)) else "slab"
                depth = q.get("depth") or q.get("width") or bx[2]
            elif cat0 == "wall":
                concrete = bool(re.search(r"concrete|beton|\bRC\b|C\d{2}", mat + " " + text, re.I))
                rc = (concrete or RC_WALL_RE.search(text)) and not MASONRY_RE.search(mat + " " + text)
                cat = ("core_wall" if CORE_WALL_RE.search(text) else "wall") if rc else "excluded"
                width = q.get("width") or min(bx[0], bx[1])
                depth = 0.0
            named = [(k, str(v)) for ps in psets.values() for k, v in ps.items() if isinstance(v, str)]
            kind = {"footing": "footing", "slab": "slab", "slab_on_grade": "slab", "wall": "wall", "core_wall": "wall", "column": "column"}.get(cat, "beam")
            area = q.get("netarea") or q.get("grossarea") or (shape["plan_area"] if shape else 0.0)
            elements.append({
                "id": p.GlobalId, "ifc_type": p.is_a().upper(), "name": p.Name or "", "type_name": type_name,
                "mark": str(psets.get("Pset_" + cls.replace("Ifc", "") + "Common", {}).get("Reference") or type_name or ""),
                "level": level, "floor": level, "x": shape["center"][0] if shape else 0.0, "y": shape["center"][1] if shape else 0.0,
                "z": shape["zmin"] if shape else 0.0, "rotation_deg": 0.0, "bbox": bx,
                "geometry": "ifc quantities" if q.get("netvolume") or q.get("grossvolume") else ("ifc geometry" if shape else "none"),
                "exact_profile": bool(vol), "material": mat, "category": cat,
                "length": length, "width": width if cat not in ("column",) else min(bx[0], bx[1]) or width,
                "depth": depth if cat != "column" else 0.0, "height": (q.get("height") or bx[2]) if cat in ("column", "wall", "core_wall") else 0.0,
                "area": area if cat in ("slab", "slab_on_grade", "footing", "blinding", "raft") else 0.0,
                "volume": round(vol, 4) if vol else 0.0,
                "tag": type_name or (p.Name or ""), "bars": [] if cat in ("blinding", "excluded") else parse_bars(named, kind),
                "note": "" if cat != "excluded" else "not concrete (masonry/partition): not measured",
            })
            if cat == "column":
                sec = sorted([q.get("width") or min(bx[0], bx[1]), q.get("depth") or max(bx[0], bx[1])])
                elements[-1].update(width=sec[0], length=sec[1], height=q.get("length") or q.get("height") or bx[2])
    rebar = []
    for cls in ("IfcReinforcingBar", "IfcReinforcingMesh", "IfcTendon"):
        try:
            for b in model.by_type(cls):
                dia = float(getattr(b, "NominalDiameter", 0) or 0) * unit * 1000
                bl = float(getattr(b, "BarLength", 0) or 0) * unit
                if not bl and geom:
                    sh = _shape_info(geom, b)
                    bl = max(sh["bbox"]) if sh else 0.0
                if dia and bl:
                    rebar.append({"dia_mm": round(dia, 1), "length_m": round(bl, 3), "count": 1})
        except Exception:
            continue
    if not geom:
        warnings.append("IFC geometry engine not available: sizes come from the model's quantity sets only.")
    return {
        "format": "ifc",
        "source": {"schema": model.schema, "title": _project_name(model) or os.path.splitext(os.path.basename(path))[0]},
        "levels": [{"name": k, "elevation_m": v} for k, v in sorted(levels.items(), key=lambda kv: kv[1])],
        "elements": elements,
        "rebar": rebar,
        "warnings": warnings,
    }


def _ifc_length_unit(model) -> float:
    try:
        import ifcopenshell.util.unit as uu
        return float(uu.calculate_unit_scale(model))
    except Exception:
        return 1.0


def _project_name(model) -> str:
    try:
        p = model.by_type("IfcProject")[0]
        return p.LongName or p.Name or ""
    except Exception:
        return ""


def _quantities(psets: Dict[str, Dict[str, Any]]) -> Dict[str, float]:
    """Base quantities (Qto_*BaseQuantities and other quantity sets), keys lower-case without spaces."""
    out: Dict[str, float] = {}
    for name, props in psets.items():
        if not (name.startswith("Qto_") or "Quantit" in name or "BaseQuantities" in name):
            continue
        for k, v in props.items():
            if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
                out.setdefault(k.lower().replace(" ", ""), float(v))
    return out


def _material_name(p) -> str:
    try:
        import ifcopenshell.util.element as ue
        m = ue.get_material(p)
        if m is None:
            return ""
        if hasattr(m, "Name") and m.Name:
            return m.Name
        for attr in ("ForLayerSet", "MaterialLayers", "MaterialConstituents", "MaterialProfiles"):
            sub = getattr(m, attr, None)
            if sub is None:
                continue
            seq = getattr(sub, "MaterialLayers", sub) if attr == "ForLayerSet" else sub
            names = [getattr(getattr(x, "Material", None), "Name", "") for x in (seq or [])]
            if any(names):
                return " ".join(n for n in names if n)
    except Exception:
        pass
    return ""


def _geom_settings():
    try:
        import ifcopenshell.geom
        s = ifcopenshell.geom.settings()
        s.set("use-world-coords", True)
        return s
    except Exception:
        return None


def _shape_info(settings, product) -> Optional[Dict[str, Any]]:
    """Volume, bounding box (m), centre and plan area of one product's body, or None."""
    try:
        import ifcopenshell.geom
        import ifcopenshell.util.shape as us
        sh = ifcopenshell.geom.create_shape(settings, product)
        g = sh.geometry
        vs = g.verts
        xs, ys, zs = vs[0::3], vs[1::3], vs[2::3]
        if not xs:
            return None
        vol = 0.0
        try:
            vol = float(us.get_volume(g))
        except Exception:
            pass
        plan = 0.0
        try:
            plan = float(us.get_footprint_area(g))
        except Exception:
            plan = (max(xs) - min(xs)) * (max(ys) - min(ys))
        return {"volume": abs(vol), "bbox": [max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)],
                "center": [(max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2], "zmin": min(zs), "plan_area": plan}
    except Exception:
        return None


# ---------------------------------------------------------------------------
# checks shared by both formats
# ---------------------------------------------------------------------------

def check_overlaps(model: Dict[str, Any]) -> None:
    """A floor lying on top of another floor of the same level (a topping, a finish, or a duplicate)
    would count the same concrete twice: it is left out and flagged."""
    slabs = [e for e in model["elements"] if e["category"] in ("slab", "slab_on_grade")]
    for a in slabs:
        for b in slabs:
            if a is b or a.get("floor") != b.get("floor") or a["category"] == "excluded" or b["category"] == "excluded":
                continue
            # a sits on b: its bottom at b's top, its plan inside b's
            a_bottom, b_top = a["z"], b["z"] + b["depth"]
            if abs(a_bottom - b_top) <= 0.02 and _inside(a, b):
                a["note"] = f"sits on top of {b['tag'] or 'another floor'} (topping, finish or duplicate?): not measured"
                a["category"] = "excluded"
                model["warnings"].append(f"Floor {a['tag'] or a['id']} on {a.get('floor')} lies on top of {b['tag'] or b['id']}: left out (check it is not a structural slab).")


def drop_unmeasurable_floors(model: Dict[str, Any]) -> None:
    """Floors whose outline the file does not give in a readable form come out with no size: they are
    left out by name and counted in one warning, never measured as zero."""
    n: Dict[str, int] = collections.Counter()
    for e in model["elements"]:
        if e["category"] in ("slab", "slab_on_grade", "raft", "blinding") and not (e["bbox"][0] and e["bbox"][1]):
            # IFC quantity sets can give the volume (or area and depth) without a readable shape
            if (e.get("volume") or 0) > 0 or ((e.get("area") or 0) > 0 and (e.get("depth") or 0) > 0):
                continue
            e["category"] = "excluded"
            e["note"] = "outline not readable in this file: not measured"
            n[f"{e['tag'] or 'floor'} ({e.get('floor') or e.get('level')})"] += 1
    if n:
        total = sum(n.values())
        listed = ", ".join(f"{v} × {k}" for k, v in sorted(n.items(), key=lambda kv: -kv[1])[:8])
        model["warnings"].append(
            f"{total} floor(s) have no readable outline in this file and are not measured: {listed}"
            f"{'…' if len(n) > 8 else ''}. Take their concrete from the drawings, or export the model to IFC "
            "(Revit: File → Export → IFC) and upload the .ifc for exact geometry.")


def deduct_stacked_pieces(model: Dict[str, Any]) -> None:
    """Raft thickenings, pits and plain-concrete pieces are often modelled as extra floors overlapping the
    main raft (or blinding): the part of a piece that shares height with a larger piece of the same kind
    under or around it is already in that piece, so only the rest is measured."""
    for cat in ("raft", "blinding"):
        pcs = sorted([e for e in model["elements"] if e["category"] == cat and e["bbox"][0] and e["bbox"][1]],
                     key=lambda e: -(e["bbox"][0] * e["bbox"][1]))
        for i, a in enumerate(pcs):
            for b in pcs[:i]:
                share = _plan_share(a, b)
                if share < 0.8:
                    continue
                a0, a1 = a["z"], a["z"] + a["depth"]
                b0, b1 = b["z"], b["z"] + b["depth"]
                ov = max(0.0, min(a1, b1) - max(a0, b0))
                if ov <= 0.005:
                    continue
                # only the part of the plan over b shares height: an overhang keeps its full depth
                new = round(max(0.0, a["depth"] - ov * share), 3)
                a["note"] = (f"{a['depth']:.2f} m piece {share:.0%} inside {b['tag'] or cat} ({b['depth']:.2f} m): "
                             f"{ov:.2f} m shared over that part, {new:.2f} m average depth measured")
                a["depth"] = new
                break


def _inside(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    """At least 80% of a's plan lies over b's."""
    return _plan_share(a, b) >= 0.8


def _plan_share(a: Dict[str, Any], b: Dict[str, Any]) -> float:
    """Share of a's plan (bounding box) that lies over b's."""
    ax0, ax1 = a["x"] - a["bbox"][0] / 2, a["x"] + a["bbox"][0] / 2
    ay0, ay1 = a["y"] - a["bbox"][1] / 2, a["y"] + a["bbox"][1] / 2
    bx0, bx1 = b["x"] - b["bbox"][0] / 2, b["x"] + b["bbox"][0] / 2
    by0, by1 = b["y"] - b["bbox"][1] / 2, b["y"] + b["bbox"][1] / 2
    ov = max(0.0, min(ax1, bx1) - max(ax0, bx0)) * max(0.0, min(ay1, by1) - max(ay0, by0))
    area = (ax1 - ax0) * (ay1 - ay0)
    return ov / area if area > 0 else 0.0


def tie_beam_clips(model: Dict[str, Any]) -> Dict[str, Dict[str, float]]:
    """Per tie beam tag: its length, and the length outside the RC footings (inner) and outside the
    plain concrete under them (outer), measured in plan like the drawing takeoff does."""
    try:
        from shapely.geometry import LineString, box
        from shapely.ops import unary_union
    except Exception:
        return {}
    els = model["elements"]
    rc = [e for e in els if e["category"] in ("footing", "strip_footing", "raft")]
    pc = [e for e in els if e["category"] == "blinding"]
    if not rc:
        return {}

    def rect(e):
        w, d = e["bbox"][0], e["bbox"][1]
        return box(e["x"] - w / 2, e["y"] - d / 2, e["x"] + w / 2, e["y"] + d / 2)

    inner = unary_union([rect(e) for e in rc])
    outer = unary_union([rect(e) for e in rc + pc])
    out: Dict[str, Dict[str, float]] = collections.defaultdict(lambda: {"total": 0.0, "inner": 0.0, "outer": 0.0})
    for e in els:
        if e["category"] != "tie_beam":
            continue
        w, d = e["bbox"][0], e["bbox"][1]
        if w >= d:
            ln = LineString([(e["x"] - w / 2, e["y"]), (e["x"] + w / 2, e["y"])])
        else:
            ln = LineString([(e["x"], e["y"] - d / 2), (e["x"], e["y"] + d / 2)])
        k = e["tag"] or "TB"
        out[k]["total"] += ln.length
        out[k]["inner"] += ln.difference(inner).length
        out[k]["outer"] += ln.difference(outer).length
    return {k: {kk: round(vv, 3) for kk, vv in v.items()} for k, v in out.items()}


def drop_placeholder_bars(model: Dict[str, Any]) -> None:
    """Bar values copied unchanged into every type of a family (the template's defaults) say nothing
    about the members: when 3 or more types of one category with different sizes carry exactly the
    same bar values, those values are dropped and flagged, and the steel is left to the drawings."""
    by_cat: Dict[str, Dict[Tuple, set]] = collections.defaultdict(lambda: collections.defaultdict(set))
    for e in model["elements"]:
        if not e.get("bars"):
            continue
        sig = tuple(sorted(b.get("source", "") for b in e["bars"]))
        size = (round(e.get("length", 0), 2) if e["category"] in ("footing", "column") else 0, round(e.get("width", 0), 2), round(e.get("depth", 0), 2))
        by_cat[e["category"]][sig].add((e.get("type_name") or e.get("tag"), size))
    for cat, sigs in by_cat.items():
        for sig, types in sigs.items():
            names = {t[0] for t in types}
            sizes = {t[1] for t in types}
            if len(names) >= 3 and len(sizes) >= 3:
                n = 0
                for e in model["elements"]:
                    if e["category"] == cat and tuple(sorted(b.get("source", "") for b in e.get("bars", []))) == sig:
                        e["bars"] = []
                        n += 1
                model["warnings"].append(
                    f"{len(names)} {cat.replace('_', ' ')} types of different sizes carry the same bar values "
                    f"({', '.join(x.split('=')[-1] for x in sig[:4])}...): the family's defaults, not the design. "
                    f"Not used: take this steel from the drawings.")


def _ground_level(levels: List[Dict[str, Any]]) -> Optional[float]:
    """Elevation of the lowest level that is not a foundation level."""
    for lv in levels:
        if not FOUNDATION_LEVEL_RE.search(lv["name"] or ""):
            return lv["elevation_m"]
    return None


def fix_tie_beams(model: Dict[str, Any]) -> None:
    """A tie beam sits below the ground floor: a member typed as one but framing an upper floor is a beam."""
    g = _ground_level(model.get("levels", []))
    if g is None:
        return
    for e in model["elements"]:
        if e["category"] == "tie_beam" and e["z"] + (e["bbox"][2] or e["depth"]) > g + 0.5:
            e["category"] = "beam"
            lv = sorted(model["levels"], key=lambda v: v["elevation_m"])
            top = e["z"] + (e["bbox"][2] or e["depth"])
            e["floor"] = min(lv, key=lambda v: abs(v["elevation_m"] - top))["name"]


def read_model(path: str) -> Dict[str, Any]:
    ext = os.path.splitext(path)[1].lower()
    if ext == ".rvt":
        model = read_rvt(path)
    elif ext in (".ifc", ".ifczip"):
        model = read_ifc(path)
    else:
        raise ValueError(f"Not a BIM model: {os.path.basename(path)} (.rvt or .ifc)")
    model["file"] = os.path.basename(path)
    fix_tie_beams(model)
    drop_unmeasurable_floors(model)
    deduct_stacked_pieces(model)
    check_overlaps(model)
    drop_placeholder_bars(model)
    model["tie_beam_clips"] = tie_beam_clips(model)
    counts = collections.Counter(e["category"] for e in model["elements"])
    model["counts"] = dict(counts)
    model["warnings"] = list(dict.fromkeys(model["warnings"]))
    if not model["elements"]:
        model["warnings"].append("No structural elements could be read from this model.")
    return model


def main(argv: List[str]) -> int:
    if len(argv) < 2:
        print("usage: bim_reader.py <model.rvt|model.ifc>", file=sys.stderr)
        return 2
    try:
        out = read_model(argv[1])
    except Exception as exc:  # reported to the server as an error payload
        out = {"error": f"{type(exc).__name__}: {exc}"[:500]}
    print("QTO_JSON_START")
    print(json.dumps(out, default=str))
    print("QTO_JSON_END")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
