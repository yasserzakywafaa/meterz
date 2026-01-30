#!/usr/bin/env python3
"""Utility helpers for steel mass calculations used in QTO."""

import math


def compute_steel_mass(
    length_m: float, diameter_mm: float | None = None, density_kg_per_m3: float = 7850.0
) -> float:
    """Compute steel mass for a line/segment.
    - If diameter_mm is provided, compute mass from cross-sectional area and length.
    - If diameter_mm is None, fallback to a standard rebar mass (~0.888 kg/m for 12mm).
    Returns mass in kilograms.
    """
    length = max(float(length_m), 0.0)
    if diameter_mm is not None and diameter_mm > 0:
        d_m = float(diameter_mm) / 1000.0
        area_m2 = math.pi * (d_m**2) / 4.0
        volume_m3 = area_m2 * length
        return volume_m3 * density_kg_per_m3
    # Fallback: 1.58 kg per meter for 16mm reference (more realistic for structural/commercial)
    # Was 0.888 (12mm) which is often too light for main bars
    return length * 1.58
