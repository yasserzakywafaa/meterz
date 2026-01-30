#!/usr/bin/env python3
"""
Validation utilities for DWG QTO Application
"""

from pathlib import Path
from typing import Union


SUPPORTED_EXTENSIONS = {'.dwg', '.dxf', '.DWG', '.DXF'}


def validate_file(file_path: Union[str, Path]) -> bool:
    """
    Validate input file exists and has supported extension
    
    Args:
        file_path: Path to input file
    
    Returns:
        True if valid, False otherwise
    """
    path = Path(file_path)
    
    if not path.exists():
        print(f"Error: File does not exist: {file_path}")
        return False
    
    if not path.is_file():
        print(f"Error: Path is not a file: {file_path}")
        return False
    
    if path.suffix not in SUPPORTED_EXTENSIONS:
        print(f"Error: Unsupported file format: {path.suffix}")
        print(f"Supported formats: {', '.join(SUPPORTED_EXTENSIONS)}")
        return False
    
    return True


def validate_output_path(file_path: Union[str, Path]) -> bool:
    """
    Validate output path is writable
    
    Args:
        file_path: Path to output file
    
    Returns:
        True if valid, False otherwise
    """
    path = Path(file_path)
    
    # Check if parent directory exists and is writable
    parent = path.parent
    if not parent.exists():
        try:
            parent.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            print(f"Error: Cannot create output directory: {e}")
            return False
    
    if not parent.is_dir():
        print(f"Error: Output path parent is not a directory: {parent}")
        return False
    
    # Check if file already exists
    if path.exists():
        print(f"Warning: Output file will be overwritten: {file_path}")
    
    return True


def validate_unit_scale(scale: float) -> bool:
    """
    Validate unit scale is reasonable
    
    Args:
        scale: Unit scale factor
    
    Returns:
        True if valid, False otherwise
    """
    if scale is None:
        return True
    
    if scale <= 0:
        print(f"Error: Unit scale must be positive: {scale}")
        return False
    
    # Reasonable range check (1e-6 to 1e6)
    if scale < 1e-6 or scale > 1e6:
        print(f"Warning: Unit scale seems unusual: {scale}")
    
    return True
