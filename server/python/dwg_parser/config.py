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
        
        self.min_line_length = self.MIN_LINE_LENGTH_MM
        self.max_line_length = self.MAX_LINE_LENGTH_M
        self.min_polyline_area = self.MIN_POLYLINE_AREA_M2
        
        # Layer exclusion patterns
        self.excluded_layers = [
            'defpoints', '0', 'annotation', 'dim', 'dimension',
            'text', 'label', 'grid', 'centerline', 'cl'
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
            'excluded_layers': self.excluded_layers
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
