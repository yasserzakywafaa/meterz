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
from typing import Dict, List, Any
from pathlib import Path

# Add local conda environment to PATH for dwg2dxf
CONDA_BIN = os.path.expanduser('~/miniconda3/envs/dwg_env/bin')
if os.path.exists(CONDA_BIN):
    os.environ['PATH'] = f"{CONDA_BIN}:{os.environ.get('PATH', '')}"

class DWGQuantityExtractor:
    """Extract quantities from DWG/DXF files for QTO"""
    
    # Layer naming conventions for automatic material detection
    CONCRETE_KEYWORDS = ['conc', 'concrete', 'slab', 'wall', 'foundation', 'footing']
    STEEL_KEYWORDS = ['steel', 'rebar', 'reinf', 'beam', 'column', 'stl']
    
    def __init__(self, file_path: str):
        self.file_path = file_path
        self.original_file_path = file_path
        self.doc = None
        self.is_converted = False
        self.quantities = {
            'concrete': {
                'volume_m3': 0,
                'area_m2': 0,
                'elements': []
            },
            'steel': {
                'length_m': 0,
                'weight_kg': 0,
                'elements': []
            },
            'metadata': {
                'layers': [],
                'blocks': [],
                'total_entities': 0
            }
        }
    
    def check_dwg2dxf_available(self) -> bool:
        """Check if dwg2dxf conversion tool is available"""
        return shutil.which('dwg2dxf') is not None
    
    def convert_dwg_to_dxf(self, dwg_path: str) -> str:
        """
        Automatically convert DWG to DXF using dwg2dxf
        Returns path to DXF file
        """
        dwg_path = Path(dwg_path)
        dxf_path = dwg_path.with_suffix('.dxf')
        
        print(f"🔄 Converting DWG to DXF format...")
        
        try:
            result = subprocess.run(
                ['dwg2dxf', '-o', str(dxf_path), str(dwg_path)],
                capture_output=True,
                text=True,
                timeout=60
            )
            
            if result.returncode == 0 and dxf_path.exists():
                print(f"✓ Conversion successful")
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
                print(f"✓ Successfully loaded: {self.file_path}")
                return True
            except Exception as load_error:
                error_msg = str(load_error)
                
                # Check if it's a DWG file that likely needs conversion
                # ezdxf cannot read binary DWG files, so any error reading a .dwg is likely due to format
                if self.file_path.lower().endswith('.dwg'):
                    print(f"! Binary DWG format detected")
                    
                    # Check if conversion tool is available
                    if not self.check_dwg2dxf_available():
                        print(f"\n{'='*60}")
                        print("ERROR: dwg2dxf converter not found!")
                        print("REQUIRED_TOOL_MISSING: libredwg")
                        print("="*60)
                        print("\nAutomatic DWG conversion requires LibreDWG.")
                        print("\nInstall instructions:")
                        print("\nmacOS:")
                        print("  brew install libredwg")
                        print("\nUbuntu/Debian:")
                        print("  sudo apt-get install libredwg-dev")
                        print("\nFedora/RHEL:")
                        print("  sudo dnf install libredwg")
                        print("\nWindows:")
                        print("  Use WSL or download from:")
                        print("  https://github.com/LibreDWG/libredwg/releases")
                        print(f"\n{'='*60}\n")
                        return False
                    
                    # Try to convert DWG to DXF
                    try:
                        dxf_path = self.convert_dwg_to_dxf(self.file_path)
                        self.file_path = dxf_path
                        
                        # Try loading the converted DXF
                        self.doc = ezdxf.readfile(self.file_path)
                        print(f"✓ Successfully loaded converted file")
                        return True
                        
                    except Exception as convert_error:
                        print(f"✗ Conversion failed: {convert_error}")
                        return False
                
                # If it's not a DWG conversion issue, try recovery mode
                print(f"! Attempting recovery mode for: {self.file_path}")
                try:
                    self.doc, auditor = recover.readfile(self.file_path)
                    if auditor.has_errors:
                        print(f"⚠ File has errors but recovered")
                    return True
                except Exception as recover_error:
                    print(f"✗ Recovery mode failed: {recover_error}")
                    raise load_error
                    
        except Exception as e:
            error_msg = str(e)
            print(f"\n✗ Error loading file: {error_msg}")
            print(f"\n{'='*60}")
            print("TROUBLESHOOTING:")
            print("="*60)
            print("\nThe file could not be loaded. Possible reasons:")
            print("1. File is corrupted")
            print("2. Unsupported DWG version")
            print("3. File contains custom objects/proxies")
            print("\nFor best results, try:")
            print("- Ensure LibreDWG is installed for automatic DWG conversion")
            print("- Use DXF format instead of DWG")
            print("- Export from AutoCAD as 'AutoCAD 2013 DXF'")
            print(f"{'='*60}\n")
            return False
    
    def detect_material_from_layer(self, layer_name: str) -> str:
        """Detect material type from layer name"""
        layer_lower = layer_name.lower()
        
        for keyword in self.CONCRETE_KEYWORDS:
            if keyword in layer_lower:
                return 'concrete'
        
        for keyword in self.STEEL_KEYWORDS:
            if keyword in layer_lower:
                return 'steel'
        
        return 'unknown'
    
    def calculate_polyline_area(self, polyline) -> float:
        """Calculate area of a closed polyline (for slabs, walls)"""
        try:
            if not polyline.is_closed:
                return 0
            
            # Get vertices
            vertices = list(polyline.vertices())
            if len(vertices) < 3:
                return 0
            
            # Shoelace formula for polygon area
            area = 0
            for i in range(len(vertices)):
                j = (i + 1) % len(vertices)
                area += vertices[i][0] * vertices[j][1]
                area -= vertices[j][0] * vertices[i][1]
            
            return abs(area) / 2.0
        except:
            return 0
    
    def calculate_line_length(self, line) -> float:
        """Calculate length of a line entity"""
        try:
            start = line.dxf.start
            end = line.dxf.end
            dx = end[0] - start[0]
            dy = end[1] - start[1]
            dz = end[2] - start[2] if len(end) > 2 and len(start) > 2 else 0
            return (dx**2 + dy**2 + dz**2) ** 0.5
        except:
            return 0
    
    def calculate_circle_area(self, circle) -> float:
        """Calculate area of a circle (for columns)"""
        try:
            radius = circle.dxf.radius
            return 3.14159 * radius * radius
        except:
            return 0
    
    def extract_entities(self):
        """Extract all entities and calculate quantities"""
        if not self.doc:
            return
        
        msp = self.doc.modelspace()
        
        # Get metadata
        self.quantities['metadata']['layers'] = [layer.dxf.name for layer in self.doc.layers]
        self.quantities['metadata']['blocks'] = [block.name for block in self.doc.blocks]
        
        entity_count = 0
        
        # Iterate through all entities
        for entity in msp:
            entity_count += 1
            layer_name = entity.dxf.layer if hasattr(entity.dxf, 'layer') else 'unknown'
            material = self.detect_material_from_layer(layer_name)
            
            entity_data = {
                'type': entity.dxftype(),
                'layer': layer_name,
                'material': material
            }
            
            # Process different entity types
            if entity.dxftype() == 'LWPOLYLINE':
                area = self.calculate_polyline_area(entity)
                if area > 0:
                    entity_data['area_m2'] = area
                    
                    if material == 'concrete':
                        # Assume default thickness for walls/slabs (can be enhanced)
                        default_thickness = 0.2  # 200mm
                        volume = area * default_thickness
                        entity_data['volume_m3'] = volume
                        self.quantities['concrete']['volume_m3'] += volume
                        self.quantities['concrete']['area_m2'] += area
                        self.quantities['concrete']['elements'].append(entity_data)
            
            elif entity.dxftype() == 'LINE':
                length = self.calculate_line_length(entity)
                if length > 0:
                    entity_data['length_m'] = length
                    
                    if material == 'steel':
                        # Assume standard rebar weight (can be enhanced with diameter detection)
                        default_weight_per_m = 0.888  # kg/m for 12mm rebar
                        weight = length * default_weight_per_m
                        entity_data['weight_kg'] = weight
                        self.quantities['steel']['length_m'] += length
                        self.quantities['steel']['weight_kg'] += weight
                        self.quantities['steel']['elements'].append(entity_data)
            
            elif entity.dxftype() == 'CIRCLE':
                area = self.calculate_circle_area(entity)
                if area > 0:
                    entity_data['area_m2'] = area
                    
                    if material == 'concrete':
                        # Assume column height (can be enhanced)
                        default_height = 3.0  # 3m floor height
                        volume = area * default_height
                        entity_data['volume_m3'] = volume
                        self.quantities['concrete']['volume_m3'] += volume
                        self.quantities['concrete']['elements'].append(entity_data)
            
            elif entity.dxftype() == '3DSOLID':
                # For 3D solids, we would need additional processing
                entity_data['note'] = '3D solid detected - volume calculation requires additional processing'
                if material == 'concrete':
                    self.quantities['concrete']['elements'].append(entity_data)
                elif material == 'steel':
                    self.quantities['steel']['elements'].append(entity_data)
        
        self.quantities['metadata']['total_entities'] = entity_count
    
    def generate_report(self) -> Dict[str, Any]:
        """Generate QTO report"""
        
        # Calculate concrete weight (typical density: 2400 kg/m3)
        concrete_density = 2400
        concrete_weight_kg = self.quantities['concrete']['volume_m3'] * concrete_density
        
        report = {
            'file': Path(self.file_path).name,
            'summary': {
                'concrete': {
                    'volume_m3': round(self.quantities['concrete']['volume_m3'], 2),
                    'weight_tonnes': round(concrete_weight_kg / 1000, 2),
                    'area_m2': round(self.quantities['concrete']['area_m2'], 2),
                    'element_count': len(self.quantities['concrete']['elements'])
                },
                'steel': {
                    'length_m': round(self.quantities['steel']['length_m'], 2),
                    'weight_kg': round(self.quantities['steel']['weight_kg'], 2),
                    'weight_tonnes': round(self.quantities['steel']['weight_kg'] / 1000, 2),
                    'element_count': len(self.quantities['steel']['elements'])
                }
            },
            'metadata': self.quantities['metadata'],
            'details': {
                'concrete_elements': self.quantities['concrete']['elements'][:10],  # First 10
                'steel_elements': self.quantities['steel']['elements'][:10]  # First 10
            },
            'notes': [
                'This is an automated initial estimate',
                'Concrete thickness assumed at 200mm for 2D elements',
                'Steel rebar weight based on 12mm diameter',
                'Column height assumed at 3.0m',
                'Manual verification recommended for accurate BOQ'
            ]
        }
        
        return report


def main():
    """Main execution"""
    if len(sys.argv) < 2:
        print("Usage: python dwg_parser.py <path-to-dwg-or-dxf-file>")
        sys.exit(1)
    
    file_path = sys.argv[1]
    
    if not Path(file_path).exists():
        print(f"Error: File not found: {file_path}")
        sys.exit(1)
    
    print("\n" + "="*60)
    print("DWG/DXF Quantity Takeoff (QTO) Parser")
    print("="*60 + "\n")
    
    # Initialize extractor
    extractor = DWGQuantityExtractor(file_path)
    
    # Load file
    if not extractor.load_file():
        sys.exit(1)
    
    # Extract entities and calculate quantities
    print("\n⚙ Extracting entities and calculating quantities...")
    extractor.extract_entities()
    
    # Generate report
    print("📊 Generating QTO report...")
    report = extractor.generate_report()
    
    # Print summary
    print("\n" + "="*60)
    print("QUANTITY TAKEOFF SUMMARY")
    print("="*60)
    print(f"\n📄 File: {report['file']}")
    print(f"\n🏗️  CONCRETE:")
    print(f"   Volume:  {report['summary']['concrete']['volume_m3']} m³")
    print(f"   Weight:  {report['summary']['concrete']['weight_tonnes']} tonnes")
    print(f"   Area:    {report['summary']['concrete']['area_m2']} m²")
    print(f"   Elements: {report['summary']['concrete']['element_count']}")
    
    print(f"\n🔩 STEEL:")
    print(f"   Length:  {report['summary']['steel']['length_m']} m")
    print(f"   Weight:  {report['summary']['steel']['weight_tonnes']} tonnes")
    print(f"   Elements: {report['summary']['steel']['element_count']}")
    
    print(f"\n📋 Metadata:")
    print(f"   Layers:  {len(report['metadata']['layers'])}")
    print(f"   Blocks:  {len(report['metadata']['blocks'])}")
    print(f"   Total Entities: {report['metadata']['total_entities']}")
    
    # Save JSON output
    output_file = Path(file_path).with_name(Path(file_path).stem + '_qto.json')
    with open(output_file, 'w') as f:
        json.dump(report, f, indent=2)
    
    print(f"\n💾 Full report saved to: {output_file}")
    print("\n" + "="*60 + "\n")


if __name__ == "__main__":
    main()
