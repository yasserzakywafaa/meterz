#!/usr/bin/env python3
"""
DWG/DXF Parser for Quantity Takeoff (QTO)
Extracts geometric entities and calculates quantities for steel and concrete
Automatically converts DWG to DXF if needed
"""

import os
import ezdxf
from ezdxf import recover
import json
import sys
import subprocess
import shutil
import math
import re
from typing import Dict, List, Any, Optional

try:
    from .dwg_utils import compute_steel_mass
    from .rebar_annotations import parse_bar_spec, takeoff_from_annotations
    from .config import Config
except Exception:
    # Fallback for when run as a script without package context
    from dwg_utils import compute_steel_mass
    from rebar_annotations import parse_bar_spec, takeoff_from_annotations
    from config import Config
from pathlib import Path

# Local dev only: add conda env to PATH for dwg2dxf (e.g. brew install libredwg on macOS).
# In Docker/Railway, dwg2dxf is installed in the image via the Dockerfile (LibreDWG built from source).
CONDA_BIN = os.path.expanduser("~/miniconda3/envs/dwg_env/bin")
if os.path.exists(CONDA_BIN):
    os.environ["PATH"] = f"{CONDA_BIN}:{os.environ.get('PATH', '')}"


class DWGQuantityExtractor:
    """Extract quantities from DWG/DXF files for QTO"""

    # Layer naming conventions for automatic material detection
    CONCRETE_KEYWORDS = [
        "conc",
        "concrete",
        "slab",
        "wall",
        "foundation",
        "footing",
        "beam",
        "column",
        "col",
        "struc",
    ]
    STEEL_KEYWORDS = ["steel", "rebar", "reinf", "stl", "bar", "stirrup", "tie"]

    def __init__(
        self,
        file_path: str,
        config: "Config" = None,
        layer_material_override: dict = None,
        thickness_overrides: dict = None,
        diameter_overrides: dict = None,
        uplift_overrides: dict = None,
        enable_text_mining: bool = False,
    ):
        self.file_path = file_path
        self.original_file_path = file_path
        self.doc = None
        self.is_converted = False
        self.unit_scale = 1.0  # Will be set after unit detection
        self.unit_confidence = "high"  # Will be set to "medium" or "low" if guessed

        # User-provided override maps (populated from --layer-map / --thickness-map etc.)
        self.layer_material_override: dict = layer_material_override or {}
        self.thickness_overrides: dict = thickness_overrides or {}   # {layer_name: mm}
        self.diameter_overrides: dict = diameter_overrides or {}     # {layer_name: mm}
        self.uplift_overrides: dict = uplift_overrides or {}         # {element_type: factor}
        self._enable_text_mining: bool = enable_text_mining
        self._annotation_takeoff = None  # rebar_annotations.AnnotationTakeoff when text mining ran

        # Load configuration
        self.config = config if config is not None else Config()

        # Default steel density (kg/m^3) for mass calculations
        self.steel_density_kg_per_m3 = self.config.steel_density

        # Cache for block analysis
        self.block_analysis = {} # {block_name: {steel_len: float, layer0_len: float, ...}}

        self.quantities = {
            "concrete": {"volume_m3": 0, "area_m2": 0, "elements": []},
            "steel": {
                "length_m": 0,
                "weight_kg": 0,
                "geometry_weight_kg": 0,  # From LINE, ARC, POLYLINE geometry
                "text_weight_kg": 0,       # From TEXT/MTEXT pattern mining
                "elements": []
            },
            "metadata": {
                "layers": [],
                "blocks": [],
                "total_entities": 0,
                "unit_scale": 1.0,
                "unit_name": "Unknown",
                "unit_confidence": "high",  # high, medium, or low
                "all_layers": [],
                # Transparency / confidence tracking
                "thickness_from_layer_name": 0,
                "thickness_from_user_override": 0,
                "thickness_from_default": 0,
                "diameter_from_layer_name": 0,
                "diameter_from_user_override": 0,
                "diameter_from_default_16mm": 0,
                "reclassified_count": 0,
                "reclassified_elements": [],
                "deductions_applied": 0,
                "overlap_warnings": [],
                "text_annotations_found": [],
                "text_steel_pending_review": None,
                "user_mapped_layers": 0,
                "auto_detected_layers": 0,
            },
        }
        # Debug flag to optionally print per-element breakdowns to stdout
        self.debug_qto = os.environ.get("METERZ_QTO_DEBUG", "") != ""
        # Lightweight file-based logs for external observation when run via the web pipeline
        self._log_path = None
        try:
            import os as _os

            log_dir = "/tmp/meterz_qto_logs"
            os.makedirs(log_dir, exist_ok=True)
            self._log_path = (
                f"{log_dir}/qto_{_os.getpid()}_{Path(self.file_path).stem}.log"
            )
            # initialize log file
            with open(self._log_path, "a") as _f:
                _f.write(f"QTO_LOG_START pid={_os.getpid()} file={self.file_path}\n")
        except Exception:
            self._log_path = None

    def _log(self, msg: str) -> None:
        # write to console (for local runs) and to log file if available
        try:
            print(msg, flush=True)
        except Exception:
            pass
        if self._log_path:
            try:
                with open(self._log_path, "a") as f:
                    f.write(msg + "\n")
            except Exception:
                pass

    def check_dwg2dxf_available(self) -> bool:
        """Check if dwg2dxf conversion tool is available"""
        return shutil.which("dwg2dxf") is not None

    def convert_dwg_to_dxf(self, dwg_path: str) -> str:
        """
        Automatically convert DWG to DXF using dwg2dxf
        Returns path to DXF file
        """
        dwg_path = Path(dwg_path)
        dxf_path = dwg_path.with_suffix(".dxf")

        print(f"🔄 Converting DWG to DXF format...", flush=True)

        try:
            result = subprocess.run(
                ["dwg2dxf", "-y", "-o", str(dxf_path), str(dwg_path)],
                capture_output=True,
                text=True,
                timeout=60,
            )

            if result.returncode == 0 and dxf_path.exists():
                print(f"✓ Conversion successful", flush=True)
                self.is_converted = True
                return str(dxf_path)
            else:
                raise Exception(f"Conversion failed: {result.stderr}")

        except subprocess.TimeoutExpired:
            raise Exception("Conversion timed out (file too large)")
        except FileNotFoundError:
            raise Exception("dwg2dxf tool not found - install LibreDWG")
        except Exception as e:
            raise Exception(f"Conversion error: {e}")

    def load_file(self) -> bool:
        """Load DWG or DXF file, converting DWG to DXF automatically if needed"""
        try:
            # Try normal loading first
            try:
                self.doc = ezdxf.readfile(self.file_path)
                print(f"✓ Successfully loaded: {self.file_path}", flush=True)
            except Exception as load_error:
                error_msg = str(load_error)

                # Check if it's a DWG file that likely needs conversion
                if self.file_path.lower().endswith(".dwg"):
                    print(f"! Binary DWG format detected", flush=True)

                    # Check if conversion tool is available
                    if not self.check_dwg2dxf_available():
                        print(f"\n{'=' * 60}", flush=True)
                        print("ERROR: dwg2dxf converter not found!", flush=True)
                        print("REQUIRED_TOOL_MISSING: libredwg", flush=True)
                        print("=" * 60, flush=True)
                        print("\nAutomatic DWG conversion requires LibreDWG.", flush=True)
                        print("\nInstall instructions:", flush=True)
                        print("\nmacOS:", flush=True)
                        print("  brew install libredwg", flush=True)
                        print("\nUbuntu/Debian:", flush=True)
                        print("  sudo apt-get install libredwg-dev", flush=True)
                        print("\nFedora/RHEL:", flush=True)
                        print("  sudo dnf install libredwg", flush=True)
                        print("\nWindows:", flush=True)
                        print("  Use WSL or download from:", flush=True)
                        print("  https://github.com/LibreDWG/libredwg/releases", flush=True)
                        print(f"\n{'=' * 60}\n", flush=True)
                        return False

                    # Try to convert DWG to DXF
                    try:
                        dxf_path = self.convert_dwg_to_dxf(self.file_path)
                        self.file_path = dxf_path

                        # Try loading the converted DXF
                        self.doc = ezdxf.readfile(self.file_path)
                        print(f"✓ Successfully loaded converted file", flush=True)
                    except Exception as convert_error:
                        print(f"✗ Conversion failed: {convert_error}", flush=True)
                        return False
                else:
                    # If it's not a DWG conversion issue, try recovery mode
                    print(f"! Attempting recovery mode for: {self.file_path}", flush=True)
                    try:
                        self.doc, auditor = recover.readfile(self.file_path)
                        if auditor.has_errors:
                            print(f"⚠ File has errors but recovered", flush=True)
                    except Exception as recover_error:
                        print(f"✗ Recovery mode failed: {recover_error}", flush=True)
                        raise load_error

            # Detect units after successful load
            self._detect_and_set_units()
            return True

        except Exception as e:
            error_msg = str(e)
            print(f"\n✗ Error loading file: {error_msg}", flush=True)
            print(f"\n{'=' * 60}", flush=True)
            print("TROUBLESHOOTING:", flush=True)
            print("=" * 60, flush=True)
            print("\nThe file could not be loaded. Possible reasons:", flush=True)
            print("1. File is corrupted", flush=True)
            print("2. Unsupported DWG version", flush=True)
            print("3. File contains custom objects/proxies", flush=True)
            print("\nFor best results, try:", flush=True)
            print("- Ensure LibreDWG is installed for automatic DWG conversion", flush=True)
            print("- Use DXF format instead of DWG", flush=True)
            print("- Export from AutoCAD as 'AutoCAD 2013 DXF'", flush=True)
            print(f"{'=' * 60}\n", flush=True)
            return False

    def _detect_and_set_units(self):
        """Detect drawing units and set scale factor with confidence scoring.

        Uses multiple heuristics when $INSUNITS is not set:
        1. Coordinate extents analysis
        2. Typical entity lengths (architectural dimensions)
        3. Text content hints

        Sets confidence level: "high" (from header), "medium" (strong heuristic), "low" (weak heuristic)
        """
        if self.doc:
            try:
                # Try to get units from header - HIGH CONFIDENCE
                if self.doc.header:
                    insunits = self.doc.header.get("$INSUNITS", 0)
                    # Unit scales relative to meters
                    unit_scales = {
                        0: 1.0,  # Unitless - will fallback to heuristic
                        1: 0.0254,  # Inches
                        2: 0.3048,  # Feet
                        4: 0.001,  # Millimeters
                        5: 0.01,  # Centimeters
                        6: 1.0,  # Meters
                    }
                    if insunits in unit_scales and insunits != 0:
                        self.unit_scale = unit_scales[insunits]
                        self.unit_confidence = "high"
                        unit_names = {
                            1: "Inches",
                            2: "Feet",
                            4: "Millimeters",
                            5: "Centimeters",
                            6: "Meters",
                        }
                        unit_name = unit_names.get(insunits, "Unknown")
                        print(
                            f"📐 Detected units: {unit_name} (scale: {self.unit_scale}) [confidence: high]", flush=True
                        )
                        self.quantities["metadata"]["unit_scale"] = self.unit_scale
                        self.quantities["metadata"]["unit_name"] = unit_name
                        self.quantities["metadata"]["unit_confidence"] = "high"
                        return
            except:
                pass

            # Heuristic analysis - check multiple indicators
            print("⚠ No explicit units found. Analyzing drawing characteristics...", flush=True)
            try:
                msp = self.doc.modelspace()

                # Collect multiple data points for analysis
                max_coord = 0
                entity_lengths = []
                text_hints_mm = 0
                text_hints_m = 0
                count = 0

                for entity in msp:
                    if count > 100:
                        break  # Check first 100 entities
                    try:
                        etype = entity.dxftype()

                        # 1. Coordinate extents
                        if hasattr(entity.dxf, 'start'):
                            max_coord = max(max_coord, abs(entity.dxf.start[0]), abs(entity.dxf.start[1]))
                        elif hasattr(entity.dxf, 'center'):
                            max_coord = max(max_coord, abs(entity.dxf.center[0]), abs(entity.dxf.center[1]))
                        elif hasattr(entity, 'vertices'):
                            for v in list(entity.vertices())[:5]:
                                max_coord = max(max_coord, abs(v[0]), abs(v[1]))

                        # 2. Entity lengths (for LINE entities)
                        if etype == "LINE":
                            s, e = entity.dxf.start, entity.dxf.end
                            length = ((e[0]-s[0])**2 + (e[1]-s[1])**2) ** 0.5
                            if length > 0:
                                entity_lengths.append(length)

                        # 3. Text content hints
                        if etype in ["TEXT", "MTEXT"]:
                            text = entity.dxf.text if etype == "TEXT" else getattr(entity, 'text', '')
                            if text:
                                text_lower = text.lower()
                                if 'mm' in text_lower or 'millim' in text_lower:
                                    text_hints_mm += 1
                                elif ' m ' in text_lower or 'meter' in text_lower:
                                    text_hints_m += 1
                    except:
                        pass
                    count += 1

                # Analyze collected data
                mm_votes = 0
                m_votes = 0
                confidence_factors = []

                # Factor 1: Coordinate extents
                if max_coord > 10000:  # Very large -> definitely mm
                    mm_votes += 3
                    confidence_factors.append(f"max_coord={max_coord:.0f} (very large)")
                elif max_coord > 1000:  # Large -> likely mm
                    mm_votes += 2
                    confidence_factors.append(f"max_coord={max_coord:.0f} (large)")
                elif max_coord > 100:  # Medium -> could be either, slight mm bias
                    mm_votes += 1
                    confidence_factors.append(f"max_coord={max_coord:.0f} (medium)")
                elif max_coord < 50:  # Small -> likely meters
                    m_votes += 2
                    confidence_factors.append(f"max_coord={max_coord:.0f} (small)")

                # Factor 2: Entity lengths (typical architectural dimensions)
                # In mm: doors ~900, rooms ~3000-6000, walls ~200-400
                # In m: doors ~0.9, rooms ~3-6, walls ~0.2-0.4
                if entity_lengths:
                    avg_length = sum(entity_lengths) / len(entity_lengths)
                    # Check for typical mm ranges
                    lengths_in_mm_range = sum(1 for l in entity_lengths if 100 < l < 10000)
                    lengths_in_m_range = sum(1 for l in entity_lengths if 0.1 < l < 20)

                    if avg_length > 500:
                        mm_votes += 2
                        confidence_factors.append(f"avg_length={avg_length:.0f} (mm range)")
                    elif avg_length < 20:
                        m_votes += 2
                        confidence_factors.append(f"avg_length={avg_length:.1f} (m range)")

                # Factor 3: Text hints
                if text_hints_mm > text_hints_m:
                    mm_votes += 1
                    confidence_factors.append(f"text hints mm={text_hints_mm}")
                elif text_hints_m > text_hints_mm:
                    m_votes += 1
                    confidence_factors.append(f"text hints m={text_hints_m}")

                # Determine result based on votes
                print(f"   Analysis: mm_votes={mm_votes}, m_votes={m_votes}", flush=True)
                for factor in confidence_factors:
                    print(f"   - {factor}", flush=True)

                if mm_votes > m_votes:
                    self.unit_scale = 0.001
                    self.unit_confidence = "medium" if mm_votes >= 3 else "low"
                    unit_name = f"Millimeters (inferred, confidence: {self.unit_confidence})"
                    print(f"   Max coordinate: {max_coord:.1f} -> Assuming Millimeters", flush=True)
                else:
                    self.unit_scale = 1.0
                    self.unit_confidence = "medium" if m_votes >= 3 else "low"
                    unit_name = f"Meters (inferred, confidence: {self.unit_confidence})"
                    print(f"   Max coordinate: {max_coord:.1f} -> Assuming Meters", flush=True)

                self.quantities["metadata"]["unit_scale"] = self.unit_scale
                self.quantities["metadata"]["unit_name"] = unit_name
                self.quantities["metadata"]["unit_confidence"] = self.unit_confidence
                print(
                    f"📐 Using inferred units: {unit_name} (scale: {self.unit_scale})", flush=True
                )

                if self.unit_confidence == "low":
                    print("⚠️  WARNING: Unit detection confidence is LOW. Verify results manually.", flush=True)

                return

            except Exception as e:
                print(f"   Error analyzing extents: {e}", flush=True)

            # Fallback to millimeters (most common in architectural drawings)
            self.unit_scale = 0.001
            self.quantities["metadata"]["unit_scale"] = 0.001
            self.quantities["metadata"]["unit_name"] = (
                "Millimeters (default assumption)"
            )
            print(
                f"📐 Using default units: Millimeters (scale: 0.001) - coordinates will be converted to meters", flush=True
            )

    def _convert_length(self, length: float) -> float:
        """Convert length from drawing units to meters"""
        return length * self.unit_scale

    def _extract_diameter_from_layer(self, layer_name: str, track: bool = False) -> Optional[float]:
        """Extract diameter (mm) from layer name using robust heuristics.

        Checks user override first, then layer name patterns.
        Supports both metric (T16, D12, Ø12, 12mm) and imperial (#4, #8) rebar sizes.
        Imperial sizes are converted to metric using ASTM A615 standard.

        If track=True, updates metadata counters for confidence reporting.
        """
        if not layer_name:
            return None

        # 0. User override takes absolute priority
        if layer_name in self.diameter_overrides:
            if track:
                self.quantities["metadata"]["diameter_from_user_override"] += 1
            return float(self.diameter_overrides[layer_name])

        s = layer_name

        # Pattern 1: Imperial rebar sizes (#3, #4, #8, etc.)
        # Must check this FIRST because # followed by number could be imperial
        imperial_pattern = r"#\s*(\d{1,2})\b"
        imperial_match = re.search(imperial_pattern, s, re.IGNORECASE)
        if imperial_match:
            try:
                bar_number = int(imperial_match.group(1))
                # Convert imperial bar number to metric diameter
                if bar_number in self.config.IMPERIAL_REBAR_MM:
                    return self.config.IMPERIAL_REBAR_MM[bar_number]
            except:
                pass

        # Pattern 2: Metric patterns - D12, T16, Ø12, Y16, H20 etc.
        metric_patterns = [
            r"[dTøØyYhH]\s*(\d{1,2})\b",
            r"diameter\s*(\d{1,2})\b",
            r"\bdia\w*\s*(\d{1,2})\b",
            r"(\d{1,2})\s*mm\b",
            r"(\d{1,2})\s*[øØ]\b",
            r"\bR\s*(\d{1,2})\b",  # R8, R10 for mild steel bars
        ]
        for pat in metric_patterns:
            m = re.search(pat, s, re.IGNORECASE)
            if m:
                try:
                    val = float(m.group(1))
                    # Sanity check for rebar diameter (usually 5mm to 60mm)
                    if 5 <= val <= 60:
                        if track:
                            self.quantities["metadata"]["diameter_from_layer_name"] += 1
                        return val
                except:
                    continue
        return None

    def _compute_steel_mass(
        self, length_m: float, diameter_mm: Optional[float] = None
    ) -> float:
        """Internal helper for consistent mass calculation"""
        return compute_steel_mass(length_m, diameter_mm, self.steel_density_kg_per_m3)

    def _get_concrete_thickness(self, layer_name: str, track: bool = False) -> float:
        """Get concrete thickness in meters based on layer name.

        Priority order:
        1. User override from --thickness-map (highest priority)
        2. Explicit thickness in layer name (e.g., 'SLAB-150', 'WALL_200')
        3. Element-type defaults based on keywords
        4. Global default (lowest priority)

        If track=True, updates metadata counters for confidence reporting.
        """
        if not layer_name:
            if track:
                self.quantities["metadata"]["thickness_from_default"] += 1
            return self.config.CONCRETE_THICKNESS_BY_TYPE.get('default', 0.20)

        # 0. User override takes absolute priority
        if layer_name in self.thickness_overrides:
            if track:
                self.quantities["metadata"]["thickness_from_user_override"] += 1
            return float(self.thickness_overrides[layer_name]) / 1000.0

        layer_lower = layer_name.lower()

        # Try to extract explicit thickness from layer name
        # Patterns: "SLAB-150", "WALL_200", "FDN-450", "CONC_300"
        thickness_patterns = [
            r"[-_](\d{2,4})(?:mm)?$",        # Suffix: SLAB-150, WALL_200
            r"[-_](\d{2,4})(?:mm)?[-_]",     # Middle: SLAB-150-A
            r"(\d{3})(?:mm)?(?:thk|thick)",  # Explicit: 200thk, 150thick
        ]
        for pat in thickness_patterns:
            m = re.search(pat, layer_name, re.IGNORECASE)
            if m:
                try:
                    thickness_mm = float(m.group(1))
                    # Sanity check: typical concrete thickness 50-2000mm
                    if 50 <= thickness_mm <= 2000:
                        if track:
                            self.quantities["metadata"]["thickness_from_layer_name"] += 1
                        return thickness_mm / 1000.0  # Convert to meters
                except:
                    pass

        # Fall back to element-type defaults based on keywords
        for element_type, thickness in self.config.CONCRETE_THICKNESS_BY_TYPE.items():
            if element_type != 'default' and element_type in layer_lower:
                if track:
                    self.quantities["metadata"]["thickness_from_default"] += 1
                return thickness

        # Global fallback
        if track:
            self.quantities["metadata"]["thickness_from_default"] += 1
        return self.config.CONCRETE_THICKNESS_BY_TYPE.get('default', 0.20)

    def _get_column_height(self, layer_name: str) -> float:
        """Get column height in meters based on layer name floor indicators.

        Checks for floor indicators like GF, 1F, BASEMENT, etc.
        """
        if not layer_name:
            return self.config.STOREY_HEIGHTS.get('default', 3.2)

        layer_lower = layer_name.lower()

        # Check for floor indicators in layer name
        for floor_key, height in self.config.STOREY_HEIGHTS.items():
            if floor_key != 'default' and floor_key in layer_lower:
                return height

        # Default column height
        return self.config.STOREY_HEIGHTS.get('default', 3.2)

    def detect_material_from_layer(self, layer_name: str) -> str:
        """Detect material type from layer name.

        Priority-based detection:
        0. User override from --layer-map (highest priority)
        1. Exclusions (annotations, formwork, etc.)
        2. Steel keywords (most specific)
        3. Rebar diameter patterns
        4. Concrete keywords
        5. Detail layers heuristic
        6. Unknown fallback

        Note: "S-" prefix is NOT assumed to be steel - it typically means "Structural"
        which includes concrete elements.
        """
        layer_lower = layer_name.lower()

        # 0. User layer override takes absolute priority
        if layer_name in self.layer_material_override:
            override = self.layer_material_override[layer_name]
            mat = override.get("material", "unknown") if isinstance(override, dict) else str(override)
            # Normalise aliases
            if mat in ("ignore", "annotation"):
                return "annotation"
            if mat == "deduction":
                return "deduction"
            if mat in ("concrete", "steel", "unknown"):
                return mat
            return "unknown"

        # 0b. Check for explicit exclusions (annotations, formwork, non-material layers)
        exclusion_keywords = [
            "dim", "text", "annot", "title", "border", "hatch", "patt", "leg",
            "formwork", "shutter", "fwk", "shuttering",  # Formwork layers
            "grid", "axis", "centerline", "centre",       # Reference layers
            "viewport", "xref", "defpoints"               # System layers
        ]
        if any(x in layer_lower for x in exclusion_keywords):
            return "annotation"

        # 0c. US National CAD Standard names: "<discipline>-<major>[-<minor>]". Only S (structural)
        # and C (civil) carry concrete/rebar. A-DETL is an architectural detail, A-WALL a block wall,
        # A-FLOR a floor outline, G-ANNO a general note: none of them are measured as material.
        # Annotation minor groups (-ANNO, -IDEN, -NOTE, -SYMB, ...) are never material either.
        if self._is_ncs_non_material(layer_name):
            return "annotation"

        # 0d. NCS structural major groups whose abbreviations no keyword below matches
        # (S-FNDN is a foundation, S-STIR a stirrup, S-STRS a stair).
        ncs = self._ncs_structural_material(layer_name)
        if ncs:
            return ncs

        # 1. Check Steel Keywords FIRST (most specific indicators)
        for keyword in self.STEEL_KEYWORDS:
            if keyword in layer_lower:
                return "steel"

        # 2. Check for Rebar Diameter patterns in layer name (e.g. "T16", "D12", "#4")
        # If it looks like a rebar diameter, it's likely steel
        try:
            dia = self._extract_diameter_from_layer(layer_name)
            if dia and 5 <= dia <= 60:
                return "steel"
        except:
            pass

        # 3. Check Concrete Keywords
        # Extended list for better coverage
        concrete_keywords = self.CONCRETE_KEYWORDS + ["pile", "raft", "retaining", "shear"]
        for keyword in concrete_keywords:
            if keyword in layer_lower:
                return "concrete"

        # 4. Detail Layers (High probability of containing rebar lines)
        # But exclude detail layers that contain concrete or boundary keywords
        if "detl" in layer_lower:
            if not any(x in layer_lower for x in ["mbnd", "conc", "boundary", "outline"]):
                return "steel"

        # 5. Removed: "S-" prefix assumption
        # "S-" typically means "Structural" which includes BOTH concrete and steel elements
        # This was causing concrete elements on S-BEAM, S-COLS layers to be misclassified

        # 6. Fallback for generic layers
        # Return "unknown" - calling code can choose to be aggressive based on entity type
        return "unknown"

    NCS_NON_MATERIAL_DISCIPLINES = set("AGEMPFILQTXZ")
    NCS_ANNOTATION_GROUPS = {"ANNO", "IDEN", "NOTE", "SYMB", "TTLB", "SCHD", "NPLT", "DIMS", "TEXT", "PATT", "LEVL", "HRAL", "GRID"}

    NCS_STRUCTURAL_MAJORS = {
        "FNDN": "concrete", "FTNG": "concrete", "PILE": "concrete", "STRS": "concrete",
        "STIR": "steel", "REIN": "steel", "RBAR": "steel", "REBR": "steel",
    }

    @classmethod
    def _ncs_structural_material(cls, layer_name: str) -> Optional[str]:
        """Material for S-<major> NCS codes in NCS_STRUCTURAL_MAJORS (outline/boundary minors excluded)."""
        m = re.match(r"^[Ss]-([A-Za-z]{4})(?:-([A-Za-z0-9]{2,6}))?(?:-|$)", layer_name or "")
        if not m:
            return None
        minor = (m.group(2) or "").upper()
        if minor in {"MBND", "OTLN", "HIDD"}:
            return None
        return cls.NCS_STRUCTURAL_MAJORS.get(m.group(1).upper())

    @classmethod
    def _is_ncs_non_material(cls, layer_name: str) -> bool:
        m = re.match(r"^([A-Za-z])-([A-Za-z0-9]{2,4})(?:-([A-Za-z0-9]{2,6}))?(?:-|$)", layer_name or "")
        if not m:
            return False
        disc, major, minor = m.group(1).upper(), m.group(2).upper(), (m.group(3) or "").upper()
        if disc in cls.NCS_NON_MATERIAL_DISCIPLINES:
            return True
        return disc == "S" and (minor in cls.NCS_ANNOTATION_GROUPS or major in {"ANNO", "GRID"})

    def calculate_polyline_area(self, polyline) -> float:
        """Calculate area of a closed polyline or HATCH in square meters.

        For HATCH entities, properly handles holes by using signed area from
        the shoelace formula:
        - Counter-clockwise (CCW) paths = positive area (outer boundary)
        - Clockwise (CW) paths = negative area (holes)
        """
        try:
            if polyline.dxftype() == "HATCH":
                # HATCH area calculation
                # 1. Try explicit area property (if available in newer ezdxf versions/objects)
                if hasattr(polyline, "area"):
                    return abs(polyline.area) * (self.unit_scale**2)

                # 2. Calculate from boundary paths with proper hole handling
                total_area = 0.0
                path_areas = []  # Store individual path areas for analysis
                try:
                    for path in polyline.paths:
                        # Extract vertices from the path
                        vertices = []
                        if hasattr(path, "vertices"):
                            # PolylinePath
                            vertices = [(v[0], v[1]) for v in path.vertices]
                        elif hasattr(path, "edges"):
                            # EdgePath (complex, composed of lines/arcs)
                            # Approximate by taking start/end points of edges
                            for edge in path.edges:
                                if hasattr(edge, "start"):
                                    vertices.append((edge.start[0], edge.start[1]))
                                elif hasattr(edge, "center"):  # Arc/Ellipse
                                    # For arcs, sample multiple points for better approximation
                                    vertices.append((edge.center[0], edge.center[1]))

                        if len(vertices) < 3:
                            continue

                        # Shoelace formula - KEEP SIGNED AREA to detect winding direction
                        signed_area = 0.0
                        for i in range(len(vertices)):
                            j = (i + 1) % len(vertices)
                            signed_area += vertices[i][0] * vertices[j][1]
                            signed_area -= vertices[j][0] * vertices[i][1]
                        signed_area = signed_area / 2.0

                        path_areas.append(signed_area)

                    # Determine outer boundary vs holes:
                    # - The largest absolute area is typically the outer boundary
                    # - Smaller areas with opposite sign are holes
                    if path_areas:
                        # Find the largest area (likely outer boundary)
                        abs_areas = [abs(a) for a in path_areas]
                        max_idx = abs_areas.index(max(abs_areas))
                        outer_sign = 1 if path_areas[max_idx] > 0 else -1

                        # Sum areas: same sign as outer = add, opposite sign = subtract
                        for i, area in enumerate(path_areas):
                            if i == max_idx:
                                # Outer boundary - always add
                                total_area += abs(area)
                            else:
                                # Check if this is a hole (opposite winding)
                                area_sign = 1 if area > 0 else -1
                                if area_sign != outer_sign:
                                    # Hole - subtract
                                    total_area -= abs(area)
                                else:
                                    # Same winding as outer - could be island, add
                                    total_area += abs(area)
                        
                    return total_area * (self.unit_scale**2)
                except Exception as e:
                    print(f"DEBUG: Hatch path area calc failed: {e}", flush=True)
                    return 0

            if hasattr(polyline, "area"):
                return abs(polyline.area()) * (self.unit_scale**2)
            vertices = list(polyline.vertices())
            if len(vertices) < 3:
                return 0
            area = 0
            for i in range(len(vertices)):
                j = (i + 1) % len(vertices)
                area += vertices[i][0] * vertices[j][1]
                area -= vertices[j][0] * vertices[i][1]
            return (abs(area) / 2.0) * (self.unit_scale**2)
        except:
            return 0

    def calculate_entity_length(self, entity) -> float:
        """Calculate length of various entity types in meters"""
        try:
            length = 0
            etype = entity.dxftype()
            if etype == "LINE":
                s, e = entity.dxf.start, entity.dxf.end
                length = (
                    (e[0] - s[0]) ** 2
                    + (e[1] - s[1]) ** 2
                    + (e[2] - s[2] if len(e) > 2 else 0) ** 2
                ) ** 0.5
            elif etype in ["LWPOLYLINE", "POLYLINE"]:
                # Use virtual entities to handle arcs within polylines
                try:
                    for e in entity.virtual_entities():
                        if e.dxftype() == "LINE":
                            s, pt = e.dxf.start, e.dxf.end
                            length += ((pt[0] - s[0]) ** 2 + (pt[1] - s[1]) ** 2) ** 0.5
                        elif e.dxftype() == "ARC":
                            r = e.dxf.radius
                            sa, ea = math.radians(e.dxf.start_angle), math.radians(
                                e.dxf.end_angle
                            )
                            if ea < sa:
                                ea += 2 * math.pi
                            length += r * (ea - sa)
                except Exception as ve_err:
                    # Fallback for simple polyline length if virtual_entities fails
                    # Log internal error for debugging if needed
                    # print(f"DEBUG: virtual_entities failed: {ve_err}", flush=True)
                    vertices = list(entity.vertices())
                    for i in range(len(vertices) - 1):
                        p1, p2 = vertices[i], vertices[i+1]
                        # Handle both 2D and 3D points
                        d2 = (p2[0]-p1[0])**2 + (p2[1]-p1[1])**2
                        length += math.sqrt(d2)

            elif etype == "ARC":
                r = entity.dxf.radius
                sa, ea = math.radians(entity.dxf.start_angle), math.radians(
                    entity.dxf.end_angle
                )
                if ea < sa:
                    ea += 2 * math.pi
                length += r * (ea - sa)
            elif etype == "CIRCLE":
                length = 2 * math.pi * entity.dxf.radius
            return length * self.unit_scale
        except Exception as e:
            # Print error to stdout to debug why it returns 0
            print(f"Error calculating length for entity {entity.dxftype()}: {e}", flush=True)
            return 0

    def calculate_line_length(self, line) -> float:
        """Legacy helper for backward compatibility"""
        return self.calculate_entity_length(line)

    def calculate_circle_area(self, circle) -> float:
        """Calculate area of a circle in square meters"""
        try:
            radius = circle.dxf.radius * self.unit_scale
            return math.pi * radius * radius
        except:
            return 0

    def _calculate_spline_length(self, spline) -> float:
        """Calculate spline length with improved accuracy.

        Uses multiple fallback methods:
        1. ezdxf construction_tool with approximate_length (best)
        2. Spline flattening to polyline (good approximation)
        3. Control point distance sum (crude fallback)
        """
        try:
            # Method 1: Try ezdxf's construction tool (best accuracy)
            try:
                bspline = spline.construction_tool()
                if hasattr(bspline, 'approximate_length'):
                    length = bspline.approximate_length(segments=50)
                    return length * self.unit_scale
            except:
                pass

            # Method 2: Flatten spline to polyline and sum segments
            try:
                # flattening() returns a sequence of points
                points = list(spline.flattening(distance=0.01))  # 0.01 tolerance
                if len(points) >= 2:
                    length = 0
                    for i in range(len(points) - 1):
                        p1, p2 = points[i], points[i + 1]
                        # Handle both 2D and 3D points
                        if len(p1) >= 3 and len(p2) >= 3:
                            length += math.sqrt(
                                (p2[0] - p1[0])**2 +
                                (p2[1] - p1[1])**2 +
                                (p2[2] - p1[2])**2
                            )
                        else:
                            length += math.sqrt(
                                (p2[0] - p1[0])**2 +
                                (p2[1] - p1[1])**2
                            )
                    return length * self.unit_scale
            except:
                pass

            # Method 3: Control points fallback (crude approximation)
            try:
                pts = list(spline.control_points)
                if len(pts) >= 2:
                    length = 0
                    for i in range(len(pts) - 1):
                        length += math.dist(pts[i], pts[i + 1])
                    # Apply correction factor (splines are typically ~1.2x control polygon)
                    return length * 1.15 * self.unit_scale
            except:
                pass

            return 0

        except Exception:
            return 0

    def _analyze_blocks(self):
        """Pre-analyze all blocks to calculate contained quantities (supports nesting)"""
        if not self.doc:
            return

        print("📦 Analyzing block definitions...", flush=True)
        
        self.block_analysis = {}
        self._analyzing_blocks = set()
        
        # System blocks usually start with *Model_Space or *Paper_Space
        # Anonymous blocks start with *U, *D, *A etc. - we MUST process these!
        skipped_blocks = 0
        
        for block in self.doc.blocks:
            # Skip only layout blocks
            if block.name.lower().startswith(('*model_space', '*paper_space')):
                continue
                
            self._get_or_analyze_block(block.name)
        
        # Clear transient state
        self._analyzing_blocks = set()
        
        print(f"   Analyzed {len(self.block_analysis)} blocks with geometry", flush=True)

    def _get_or_analyze_block(self, block_name: str) -> Optional[Dict]:
        """Recursive helper to analyze a block, handling nesting"""
        if block_name in self.block_analysis:
            return self.block_analysis[block_name]
        
        if block_name in self._analyzing_blocks:
            return None # Cycle detected
            
        if block_name not in self.doc.blocks:
            return None

        self._analyzing_blocks.add(block_name)
        block = self.doc.blocks.get(block_name)
        
        analysis = {
            'static_steel_len': 0.0,
            'static_steel_weight': 0.0,
            'layer0_len': 0.0,
            'static_conc_area': 0.0,
            'layer0_area': 0.0,
            'has_geometry': False
        }

        for entity in block:
            try:
                etype = entity.dxftype()
                layer_name = entity.dxf.layer
                material = self.detect_material_from_layer(layer_name)
                
                # Handle Nested Blocks
                if etype == "INSERT":
                    nested_name = entity.dxf.name
                    nested = self._get_or_analyze_block(nested_name)
                    if nested and nested['has_geometry']:
                        analysis['has_geometry'] = True
                        scale = abs(entity.dxf.xscale) if hasattr(entity.dxf, 'xscale') else 1.0
                        
                        # Handle MINSERT (rows/cols) inside block definition?
                        # Usually MINSERT is an entity in modelspace, but can be in block too.
                        # ezdxf treats MINSERT as INSERT with extra attributes.
                        row_count = entity.dxf.row_count if hasattr(entity.dxf, 'row_count') else 1
                        col_count = entity.dxf.column_count if hasattr(entity.dxf, 'column_count') else 1
                        # Filter invalid 0 counts
                        row_count = max(1, row_count)
                        col_count = max(1, col_count)
                        repeat_count = row_count * col_count
                        
                        # Apply repeat count to scale? No, to quantity.
                        
                        # 1. Nested Static Steel -> Propagates as Static Steel
                        if nested['static_steel_len'] > 0:
                            analysis['static_steel_len'] += nested['static_steel_len'] * scale * repeat_count
                            analysis['static_steel_weight'] += nested['static_steel_weight'] * scale * repeat_count
                        
                        # 2. Nested Static Concrete -> Propagates as Static Concrete
                        if nested['static_conc_area'] > 0:
                            analysis['static_conc_area'] += nested['static_conc_area'] * (scale**2) * repeat_count
                            
                        # 3. Nested Layer 0 (Inherits properties of THIS insertion)
                        if nested['layer0_len'] > 0:
                            l = nested['layer0_len'] * scale * repeat_count
                            if layer_name == "0":
                                analysis['layer0_len'] += l
                            elif material == "steel":
                                analysis['static_steel_len'] += l
                                dia = self._extract_diameter_from_layer(layer_name)
                                analysis['static_steel_weight'] += self._compute_steel_mass(l, dia)
                        
                        if nested['layer0_area'] > 0:
                            a = nested['layer0_area'] * (scale**2) * repeat_count
                            if layer_name == "0":
                                analysis['layer0_area'] += a
                            elif material == "concrete":
                                analysis['static_conc_area'] += a
                    continue

                # Handle Basic Geometry
                length = 0
                if etype in ["LINE", "LWPOLYLINE", "POLYLINE", "ARC", "CIRCLE", "SPLINE"]:
                    if etype == "SPLINE":
                        # Improved spline length calculation
                        length = self._calculate_spline_length(entity)
                    else:
                        length = self.calculate_entity_length(entity)
                
                area = 0
                if etype in ["LWPOLYLINE", "POLYLINE", "CIRCLE", "HATCH"]:
                    if etype == "CIRCLE":
                        area = self.calculate_circle_area(entity)
                    else:
                        area = self.calculate_polyline_area(entity)

                if length > 0 or area > 0:
                    analysis['has_geometry'] = True

                if layer_name == "0":
                    analysis['layer0_len'] += length
                    analysis['layer0_area'] += area
                elif material == "steel":
                    analysis['static_steel_len'] += length
                    dia = self._extract_diameter_from_layer(layer_name)
                    analysis['static_steel_weight'] += self._compute_steel_mass(length, dia)
                elif material == "concrete":
                    analysis['static_conc_area'] += area
            
            except Exception:
                continue
        
        self.block_analysis[block_name] = analysis
        self._analyzing_blocks.remove(block_name)
        return analysis

    def _scan_text_for_rebar(self, msp):
        """
        Advanced Text Mining for Rebar (opt-in, only runs when _enable_text_mining=True).

        Results are stored in metadata["text_annotations_found"] for client-side review.
        They are NOT automatically added to the steel totals — the client presents them
        and only confirmed entries get merged into the final BOQ.

        1. Explicit Counts: "20-T16" -> 20 bars
        2. Spacing/Distribution: "T12@200" -> Implies bars distributed over a span
        3. Explicit Lengths: "L=5400" or "(5400)"
        4. Multipliers: "T&B" (Top & Bottom), "BW" (Both Ways), "EF" (Each Face) -> x2
        """
        if not self._enable_text_mining:
            return
        print("🔍 Deep scanning text for rebar patterns...", flush=True)

        # Structured pass first: bar-set tags, counted bars and meshes measured from the drawing.
        try:
            self._annotation_takeoff = takeoff_from_annotations(msp, self.unit_scale * 1000.0)
        except Exception as exc:  # never let annotation reading break the geometric takeoff
            print(f"   Annotation takeoff skipped: {exc}", flush=True)
            self._annotation_takeoff = None
        ann = self._annotation_takeoff
        if ann is not None and (ann.measured or ann.estimated):
            print(
                f"   Rebar callouts measured: {len(ann.measured)} ({ann.measured_kg / 1000:.2f} t), "
                f"estimated: {len(ann.estimated)} ({ann.estimated_kg / 1000:.2f} t)",
                flush=True,
            )
        
        # Regex Patterns
        # 1. Count + Type + Dia: "20-T16", "12xY25", "5#10", "15-R8"
        # Added R (Mild Steel), M (Mesh prefix sometimes), L (Links sometimes)
        pat_count = re.compile(r'\b(\d+)\s*[-xX]*\s*(?:no|nos|number)?\.?\s*[TYHDØø#RM]\s*(\d+)\b', re.IGNORECASE)
        
        # 2. Dia + Spacing: "T12@200", "Y16 c/c 150", "D10-200", "R8-150"
        pat_spacing = re.compile(r'\b[TYHDØø#RM]\s*(\d+)\s*(?:@|c/c|-)\s*(\d+)\b', re.IGNORECASE)
        
        # 2b. Links/Stirrups Specific: "8mm links @ 200", "R10 stirrups @ 150"
        pat_links = re.compile(r'\b(\d+)(?:mm)?\s*(?:links|stirrups|binders)\s*(?:@|c/c|-)\s*(\d+)', re.IGNORECASE)

        # 3. Explicit Length: "L=1500", "L: 2000"
        pat_length = re.compile(r'\bL(?:ength)?\s*[=:]\s*(\d+)', re.IGNORECASE)
        
        # 3b. Parenthesized Length (common in schedules/labels): "(5500)" or "<5500>"
        # Must be large enough to be a length (>500) and not a count
        pat_paren_len = re.compile(r'[<(\[]\s*(\d{3,5})\s*[>)\]]', re.IGNORECASE)

        # 4. Multipliers
        # T&B, T+B, B&T -> Top and Bottom (x2)
        # BW -> Both Ways (x2 approx for total weight summary, though strictly it means orthogonal)
        # EF -> Each Face (x2)
        # Layers -> "2 Layers", "3 Layers"
        pat_multiplier = re.compile(r'\b(?:T\s*[&\+]\s*B|B\s*[&\+]\s*T|B\.?W\.?|E\.?F\.?)\b', re.IGNORECASE)
        pat_layers = re.compile(r'\b(\d+)\s*layers?\b', re.IGNORECASE)

        total_text_mass = 0.0
        rebar_sets = []

        # Heuristic Constants - Tuned for Commercial/Structural Projects
        # Previous 4.0m was too conservative for main bars
        ASSUMED_BAR_LENGTH = 6.0    # 6.0 meters (Increased slightly)
        ASSUMED_DIST_SPAN = 7.0     # 7.0 meters
        ASSUMED_LINK_LENGTH = 1.5   # 1.5m perimeter for links/stirrups (typical 400x400 col or 300x500 beam)
        
        for entity in msp:
            if entity.dxftype() in ["TEXT", "MTEXT"]:
                text = entity.dxf.text if entity.dxftype() == "TEXT" else entity.text
                if not text: continue
                if self._annotation_takeoff is not None and parse_bar_spec(
                    entity.plain_text() if entity.dxftype() == "MTEXT" else text
                ):
                    continue  # read by the structured annotation pass
                
                # Check for explicit length in this text entity
                explicit_len_m = None
                len_match = pat_length.search(text)
                if len_match:
                    try:
                        explicit_len_m = float(len_match.group(1)) / 1000.0
                    except: pass
                else:
                    # Try parenthesized length
                    paren_match = pat_paren_len.search(text)
                    if paren_match:
                        try:
                            val = float(paren_match.group(1))
                            if val > 500: # Filter out small numbers like (1), (12)
                                explicit_len_m = val / 1000.0
                        except: pass
                
                current_len = explicit_len_m if explicit_len_m else ASSUMED_BAR_LENGTH
                
                # Check for Multipliers
                multiplier = 1
                if pat_multiplier.search(text):
                    multiplier = 2
                
                layer_match = pat_layers.search(text)
                if layer_match:
                    try:
                        multiplier = int(layer_match.group(1))
                    except: pass

                # Strategy A: Look for Counts "20-T16"
                matches_count = pat_count.findall(text)
                for count_str, dia_str in matches_count:
                    try:
                        count = int(count_str)
                        dia = int(dia_str)
                        if 5 <= dia <= 60 and count > 0:
                            final_count = count * multiplier
                            weight = self._compute_steel_mass(current_len, dia) * final_count
                            
                            rebar_sets.append({
                                "text": text,
                                "type": "TEXT_COUNT",
                                "count": final_count,
                                "dia": dia,
                                "length_m": current_len,
                                "weight_kg": weight,
                                "layer": entity.dxf.layer,
                                "note": f"Found '{count}-{dia}'" + (f" (x{multiplier})" if multiplier > 1 else "") + (f" L={current_len}" if explicit_len_m else " (Est. L)")
                            })
                            total_text_mass += weight
                    except: pass

                # Strategy B: Look for Spacing "T12@200"
                if not matches_count:
                    matches_spacing = pat_spacing.findall(text)
                    for dia_str, space_str in matches_spacing:
                        try:
                            dia = int(dia_str)
                            spacing = int(space_str)
                            if 5 <= dia <= 60 and 50 <= spacing <= 500:
                                # Found valid spacing (e.g. 200mm)
                                # Count = Span / Spacing
                                derived_count_base = max(1, int((ASSUMED_DIST_SPAN * 1000) / spacing))
                                final_count = derived_count_base * multiplier
                                
                                weight = self._compute_steel_mass(current_len, dia) * final_count
                                
                                rebar_sets.append({
                                    "text": text,
                                    "type": "TEXT_SPACING",
                                    "count": final_count,
                                    "dia": dia,
                                    "length_m": current_len,
                                    "weight_kg": weight,
                                    "layer": entity.dxf.layer,
                                    "note": f"Derived {final_count} bars from '{dia}@{spacing}'" + (f" (x{multiplier})" if multiplier > 1 else "") + f" (Est. Span {ASSUMED_DIST_SPAN}m)"
                                })
                                total_text_mass += weight
                        except: pass
                
                # Strategy C: Look for Links "8mm links @ 200"
                if not matches_count and not pat_spacing.search(text):
                    matches_links = pat_links.findall(text)
                    for dia_str, space_str in matches_links:
                        try:
                            dia = int(dia_str)
                            spacing = int(space_str)
                            if 5 <= dia <= 60 and 50 <= spacing <= 500:
                                # Links usually go up the height of a column or across a beam
                                # Assume column height 3.5m or beam span 6m. 
                                # Use Span 4.0m average for links run
                                run_length = 4.0
                                derived_count = max(5, int((run_length * 1000) / spacing))
                                final_count = derived_count * multiplier # Usually many sets
                                
                                # Link length is perimeter, not straight bar
                                link_len = ASSUMED_LINK_LENGTH 
                                
                                weight = self._compute_steel_mass(link_len, dia) * final_count
                                
                                rebar_sets.append({
                                    "text": text,
                                    "type": "TEXT_LINKS",
                                    "count": final_count,
                                    "dia": dia,
                                    "length_m": link_len,
                                    "weight_kg": weight,
                                    "layer": entity.dxf.layer,
                                    "note": f"Links: {final_count}x{dia}mm @ {spacing} (Est. Run 4m, Perim {link_len}m)"
                                })
                                total_text_mass += weight
                        except: pass
                        
        print(f"   Found {len(rebar_sets)} text annotations.", flush=True)
        if total_text_mass > 0:
            print(f"   Text-derived mass (pending review): {total_text_mass/1000:.2f} tonnes", flush=True)

        # Callouts the structured pass could not measure (assumed span or length) also wait for review
        if self._annotation_takeoff is not None:
            for item in self._annotation_takeoff.estimated:
                rebar_sets.append({
                    "text": item["text"], "type": "TEXT_" + item["kind"].upper(),
                    "count": item.get("count", 0), "dia": item["dia"],
                    "length_m": item.get("length_m", 0), "weight_kg": item["weight_kg"],
                    "layer": item["layer"], "note": item["note"],
                })
                total_text_mass += item["weight_kg"]

        # Store annotations for client-side review — do NOT add to steel totals automatically
        self.quantities["metadata"]["text_annotations_found"] = rebar_sets
        self.quantities["metadata"]["text_steel_pending_review"] = {
            "weight_kg": round(total_text_mass, 2),
            "annotation_count": len(rebar_sets),
        }

    # ── Helper: point-in-polygon (ray casting) ─────────────────────────────
    @staticmethod
    def _point_in_polygon(px: float, py: float, polygon: list) -> bool:
        """Return True if point (px, py) is inside the polygon defined by vertices list."""
        n = len(polygon)
        inside = False
        j = n - 1
        for i in range(n):
            xi, yi = polygon[i]
            xj, yj = polygon[j]
            if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi):
                inside = not inside
            j = i
        return inside

    def _apply_deductions(self, concrete_polys: list, deduction_polys: list) -> None:
        """Subtract deduction-layer polyline areas from enclosing concrete elements.

        For each deduction polyline, find which concrete polyline contains its centroid
        and subtract its area from that element's area_m2 and volume_m3.
        """
        if not deduction_polys:
            return

        deductions_applied = 0

        for ded in deduction_polys:
            ded_verts = ded["vertices"]
            if len(ded_verts) < 3:
                continue
            # Centroid of deduction poly
            cx = sum(v[0] for v in ded_verts) / len(ded_verts)
            cy = sum(v[1] for v in ded_verts) / len(ded_verts)

            # Find enclosing concrete polyline
            for cp in concrete_polys:
                cp_verts = cp["vertices"]
                if len(cp_verts) < 3:
                    continue
                if self._point_in_polygon(cx, cy, cp_verts):
                    # Deduct area from the concrete element
                    elem = self.quantities["concrete"]["elements"][cp["elem_idx"]]
                    ded_area = ded["area_m2"]
                    if ded_area >= elem.get("area_m2", 0):
                        continue  # Sanity: deduction larger than element — skip
                    elem["area_m2"] = round(elem["area_m2"] - ded_area, 4)
                    thick = elem.get("thickness_m", 0.20)
                    elem["volume_m3"] = round(elem["area_m2"] * thick, 4)
                    # Update running totals
                    self.quantities["concrete"]["area_m2"] -= ded_area
                    self.quantities["concrete"]["volume_m3"] -= ded_area * thick
                    deductions_applied += 1
                    elem.setdefault("deductions", []).append({
                        "layer": ded["layer"],
                        "area_deducted_m2": round(ded_area, 4),
                    })
                    break  # Each deduction poly is subtracted from at most one concrete poly

        self.quantities["metadata"]["deductions_applied"] = deductions_applied
        if deductions_applied:
            print(f"   Void deductions applied: {deductions_applied}", flush=True)

    def _check_concrete_overlaps(self, concrete_polys: list) -> None:
        """Detect potential double-counting between concrete elements on different layers.

        Compares bounding boxes of concrete polylines from different layers.
        Warns if overlap area exceeds 5% of the smaller element.
        """
        if len(concrete_polys) < 2:
            return

        warnings: list = []

        def bbox(verts):
            xs = [v[0] for v in verts]
            ys = [v[1] for v in verts]
            return min(xs), min(ys), max(xs), max(ys)

        def bbox_overlap_area(b1, b2):
            ox = max(0, min(b1[2], b2[2]) - max(b1[0], b2[0]))
            oy = max(0, min(b1[3], b2[3]) - max(b1[1], b2[1]))
            return ox * oy

        # Only compare elements from different layers
        checked = set()
        for i, cp1 in enumerate(concrete_polys):
            for j, cp2 in enumerate(concrete_polys):
                if j <= i:
                    continue
                if cp1["layer"] == cp2["layer"]:
                    continue
                pair_key = (min(i, j), max(i, j))
                if pair_key in checked:
                    continue
                checked.add(pair_key)

                try:
                    b1 = bbox(cp1["vertices"])
                    b2 = bbox(cp2["vertices"])
                    ov = bbox_overlap_area(b1, b2)
                    smaller_area = min(cp1["area_m2"], cp2["area_m2"])
                    if smaller_area > 0 and (ov * (self.unit_scale ** 2)) / smaller_area > 0.05:
                        msg = f"Potential overlap between '{cp1['layer']}' and '{cp2['layer']}' — review for double-counting"
                        if msg not in warnings:
                            warnings.append(msg)
                            print(f"   ⚠ {msg}", flush=True)
                except Exception:
                    pass

        self.quantities["metadata"]["overlap_warnings"] = warnings

    def extract_layers_only(self) -> list:
        """Fast pre-scan: return layer info without computing any quantities.

        Each entry:
        {
            "name": str,
            "autoDetected": "concrete" | "steel" | "annotation" | "unknown",
            "entityTypes": {"LINE": 5, "LWPOLYLINE": 2, ...},
            "entityCount": int,
            "diameterHint": float | null,   // mm, from layer name
            "thicknessHint": float | null,  // mm, from layer name
        }
        """
        if not self.doc:
            return []

        msp = self.doc.modelspace()
        layer_map: dict = {}

        for entity in msp:
            try:
                layer_name = entity.dxf.layer if hasattr(entity.dxf, "layer") else "unknown"
                etype = entity.dxftype()

                if layer_name not in layer_map:
                    layer_map[layer_name] = {
                        "name": layer_name,
                        "entityTypes": {},
                        "entityCount": 0,
                    }
                layer_map[layer_name]["entityTypes"][etype] = (
                    layer_map[layer_name]["entityTypes"].get(etype, 0) + 1
                )
                layer_map[layer_name]["entityCount"] += 1
            except Exception:
                continue

        result = []
        for layer_name, info in layer_map.items():
            auto_detected = self.detect_material_from_layer(layer_name)
            dia_hint = self._extract_diameter_from_layer(layer_name)
            # For thickness hint we use the method without tracking
            thick_hint_m = self._get_concrete_thickness(layer_name)
            # Only surface thicknessHint when it differs from the global default
            global_default_m = self.config.CONCRETE_THICKNESS_BY_TYPE.get("default", 0.20)
            thick_hint = round(thick_hint_m * 1000) if thick_hint_m != global_default_m else None

            result.append({
                "name": layer_name,
                "autoDetected": auto_detected,
                "entityTypes": info["entityTypes"],
                "entityCount": info["entityCount"],
                "diameterHint": dia_hint,
                "thicknessHint": thick_hint,
            })

        return result

    def extract_entities(self):
        """Extract all entities and calculate quantities"""
        if not self.doc:
            return
        
        # Pre-analyze blocks
        self._analyze_blocks()

        msp = self.doc.modelspace()
        self.quantities["metadata"]["layers"] = [l.dxf.name for l in self.doc.layers]
        self.quantities["metadata"]["blocks"] = [b.name for b in self.doc.blocks]

        # 1. Text Mining for Rebar (opt-in — only runs when enable_text_mining=True)
        self._scan_text_for_rebar(msp)

        entity_count = 0
        steel_entities = 0
        concrete_entities = 0
        all_layers = set()
        ignored_layers_counts = {}

        # Collect concrete polylines for void-deduction pass (Phase 2)
        # Format: list of {"layer": str, "area_m2": float, "vertices": [(x,y),...], "entity_data": dict}
        concrete_polylines_for_deduction: list = []
        deduction_polylines: list = []   # closed polylines on "deduction" layers

        for entity in msp:
            entity_count += 1
            etype = entity.dxftype()
            layer_name = entity.dxf.layer if hasattr(entity.dxf, "layer") else "unknown"
            all_layers.add(layer_name)
            material = self.detect_material_from_layer(layer_name)

            entity_data = {"type": etype, "layer": layer_name, "material": material}

            # IMPROVED: Reclassify linear entities on "concrete" OR "unknown" layers as "steel"
            # BUT with validation to avoid counting grid lines, outlines, etc.
            # Skip reclassification if the layer has a user override (trust the override).
            # Lines on concrete layers are element outlines, not bars, and when the drawing
            # describes its rebar with measured callouts, loose lines are representative bars only.
            if (
                layer_name not in self.layer_material_override
                and material == "unknown"
                and not self._has_measured_annotations()
                and etype in ["LINE", "ARC", "SPLINE"]
            ):
                # Calculate length first to check if it's within rebar bounds
                tentative_length = self.calculate_entity_length(entity)

                # Check if layer contains non-rebar keywords
                layer_lower = layer_name.lower()
                is_non_rebar_layer = any(
                    kw in layer_lower for kw in self.config.non_rebar_layer_keywords
                )

                # Only reclassify if:
                # 1. Length is within typical rebar range (0.3m - 15m)
                # 2. Layer doesn't contain non-rebar keywords (grid, axis, outline, etc.)
                if (not is_non_rebar_layer and
                    self.config.MIN_REBAR_LENGTH_M <= tentative_length <= self.config.MAX_REBAR_LENGTH_M):
                    material = "steel"
                    entity_data["material"] = "steel (reclassified)"
                    entity_data["reclassified"] = True
                    self.quantities["metadata"]["reclassified_count"] += 1
                    self.quantities["metadata"]["reclassified_elements"].append({
                        "layer": layer_name,
                        "type": etype,
                        "length_m": round(tentative_length, 3),
                        "reason": f"Linear entity ({etype}) within rebar length range {self.config.MIN_REBAR_LENGTH_M}-{self.config.MAX_REBAR_LENGTH_M}m",
                    })
                # If length is outside bounds or on non-rebar layer, keep original classification

            # PROCESS STEEL
            if material == "steel" or entity_data.get("material", "").startswith("steel"):
                length = self.calculate_entity_length(entity)
                if length > 0:
                    diameter_mm = self._extract_diameter_from_layer(layer_name, track=True)
                    if diameter_mm is None:
                        # Silent default used — track for confidence report
                        self.quantities["metadata"]["diameter_from_default_16mm"] += 1
                    weight = self._compute_steel_mass(length, diameter_mm)
                    entity_data.update(
                        {
                            "length_m": length,
                            "diameter_mm": diameter_mm,
                            "weight_kg": weight,
                            "source": "geometry",  # Track source for double-counting awareness
                        }
                    )
                    self.quantities["steel"]["length_m"] += length
                    self.quantities["steel"]["weight_kg"] += weight
                    self.quantities["steel"]["geometry_weight_kg"] += weight  # Track geometry-derived
                    self.quantities["steel"]["elements"].append(entity_data)
                    steel_entities += 1
                elif etype == "INSERT":
                    # Handled below in generic INSERT block
                    pass
                else:
                    # Log ignored zero-length steel
                     if self.debug_qto:
                        print(f"DEBUG: Ignored 0-length steel entity {etype} on {layer_name}", flush=True)

            # PROCESS CONCRETE
            elif material == "concrete":
                if etype in ["LWPOLYLINE", "POLYLINE"]:
                    area = self.calculate_polyline_area(entity)
                    if area > 0:
                        # Use dynamic thickness based on layer name (track source)
                        thick = self._get_concrete_thickness(layer_name, track=True)
                        vol = area * thick
                        entity_data.update({
                            "area_m2": area,
                            "volume_m3": vol,
                            "thickness_m": thick
                        })
                        self.quantities["concrete"]["volume_m3"] += vol
                        self.quantities["concrete"]["area_m2"] += area
                        self.quantities["concrete"]["elements"].append(entity_data)
                        concrete_entities += 1
                        # Collect vertices for void-deduction pass
                        try:
                            verts = [(v[0], v[1]) for v in entity.vertices()]
                            concrete_polylines_for_deduction.append({
                                "layer": layer_name,
                                "area_m2": area,
                                "vertices": verts,
                                "elem_idx": len(self.quantities["concrete"]["elements"]) - 1,
                            })
                        except Exception:
                            pass
                    else:
                        # Fallback: Open polyline on concrete layer -> treat as steel
                        length = self.calculate_entity_length(entity)
                        if length > 0:
                            dia = self._extract_diameter_from_layer(layer_name, track=True)
                            if dia is None:
                                self.quantities["metadata"]["diameter_from_default_16mm"] += 1
                            weight = self._compute_steel_mass(length, dia)
                            self.quantities["steel"]["length_m"] += length
                            self.quantities["steel"]["weight_kg"] += weight
                            self.quantities["steel"]["geometry_weight_kg"] += weight

                            steel_data = entity_data.copy()
                            steel_data.update({
                                "material": "steel (fallback)",
                                "length_m": length,
                                "weight_kg": weight,
                                "diameter_mm": dia,
                                "source": "geometry",
                                "note": "Open polyline on concrete layer treated as steel"
                            })
                            self.quantities["steel"]["elements"].append(steel_data)
                            steel_entities += 1

                elif etype == "CIRCLE":
                    area = self.calculate_circle_area(entity)
                    if area > 0:
                        # Use dynamic column height based on layer name (floor indicators)
                        h = self._get_column_height(layer_name)
                        vol = area * h
                        entity_data.update({
                            "area_m2": area,
                            "volume_m3": vol,
                            "height_m": h,
                            "note": f"Column/circular element (height: {h}m)"
                        })
                        self.quantities["concrete"]["volume_m3"] += vol
                        self.quantities["concrete"]["elements"].append(entity_data)
                        concrete_entities += 1

                elif etype == "HATCH":
                    # Hatch area calculation with proper hole handling
                    try:
                        # Use our improved calculate_polyline_area which handles hatches
                        area = self.calculate_polyline_area(entity)

                        if area > 0:
                            thick = self._get_concrete_thickness(layer_name, track=True)
                            vol = area * thick
                            entity_data.update({
                                "area_m2": area,
                                "volume_m3": vol,
                                "thickness_m": thick
                            })
                            self.quantities["concrete"]["volume_m3"] += vol
                            self.quantities["concrete"]["area_m2"] += area
                            self.quantities["concrete"]["elements"].append(entity_data)
                            concrete_entities += 1
                    except:
                        pass

            # PROCESS DEDUCTION layers (closed polylines whose area is subtracted from concrete)
            elif material == "deduction":
                if etype in ["LWPOLYLINE", "POLYLINE"]:
                    area = self.calculate_polyline_area(entity)
                    if area > 0:
                        try:
                            verts = [(v[0], v[1]) for v in entity.vertices()]
                            deduction_polylines.append({
                                "layer": layer_name,
                                "area_m2": area,
                                "vertices": verts,
                            })
                        except Exception:
                            pass
            
            # PROCESS INSERTS (Blocks) - The Critical Fix
            if etype == "INSERT":
                self._process_block_insertion_v2(entity, material)

            # Track ignored layers
            if material == "unknown" and etype != "INSERT":
                ignored_layers_counts[layer_name] = ignored_layers_counts.get(layer_name, 0) + 1

        self.quantities["metadata"]["total_entities"] = entity_count
        self.quantities["metadata"]["steel_entities"] = steel_entities
        self.quantities["metadata"]["concrete_entities"] = concrete_entities
        self.quantities["metadata"]["all_layers"] = list(all_layers)

        # Count user-mapped vs auto-detected layers
        user_mapped = sum(1 for l in all_layers if l in self.layer_material_override)
        auto_detected = len(all_layers) - user_mapped
        self.quantities["metadata"]["user_mapped_layers"] = user_mapped
        self.quantities["metadata"]["auto_detected_layers"] = auto_detected

        self._add_measured_annotation_steel()

        # ── Phase 2: Void / Opening Deduction Pass ──────────────────────────
        # Subtract deduction-layer polylines from enclosing concrete polylines
        self._apply_deductions(concrete_polylines_for_deduction, deduction_polylines)

        # ── Phase 2: Overlap Warning Pass ───────────────────────────────────
        self._check_concrete_overlaps(concrete_polylines_for_deduction)

        self._log(f"📊 Processed {entity_count} entities:")
        self._log(f"   Steel entities: {steel_entities}")
        self._log(f"   Concrete entities: {concrete_entities}")
        self._log(f"   Unique layers: {len(all_layers)}")
        print(f"   Total Unique Layers: {len(all_layers)}", flush=True)
        # Sort layers for better readability
        sorted_layers = sorted(list(all_layers))
        print(f"   Layers List:", flush=True)
        for layer in sorted_layers:
             mat = self.detect_material_from_layer(layer)
             print(f"    - {layer} (Detected: {mat})", flush=True)

        # Log potentially missed layers
        print("\n⚠ Top Ignored Layers (Unknown Material):", flush=True)
        sorted_ignored = sorted(ignored_layers_counts.items(), key=lambda x: x[1], reverse=True)[:10]
        for layer, count in sorted_ignored:
            print(f"    - {layer}: {count} entities", flush=True)

        # Log detailed breakdown for specific layers if requested (or always for debugging now)
        if self.debug_qto or True: # Always on for now to solve the 0 issue
            print("\n🔬 Layer Entity Breakdown:", flush=True)
            # Group by layer and type
            layer_breakdown = {}
            for entity in msp:
                l = entity.dxf.layer
                t = entity.dxftype()
                if l not in layer_breakdown: layer_breakdown[l] = {}
                layer_breakdown[l][t] = layer_breakdown[l].get(t, 0) + 1
            
            # Print for all layers that have content
            for l in sorted(layer_breakdown.keys()):
                types = ", ".join([f"{t}: {c}" for t, c in layer_breakdown[l].items()])
                mat = self.detect_material_from_layer(l)
                print(f"    - {l} ({mat}): {types}", flush=True)

    def _process_block_insertion_v2(self, insert, material: str):
        """Enhanced block processing using pre-analyzed definitions.

        Properly handles non-uniform scaling:
        - Length calculations use average of xscale and yscale
        - Area calculations use xscale * yscale product
        """
        try:
            block_name = insert.dxf.name
            if block_name not in self.block_analysis:
                return

            analysis = self.block_analysis[block_name]

            # Get all scale factors for non-uniform scaling support
            xscale = abs(insert.dxf.xscale) if hasattr(insert.dxf, 'xscale') else 1.0
            yscale = abs(insert.dxf.yscale) if hasattr(insert.dxf, 'yscale') else 1.0
            zscale = abs(insert.dxf.zscale) if hasattr(insert.dxf, 'zscale') else 1.0

            # Calculate appropriate scale factors:
            # - For lengths (1D): use average of x and y scales
            # - For areas (2D): use product of x and y scales
            length_scale = (xscale + yscale) / 2.0
            area_scale = xscale * yscale

            # Handle MINSERT repeats
            row_count = insert.dxf.row_count if hasattr(insert.dxf, 'row_count') else 1
            col_count = insert.dxf.column_count if hasattr(insert.dxf, 'column_count') else 1
            row_count = max(1, row_count)
            col_count = max(1, col_count)
            repeat_count = row_count * col_count

            # 1. Add Static Steel (geometry inside block on steel layers)
            if analysis['static_steel_len'] > 0:
                # Scale length by average scale factor for non-uniform scaling
                l = analysis['static_steel_len'] * length_scale * repeat_count
                w = analysis['static_steel_weight'] * length_scale * repeat_count

                self.quantities["steel"]["length_m"] += l
                self.quantities["steel"]["weight_kg"] += w
                self.quantities["steel"]["geometry_weight_kg"] += w  # Track geometry-derived

                # Add a representative element entry (one per block insertion might be too much, but good for tracking)
                # Grouping? No, keep granular for now.
                # Only add if significant
                if w > 0.1:
                    self.quantities["steel"]["elements"].append({
                        "type": "INSERT_STATIC",
                        "block": block_name,
                        "layer": insert.dxf.layer,
                        "weight_kg": w,
                        "length_m": l,
                        "source": "geometry",
                        "note": f"Static steel inside block (x{repeat_count} repeats)" if repeat_count > 1 else "Static steel inside block"
                    })

            # 2. Add Inherited Steel (geometry on layer 0, inherits INSERT layer properties)
            if material == "steel" and analysis['layer0_len'] > 0:
                l = analysis['layer0_len'] * length_scale * repeat_count
                # Use diameter from the INSERT layer
                dia = self._extract_diameter_from_layer(insert.dxf.layer)
                w = self._compute_steel_mass(l, dia)

                self.quantities["steel"]["length_m"] += l
                self.quantities["steel"]["weight_kg"] += w
                self.quantities["steel"]["geometry_weight_kg"] += w  # Track geometry-derived
                self.quantities["steel"]["elements"].append({
                    "type": "INSERT_INHERIT",
                    "block": block_name,
                    "layer": insert.dxf.layer,
                    "weight_kg": w,
                    "length_m": l,
                    "diameter_mm": dia,
                    "source": "geometry",
                    "note": f"Layer 0 geometry inheriting steel layer (x{repeat_count})" if repeat_count > 1 else "Layer 0 geometry inheriting steel layer"
                })

            # 3. Add Static Concrete (geometry inside block on concrete layers)
            if analysis['static_conc_area'] > 0:
                # Area scales by product of x and y scales
                a = analysis['static_conc_area'] * area_scale * repeat_count
                thick = self._get_concrete_thickness(insert.dxf.layer)  # Use smart thickness
                vol = a * thick

                self.quantities["concrete"]["area_m2"] += a
                self.quantities["concrete"]["volume_m3"] += vol

                self.quantities["concrete"]["elements"].append({
                    "type": "INSERT_STATIC_CONC",
                    "block": block_name,
                    "layer": insert.dxf.layer,
                    "area_m2": a,
                    "volume_m3": vol,
                    "thickness_m": thick,
                    "note": f"Static concrete inside block (x{repeat_count})" if repeat_count > 1 else "Static concrete inside block"
                })

            # 4. Add Inherited Concrete (geometry on layer 0, inherits INSERT layer properties)
            if material == "concrete" and analysis['layer0_area'] > 0:
                a = analysis['layer0_area'] * area_scale * repeat_count
                thick = self._get_concrete_thickness(insert.dxf.layer)  # Use smart thickness
                vol = a * thick

                self.quantities["concrete"]["area_m2"] += a
                self.quantities["concrete"]["volume_m3"] += vol

                self.quantities["concrete"]["elements"].append({
                    "type": "INSERT_INHERIT_CONC",
                    "block": block_name,
                    "layer": insert.dxf.layer,
                    "area_m2": a,
                    "volume_m3": vol,
                    "thickness_m": thick,
                    "note": f"Layer 0 geometry inheriting concrete layer (x{repeat_count})" if repeat_count > 1 else "Layer 0 geometry inheriting concrete layer"
                })

        except Exception as e:
            # print(f"DEBUG: Block processing error: {e}", flush=True)
            pass

    def _has_measured_annotations(self) -> bool:
        return bool(self._annotation_takeoff is not None and self._annotation_takeoff.measured)

    def _add_measured_annotation_steel(self) -> None:
        """Add bars measured from callouts to the steel totals.

        Guard against double counting: when the drawing also has bars drawn on explicit steel
        layers (not reclassified lines), the callouts most likely describe those same bars, so the
        callout quantities stay in the review list instead.
        """
        ann = self._annotation_takeoff
        if ann is None or not ann.measured:
            return
        drawn_kg = sum(
            e.get("weight_kg", 0)
            for e in self.quantities["steel"]["elements"]
            if e.get("source") == "geometry" and not e.get("reclassified")
        )
        meta = self.quantities["metadata"]
        if drawn_kg > 0:
            pending = meta.get("text_annotations_found") or []
            for item in ann.measured:
                pending.append({
                    "text": item["text"], "type": "TEXT_" + item["kind"].upper(),
                    "count": item.get("count", 0), "dia": item["dia"],
                    "length_m": item.get("length_m", 0), "weight_kg": item["weight_kg"],
                    "layer": item["layer"], "note": item["note"] + " (bars also drawn: confirm)",
                })
            meta["text_annotations_found"] = pending
            prev = meta.get("text_steel_pending_review") or {"weight_kg": 0, "annotation_count": 0}
            meta["text_steel_pending_review"] = {
                "weight_kg": round(prev["weight_kg"] + ann.measured_kg, 2),
                "annotation_count": prev["annotation_count"] + len(ann.measured),
            }
            return
        by_kind: Dict[str, float] = {}
        for item in ann.measured:
            w = item["weight_kg"]
            self.quantities["steel"]["length_m"] += item.get("total_length_m", 0)
            self.quantities["steel"]["weight_kg"] += w
            self.quantities["steel"]["text_weight_kg"] += w
            self.quantities["steel"]["elements"].append({
                "type": "ANNOTATION_" + item["kind"].upper(),
                "layer": item["layer"],
                "material": "steel",
                "source": "annotation",
                "element_type": "slab" if item.get("in_slab") else None,
                "text": item["text"],
                "diameter_mm": item["dia"],
                "length_m": item.get("length_m", 0),
                "count": item.get("count"),
                "weight_kg": w,
                "note": item["note"],
            })
            by_kind[item["kind"]] = by_kind.get(item["kind"], 0) + w
        meta["annotation_steel"] = {
            "weight_kg": round(ann.measured_kg, 2),
            "callouts": len(ann.measured),
            "by_kind_kg": {k: round(v, 2) for k, v in by_kind.items()},
            "notes": ann.notes,
        }
        print(f"   Steel measured from rebar callouts: {ann.measured_kg / 1000:.2f} t", flush=True)

    def build_review(self, out_dir: Optional[str] = None, max_tiles: Optional[int] = None) -> None:
        """QS checks (always, when callouts were read) and, with out_dir, the review overlay tiles.

        Never changes a quantity; a failure here only adds a note.
        """
        if self._annotation_takeoff is None and not out_dir:
            return
        try:
            from dwg_review import DEFAULT_MAX_TILES, build_review_package

            pkg = build_review_package(self, out_dir, max_tiles or DEFAULT_MAX_TILES)
            meta = self.quantities["metadata"]
            meta["qs_checks"] = pkg.pop("checks")
            if out_dir:
                meta["review_package"] = pkg
            n_err = sum(1 for c in meta["qs_checks"] if c["severity"] == "error")
            print(f"   QS checks: {len(meta['qs_checks'])} ({n_err} error) | review tiles: {pkg['tiles']}", flush=True)
        except Exception as exc:  # the takeoff must still be returned
            self.quantities["metadata"]["review_error"] = str(exc)[:300]
            print(f"   ⚠ review package failed: {exc}", flush=True)

    def build_hybrid(self, out_dir: str, max_tiles: Optional[int] = None) -> None:
        """Package for the hybrid takeoff (AI reads, code measures). Never changes a quantity."""
        try:
            from dwg_hybrid import DEFAULT_MAX_TILES as _HYB_TILES, build_hybrid_package

            pkg = build_hybrid_package(self, out_dir, max_tiles or _HYB_TILES)
            self.quantities["metadata"]["hybrid_package"] = pkg
            print(f"   Hybrid package: {pkg['views']} view(s), {pkg['tiles']} tile(s)", flush=True)
        except Exception as exc:  # the takeoff must still be returned
            self.quantities["metadata"]["hybrid_error"] = str(exc)[:300]
            print(f"   ⚠ hybrid package failed: {exc}", flush=True)

    def _get_uplift_factor_for_layer(self, layer_name: str) -> float:
        """Return the applicable uplift factor for a given layer.

        Priority:
        1. User-supplied --uplift-map keyed by element type
        2. Per-element-type defaults from config (matched via layer keywords)
        3. Global default factor
        """
        # Merge config defaults with user overrides (user wins)
        factors = dict(self.config.uplift_factors_by_element)
        factors.update(self.uplift_overrides)

        if layer_name:
            layer_lower = layer_name.lower()
            for element_type, factor in factors.items():
                if element_type != 'default' and element_type in layer_lower:
                    return float(factor)

        return float(factors.get('default', 0.25))

    def _apply_structural_factors(self):
        """
        Apply structural engineering uplift factors (gross ordered weight / net geometric weight).

        When uplift_overrides are provided (via --uplift-map), each element type gets its own
        calibrated factor instead of a flat global uplift.

        Default component breakdown adds to ~25%:
        1. Laps & Splices:    ~12.5%
        2. Bends & Hooks:     ~5%
        3. Chairs & Supports: ~2.5%
        4. Rolling Margin:    ~3%
        5. Waste/Off-cuts:    ~4%
        """
        if self.quantities["steel"]["weight_kg"] <= 0:
            return

        print("\n🏗️  Applying Structural Engineering Factors:", flush=True)

        net_weight = self.quantities["steel"]["weight_kg"]

        # If per-element uplifts are configured, apply them per element then sum the delta.
        # Otherwise fall back to flat global uplift (backward compatible).
        if self.uplift_overrides or self.config.uplift_factors_by_element:
            # Apply per-element factors to geometry elements (exclude text-derived + ENGINEERING_FACTORS)
            total_uplift = 0.0
            for elem in self.quantities["steel"]["elements"]:
                if elem.get("type") in ("ENGINEERING_FACTORS",):
                    continue
                if elem.get("source") == "text":
                    continue
                w = elem.get("weight_kg", 0)
                if w <= 0:
                    continue
                layer = elem.get("layer", "")
                factor = self._get_uplift_factor_for_layer(elem.get("element_type") or layer)
                total_uplift += w * factor
            uplift_label = "Per-element calibrated factors"
        else:
            # Legacy flat uplift: 12.5 + 5 + 2.5 + 3 + 4 = 27%
            total_uplift = net_weight * 0.27
            uplift_label = "Flat 27% (laps 12.5%, hooks 5%, supports 2.5%, rolling 3%, waste 4%)"

        print(f"   Uplift method: {uplift_label}", flush=True)
        print(f"   Net geometric weight: {net_weight/1000:.2f} tonnes", flush=True)
        print(f"   Uplift weight:        {total_uplift/1000:.2f} tonnes", flush=True)

        self.quantities["steel"]["weight_kg"] += total_uplift
        self.quantities["steel"]["elements"].append({
            "type": "ENGINEERING_FACTORS",
            "layer": "N/A",
            "weight_kg": total_uplift,
            "length_m": 0,
            "diameter_mm": 0,
            "note": uplift_label,
        })

    def generate_report(self) -> Dict[str, Any]:
        """Generate QTO report with detailed source tracking."""

        # Apply final structural factors before reporting
        self._apply_structural_factors()

        # Calculate concrete weight (typical density: 2400 kg/m3)
        concrete_density = self.config.concrete_density
        concrete_weight_kg = self.quantities["concrete"]["volume_m3"] * concrete_density

        # Get geometry and text weights for transparency
        geometry_weight = self.quantities["steel"].get("geometry_weight_kg", 0)
        text_weight = self.quantities["steel"].get("text_weight_kg", 0)

        meta = self.quantities["metadata"]

        # Build notes based on analysis
        notes = [
            "This is an automated initial estimate",
            f"Drawing units: {meta['unit_name']}",
            f"Unit detection confidence: {meta.get('unit_confidence', 'unknown')}",
        ]

        if meta.get("thickness_from_default", 0) > 0:
            notes.append(
                f"⚠ {meta['thickness_from_default']} concrete element(s) used default thickness — confirm via layer mapping"
            )
        if meta.get("diameter_from_default_16mm", 0) > 0:
            notes.append(
                f"⚠ {meta['diameter_from_default_16mm']} steel element(s) used 16mm default diameter — confirm via layer mapping"
            )
        if meta.get("reclassified_count", 0) > 0:
            notes.append(
                f"ℹ {meta['reclassified_count']} entities auto-reclassified as steel based on length range — review in detail view"
            )
        if meta.get("overlap_warnings"):
            for w in meta["overlap_warnings"]:
                notes.append(f"⚠ {w}")
        if meta.get("deductions_applied", 0) > 0:
            notes.append(f"ℹ {meta['deductions_applied']} void/opening area(s) deducted from concrete volumes")
        if meta.get("annotation_steel"):
            ann = meta["annotation_steel"]
            notes.append(
                f"ℹ {ann['weight_kg']/1000:.2f}t net steel measured from {ann['callouts']} rebar callout(s) "
                f"(bar sets, counted bars, slab meshes) — included in totals before uplift"
            )
        if meta.get("text_steel_pending_review") and meta["text_steel_pending_review"].get("annotation_count"):
            tpr = meta["text_steel_pending_review"]
            notes.append(
                f"ℹ Text mining found {tpr['annotation_count']} rebar annotation(s) "
                f"({tpr['weight_kg']/1000:.2f}t pending review — not added to totals)"
            )

        # Add warning for low unit confidence
        if meta.get('unit_confidence') == 'low':
            notes.insert(0, "⚠️ WARNING: Unit detection confidence is LOW - verify results manually")

        report = {
            "file": Path(self.file_path).name,
            "summary": {
                "concrete": {
                    "volume_m3": round(self.quantities["concrete"]["volume_m3"], 2),
                    "weight_tonnes": round(concrete_weight_kg / 1000, 2),
                    "area_m2": round(self.quantities["concrete"]["area_m2"], 2),
                    "element_count": len(self.quantities["concrete"]["elements"]),
                },
                "steel": {
                    "length_m": round(self.quantities["steel"]["length_m"], 2),
                    "weight_kg": round(self.quantities["steel"]["weight_kg"], 2),
                    "weight_tonnes": round(
                        self.quantities["steel"]["weight_kg"] / 1000, 2
                    ),
                    "geometry_weight_kg": round(geometry_weight, 2),
                    "text_weight_kg": round(text_weight, 2),
                    "element_count": len(self.quantities["steel"]["elements"]),
                },
            },
            "metadata": self.quantities["metadata"],
            "details": {
                "concrete_elements": self.quantities["concrete"]["elements"][
                    :10
                ],  # First 10
                "steel_elements": self.quantities["steel"]["elements"][:10],  # First 10
                "steel_elements_all": self.quantities["steel"][
                    "elements"
                ],  # Full breakdown for audit
            },
            "notes": notes,
        }

        return report


def _parse_json_arg_simple(value: Optional[str]) -> dict:
    """Parse a JSON string argument, return empty dict on failure."""
    if not value:
        return {}
    try:
        parsed = json.loads(value)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def main():
    """Main execution — supports new CLI flags for layer overrides and pre-scan mode."""
    import argparse as _argparse

    parser = _argparse.ArgumentParser(description="DWG/DXF QTO Parser")
    parser.add_argument("input_file", help="Path to DWG or DXF file")
    parser.add_argument("--layers-only", action="store_true", help="Pre-scan: return layers only")
    parser.add_argument("--layer-map", type=str, default=None, help="JSON layer material overrides")
    parser.add_argument("--thickness-map", type=str, default=None, help="JSON layer thickness overrides (mm)")
    parser.add_argument("--diameter-map", type=str, default=None, help="JSON layer diameter overrides (mm)")
    parser.add_argument("--uplift-map", type=str, default=None, help="JSON element-type uplift factors")
    parser.add_argument("--text-mining", action="store_true", default=False, help="Enable opt-in text mining")
    parser.add_argument("--review-dir", type=str, default=None,
                        help="Write the review package (overlay tiles + review.json) to this folder")
    parser.add_argument("--review-max-tiles", type=int, default=None, help="Cap on overlay tiles per file")
    parser.add_argument("--hybrid-dir", type=str, default=None,
                        help="Write the hybrid takeoff package (plain view renders, text, layer measures) here")
    parser.add_argument("--hybrid-max-tiles", type=int, default=None, help="Cap on hybrid view tiles per file")
    args, _unknown = parser.parse_known_args()

    file_path = args.input_file

    if not Path(file_path).exists():
        print(f"Error: File not found: {file_path}", flush=True)
        sys.exit(1)

    print("\n" + "=" * 60, flush=True)
    print("DWG/DXF Quantity Takeoff (QTO) Parser", flush=True)
    print("=" * 60 + "\n", flush=True)

    layer_material_override = _parse_json_arg_simple(args.layer_map)
    thickness_overrides = _parse_json_arg_simple(args.thickness_map)
    diameter_overrides = _parse_json_arg_simple(args.diameter_map)
    uplift_overrides = _parse_json_arg_simple(args.uplift_map)

    # Initialize extractor
    extractor = DWGQuantityExtractor(
        file_path,
        layer_material_override=layer_material_override,
        thickness_overrides=thickness_overrides,
        diameter_overrides=diameter_overrides,
        uplift_overrides=uplift_overrides,
        enable_text_mining=bool(args.text_mining),
    )

    # Load file
    if not extractor.load_file():
        sys.exit(1)

    # ── Pre-scan (layers-only) mode ──────────────────────────────────────────
    if args.layers_only:
        layers = extractor.extract_layers_only()
        result = {"layers_only": True, "layers": layers, "file": Path(file_path).name}
        print("QTO_JSON_START", flush=True)
        print(json.dumps(result), flush=True)
        print("QTO_JSON_END", flush=True)
        return

    # Extract entities and calculate quantities
    print("\n⚙ Extracting entities and calculating quantities...", flush=True)
    extractor.extract_entities()
    extractor.build_review(args.review_dir, args.review_max_tiles)
    if args.hybrid_dir:
        extractor.build_hybrid(args.hybrid_dir, args.hybrid_max_tiles)

    # Generate report
    print("📊 Generating QTO report...", flush=True)
    report = extractor.generate_report()

    # Print summary
    print("\n" + "=" * 60, flush=True)
    print("QUANTITY TAKEOFF SUMMARY", flush=True)
    print("=" * 60, flush=True)
    print(f"\n📄 File: {report['file']}", flush=True)
    print(f"\n🏗️  CONCRETE:", flush=True)
    print(f"   Volume:  {report['summary']['concrete']['volume_m3']} m³", flush=True)
    print(f"   Weight:  {report['summary']['concrete']['weight_tonnes']} tonnes", flush=True)
    print(f"   Area:    {report['summary']['concrete']['area_m2']} m²", flush=True)
    print(f"   Elements: {report['summary']['concrete']['element_count']}", flush=True)

    print(f"\n🔩 STEEL:", flush=True)
    print(f"   Length:  {report['summary']['steel']['length_m']} m", flush=True)
    print(f"   Weight:  {report['summary']['steel']['weight_tonnes']} tonnes", flush=True)
    print(f"   Elements: {report['summary']['steel']['element_count']}", flush=True)

    print(f"\n📋 Metadata:", flush=True)
    print(f"   Layers:  {len(report['metadata']['layers'])}", flush=True)
    print(f"   Blocks:  {len(report['metadata']['blocks'])}", flush=True)
    print(f"   Total Entities: {report['metadata']['total_entities']}", flush=True)
    print(f"   Unit Scale: {report['metadata']['unit_scale']}", flush=True)
    print(f"   Unit Name: {report['metadata']['unit_name']}", flush=True)

    # Save JSON output
    output_file = Path(file_path).with_name(Path(file_path).stem + "_qto.json")
    with open(output_file, "w") as f:
        json.dump(report, f, indent=2)

    print(f"\n💾 Full report saved to: {output_file}", flush=True)
    print("\n" + "=" * 60 + "\n", flush=True)
    try:
        print("QTO_JSON_START", flush=True)
        print(json.dumps(report), flush=True)
        print("QTO_JSON_END", flush=True)
    except Exception:
        pass


if __name__ == "__main__":
    main()
