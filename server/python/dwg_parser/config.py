#!/usr/bin/env python3
"""
Configuration management for DWG QTO Application
"""

import json
from pathlib import Path
from typing import Dict, Any, List


class Config:
    """Configuration class for DWG QTO Application"""

    # Default values
    DEFAULT_STEEL_DENSITY = 7850  # kg/m³
    DEFAULT_CONCRETE_DENSITY = 2400  # kg/m³
    DEFAULT_REBAR_DIAMETER = 12  # mm
    DEFAULT_CONCRETE_THICKNESS = 200  # mm
    DEFAULT_UNIT_SCALE = None  # Auto-detect

    # Imperial rebar conversion table (ASTM A615 standard)
    # Maps bar number to diameter in millimeters
    IMPERIAL_REBAR_MM = {
        3: 9.5,    # #3 = 3/8" = 9.5mm
        4: 12.7,   # #4 = 1/2" = 12.7mm
        5: 15.9,   # #5 = 5/8" = 15.9mm
        6: 19.1,   # #6 = 3/4" = 19.1mm
        7: 22.2,   # #7 = 7/8" = 22.2mm
        8: 25.4,   # #8 = 1" = 25.4mm
        9: 28.7,   # #9 = 1-1/8" = 28.7mm
        10: 32.3,  # #10 = 1-1/4" = 32.3mm
        11: 35.8,  # #11 = 1-3/8" = 35.8mm
        14: 43.0,  # #14 = 1-3/4" = 43.0mm
        18: 57.3,  # #18 = 2-1/4" = 57.3mm
    }

    # Element-specific concrete thickness defaults (in meters)
    CONCRETE_THICKNESS_BY_TYPE = {
        'slab': 0.15,       # 150mm typical slab
        'wall': 0.20,       # 200mm typical wall
        'foundation': 0.45, # 450mm typical foundation
        'footing': 0.50,    # 500mm typical footing
        'raft': 0.60,       # 600mm raft foundation
        'beam': 0.50,       # 500mm beam depth
        'pile': 0.60,       # 600mm pile cap
        'column': 0.40,     # 400mm column depth (for rectangular)
        'default': 0.20     # Fallback
    }

    # Storey heights for column volume calculation (in meters)
    STOREY_HEIGHTS = {
        'basement': 3.5,
        'bsmt': 3.5,
        'ground': 4.0,
        'gf': 4.0,
        'g': 4.0,
        '1f': 3.0,
        '2f': 3.0,
        '3f': 3.0,
        'typical': 3.0,
        'roof': 3.5,
        'default': 3.2
    }

    # Rebar length bounds for line reclassification validation (in meters)
    MIN_REBAR_LENGTH_M = 0.3   # 300mm minimum
    MAX_REBAR_LENGTH_M = 15.0  # 15m maximum (standard bar length ~12m)

    # Per-element-type steel uplift factors (gross ordered weight / net geometric weight)
    # These account for laps/splices, bends/hooks, chairs, rolling margin, waste
    DEFAULT_UPLIFT_FACTORS_BY_ELEMENT = {
        'slab': 0.195,        # 19.5% — flat slabs have fewer laps, less waste
        'wall': 0.22,         # 22%
        'beam': 0.27,         # 27% — beams have stirrups, hooks, multiple laps
        'column': 0.30,       # 30% — columns: ties, hooks, high lap frequency
        'col': 0.30,          # alias
        'foundation': 0.22,   # 22%
        'footing': 0.22,      # alias
        'raft': 0.22,         # alias
        'pile': 0.22,         # alias
        'default': 0.25,      # 25% flat for unmatched element types
    }
    
    # Material detection keywords - expanded for better coverage
    DEFAULT_CONCRETE_KEYWORDS = [
        'conc', 'concrete', 'slab', 'wall', 'foundation', 
        'footing', 'column_conc', 'beam_conc', 'col', 'beam',
        'structural', 'struc', 's-conc', 'c-conc'
    ]
    
    DEFAULT_STEEL_KEYWORDS = [
        'steel', 'rebar', 'reinf', 'reinforcement', 
        'rebar_main', 'rebar_dist', 'steel_bar', 's-steel',
        's-rebar', 's-reinf', 'bar', 'rebar_s', 'rebar_m',
        'main_bar', 'dist_bar', 'stirrup', 'tie'
    ]
    
    # Entity filtering - DISABLED by default to capture all entities
    MIN_LINE_LENGTH_MM = 1    # Minimum 1mm (effectively disabled)
    MAX_LINE_LENGTH_M = 10000 # Maximum 10km (effectively disabled)
    MIN_POLYLINE_AREA_M2 = 0.000001  # Minimum 1 mm² (effectively disabled)
    
    def __init__(self):
        """Initialize with default values"""
        self.steel_density = self.DEFAULT_STEEL_DENSITY
        self.concrete_density = self.DEFAULT_CONCRETE_DENSITY
        self.rebar_diameter = self.DEFAULT_REBAR_DIAMETER
        self.concrete_thickness = self.DEFAULT_CONCRETE_THICKNESS
        self.unit_scale = self.DEFAULT_UNIT_SCALE
        
        self.concrete_keywords = self.DEFAULT_CONCRETE_KEYWORDS.copy()
        self.steel_keywords = self.DEFAULT_STEEL_KEYWORDS.copy()
        self.uplift_factors_by_element = dict(self.DEFAULT_UPLIFT_FACTORS_BY_ELEMENT)
        
        self.min_line_length = self.MIN_LINE_LENGTH_MM
        self.max_line_length = self.MAX_LINE_LENGTH_M
        self.min_polyline_area = self.MIN_POLYLINE_AREA_M2
        
        # Layer exclusion patterns (expanded for better coverage)
        self.excluded_layers = [
            'defpoints', '0', 'annotation', 'dim', 'dimension',
            'text', 'label', 'grid', 'centerline', 'cl',
            'formwork', 'shutter', 'fwk', 'shuttering',
            'axis', 'center', 'outline', 'boundary', 'edge',
            'border', 'title', 'legend', 'viewport', 'xref'
        ]

        # Layer keywords that should NOT be reclassified as steel
        self.non_rebar_layer_keywords = [
            'grid', 'axis', 'center', 'outline', 'boundary',
            'edge', 'section', 'cut', 'elevation', 'plan'
        ]
    
    def load_from_file(self, config_path: str) -> None:
        """Load configuration from JSON file"""
        path = Path(config_path)
        if not path.exists():
            raise FileNotFoundError(f"Config file not found: {config_path}")
        
        with open(path, 'r') as f:
            data = json.load(f)
        
        # Update attributes from JSON
        for key, value in data.items():
            if hasattr(self, key):
                setattr(self, key, value)
    
    def save_to_file(self, config_path: str) -> None:
        """Save current configuration to JSON file"""
        with open(config_path, 'w') as f:
            json.dump(self.to_dict(), f, indent=2)
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert configuration to dictionary"""
        return {
            'steel_density': self.steel_density,
            'concrete_density': self.concrete_density,
            'rebar_diameter': self.rebar_diameter,
            'concrete_thickness': self.concrete_thickness,
            'unit_scale': self.unit_scale,
            'concrete_keywords': self.concrete_keywords,
            'steel_keywords': self.steel_keywords,
            'min_line_length_mm': self.min_line_length,
            'max_line_length_m': self.max_line_length,
            'min_polyline_area_m2': self.min_polyline_area,
            'excluded_layers': self.excluded_layers,
            'non_rebar_layer_keywords': self.non_rebar_layer_keywords,
            'imperial_rebar_mm': self.IMPERIAL_REBAR_MM,
            'concrete_thickness_by_type': self.CONCRETE_THICKNESS_BY_TYPE,
            'storey_heights': self.STOREY_HEIGHTS,
            'min_rebar_length_m': self.MIN_REBAR_LENGTH_M,
            'max_rebar_length_m': self.MAX_REBAR_LENGTH_M,
            'uplift_factors_by_element': self.uplift_factors_by_element,
        }
    
    def get_rebar_weight_per_meter(self) -> float:
        """Calculate weight per meter for rebar based on diameter"""
        # Weight (kg/m) = (π * d² / 4) * density / 1000
        # where d is diameter in mm, density in kg/m³
        import math
        radius_m = (self.rebar_diameter / 2) / 1000  # Convert mm to m
        area_m2 = math.pi * radius_m * radius_m
        return area_m2 * self.steel_density
    
    def get_concrete_thickness_m(self) -> float:
        """Get concrete thickness in meters"""
        return self.concrete_thickness / 1000  # Convert mm to m


def create_default_config(output_path: str = "config_default.json"):
    """Create a default configuration file"""
    config = Config()
    config.save_to_file(output_path)
    print(f"Default configuration saved to: {output_path}")


if __name__ == "__main__":
    create_default_config()
