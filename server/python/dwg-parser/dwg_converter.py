#!/usr/bin/env python3
"""
Automatic DWG to DXF converter
Uses dwg2dxf command-line tool from LibreDWG
"""

import subprocess
import os
import sys
from pathlib import Path


def check_dwg2dxf_installed():
    """Check if dwg2dxf is installed"""
    try:
        result = subprocess.run(['dwg2dxf', '--version'], 
                              capture_output=True, 
                              text=True, 
                              timeout=5)
        return result.returncode == 0
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


def convert_dwg_to_dxf(dwg_path, output_path=None):
    """
    Convert DWG to DXF using dwg2dxf
    
    Args:
        dwg_path: Path to input DWG file
        output_path: Optional output DXF path (default: same name with .dxf)
    
    Returns:
        Path to converted DXF file or None if failed
    """
    dwg_path = Path(dwg_path)
    
    if not dwg_path.exists():
        print(f"Error: DWG file not found: {dwg_path}")
        return None
    
    # Default output path
    if output_path is None:
        output_path = dwg_path.with_suffix('.dxf')
    else:
        output_path = Path(output_path)
    
    print(f"Converting {dwg_path.name} to DXF...")
    
    try:
        # Use dwg2dxf to convert
        result = subprocess.run(
            ['dwg2dxf', '-o', str(output_path), str(dwg_path)],
            capture_output=True,
            text=True,
            timeout=30
        )
        
        if result.returncode == 0 and output_path.exists():
            print(f"✓ Conversion successful: {output_path}")
            return str(output_path)
        else:
            print(f"✗ Conversion failed: {result.stderr}")
            return None
            
    except subprocess.TimeoutExpired:
        print("✗ Conversion timed out")
        return None
    except Exception as e:
        print(f"✗ Conversion error: {e}")
        return None


def install_instructions():
    """Print installation instructions for dwg2dxf"""
    print("\n" + "="*60)
    print("LibreDWG (dwg2dxf) is not installed!")
    print("="*60)
    print("\nInstallation instructions:\n")
    
    print("macOS (using Homebrew):")
    print("  brew install libredwg")
    
    print("\nUbuntu/Debian:")
    print("  sudo apt-get install libredwg-dev")
    
    print("\nFedora/RHEL:")
    print("  sudo dnf install libredwg")
    
    print("\nWindows:")
    print("  Download from: https://github.com/LibreDWG/libredwg/releases")
    print("  Or use WSL with Ubuntu instructions")
    
    print("\n" + "="*60 + "\n")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python dwg_converter.py <input.dwg> [output.dxf]")
        sys.exit(1)
    
    dwg_file = sys.argv[1]
    output_file = sys.argv[2] if len(sys.argv) > 2 else None
    
    if not check_dwg2dxf_installed():
        install_instructions()
        sys.exit(1)
    
    result = convert_dwg_to_dxf(dwg_file, output_file)
    
    if result:
        print(f"\nDXF file ready: {result}")
        sys.exit(0)
    else:
        sys.exit(1)
