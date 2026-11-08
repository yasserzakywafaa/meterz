#!/usr/bin/env python3
"""
DWG/DXF Quantity Takeoff (QTO) Application
Standalone application for extracting steel and concrete quantities from CAD files
"""

import os
import sys
import json
import logging
import argparse
from pathlib import Path
from typing import Optional

from dwg_parser import DWGQuantityExtractor
from config import Config
from utils.logger import setup_logger
from utils.validators import validate_file, validate_output_path


def parse_arguments():
    """Parse command line arguments"""
    parser = argparse.ArgumentParser(
        description='DWG/DXF Quantity Takeoff (QTO) Application',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  %(prog)s drawing.dwg
  %(prog)s drawing.dxf -o output.json
  %(prog)s drawing.dwg --config custom_config.json -v
  %(prog)s drawing.dwg --steel-density 7850 --concrete-density 2400
        """
    )
    
    parser.add_argument(
        'input_file',
        help='Path to DWG or DXF file'
    )
    
    parser.add_argument(
        '-o', '--output',
        help='Output JSON file path (default: <input>_qto.json)'
    )
    
    parser.add_argument(
        '-c', '--config',
        help='Path to configuration JSON file'
    )
    
    parser.add_argument(
        '-v', '--verbose',
        action='store_true',
        help='Enable verbose output'
    )
    
    parser.add_argument(
        '--steel-density',
        type=float,
        default=7850,
        help='Steel density in kg/m³ (default: 7850)'
    )
    
    parser.add_argument(
        '--concrete-density',
        type=float,
        default=2400,
        help='Concrete density in kg/m³ (default: 2400)'
    )
    
    parser.add_argument(
        '--rebar-diameter',
        type=float,
        default=12,
        help='Default rebar diameter in mm (default: 12)'
    )
    
    parser.add_argument(
        '--concrete-thickness',
        type=float,
        default=200,
        help='Default concrete thickness in mm (default: 200)'
    )
    
    parser.add_argument(
        '--unit-scale',
        type=float,
        help='Force unit scale (e.g., 0.001 for mm to m conversion)'
    )
    
    parser.add_argument(
        '--layers-only',
        action='store_true',
        help='Fast pre-scan mode: return layer info only, no quantity calculation'
    )

    parser.add_argument(
        '--layer-map',
        type=str,
        default=None,
        help='JSON string mapping layer names to material overrides, e.g. \'{"SLAB-GF":{"material":"concrete","thicknessMm":200}}\''
    )

    parser.add_argument(
        '--thickness-map',
        type=str,
        default=None,
        help='JSON string mapping layer names to thickness in mm, e.g. \'{"SLAB-GF":200}\''
    )

    parser.add_argument(
        '--diameter-map',
        type=str,
        default=None,
        help='JSON string mapping layer names to rebar diameter in mm, e.g. \'{"REBAR-MAIN":16}\''
    )

    parser.add_argument(
        '--uplift-map',
        type=str,
        default=None,
        help='JSON string mapping element types to uplift factors, e.g. \'{"slab":0.195,"beam":0.27}\''
    )

    parser.add_argument(
        '--text-mining',
        action='store_true',
        default=False,
        help='Enable text mining for rebar annotations (opt-in; results are not auto-added to totals)'
    )

    parser.add_argument(
        '--version',
        action='version',
        version='%(prog)s 2.0.0'
    )

    return parser.parse_args()


def _parse_json_arg(value: Optional[str], arg_name: str) -> dict:
    """Parse a JSON string CLI argument, returning empty dict on error."""
    if not value:
        return {}
    try:
        parsed = json.loads(value)
        if not isinstance(parsed, dict):
            print(f"Warning: {arg_name} must be a JSON object, ignoring.", flush=True)
            return {}
        return parsed
    except json.JSONDecodeError as e:
        print(f"Warning: could not parse {arg_name}: {e}", flush=True)
        return {}


def main():
    """Main application entry point"""
    args = parse_arguments()

    # Setup logging
    log_level = logging.DEBUG if args.verbose else logging.INFO
    logger = setup_logger(log_level)

    logger.info("=" * 60)
    logger.info("DWG/DXF Quantity Takeoff (QTO) Application v2.0")
    logger.info("=" * 60)

    # Validate input file
    input_path = Path(args.input_file)
    if not validate_file(input_path):
        logger.error(f"Invalid input file: {input_path}")
        sys.exit(1)

    # Load configuration
    config = Config()
    if args.config:
        config.load_from_file(args.config)

    # Override config with CLI arguments
    config.steel_density = args.steel_density
    config.concrete_density = args.concrete_density
    config.rebar_diameter = args.rebar_diameter
    config.concrete_thickness = args.concrete_thickness
    if args.unit_scale:
        config.unit_scale = args.unit_scale

    # Parse override maps
    layer_material_override = _parse_json_arg(args.layer_map, '--layer-map')
    thickness_overrides = _parse_json_arg(args.thickness_map, '--thickness-map')
    diameter_overrides = _parse_json_arg(args.diameter_map, '--diameter-map')
    uplift_overrides = _parse_json_arg(args.uplift_map, '--uplift-map')
    enable_text_mining = bool(args.text_mining)

    logger.info(f"Input file: {input_path}")
    logger.info(f"Layers-only mode: {args.layers_only}")
    logger.info(f"User layer overrides: {len(layer_material_override)} entries")
    logger.info(f"Text mining: {enable_text_mining}")

    # Initialize extractor with configuration and overrides
    try:
        extractor = DWGQuantityExtractor(
            str(input_path),
            config=config,
            layer_material_override=layer_material_override,
            thickness_overrides=thickness_overrides,
            diameter_overrides=diameter_overrides,
            uplift_overrides=uplift_overrides,
            enable_text_mining=enable_text_mining,
        )

        # Load file
        logger.info("Loading file...")
        if not extractor.load_file():
            logger.error("Failed to load file")
            sys.exit(1)

        # ── Layers-only (pre-scan) mode ──────────────────────────────────────
        if args.layers_only:
            layers = extractor.extract_layers_only()
            result = {"layers_only": True, "layers": layers, "file": str(input_path.name)}
            print("QTO_JSON_START", flush=True)
            print(json.dumps(result), flush=True)
            print("QTO_JSON_END", flush=True)
            return

        # ── Full extraction mode ──────────────────────────────────────────────
        # Extract entities
        logger.info("Extracting entities and calculating quantities...")
        extractor.extract_entities()

        # Generate report
        logger.info("Generating QTO report...")
        report = extractor.generate_report()

        # Determine output path
        if args.output:
            output_path = Path(args.output)
        else:
            output_path = input_path.with_suffix('.qto.json')

        # Validate output path
        if not validate_output_path(output_path):
            logger.error(f"Invalid output path: {output_path}")
            sys.exit(1)

        # Save report
        with open(output_path, 'w') as f:
            json.dump(report, f, indent=2)

        logger.info(f"Report saved to: {output_path}")

        # Print summary
        print_summary(report)

        # Validate results
        warnings = validate_results(report)
        if warnings:
            logger.warning("Validation warnings:")
            for warning in warnings:
                logger.warning(f"  - {warning}")

        logger.info("Processing completed successfully")

    except Exception as e:
        logger.error(f"Processing failed: {e}", exc_info=args.verbose)
        sys.exit(1)


def print_summary(report: dict):
    """Print formatted summary to console"""
    print("\n" + "=" * 60)
    print("QUANTITY TAKEOFF SUMMARY")
    print("=" * 60)
    print(f"\n📄 File: {report['file']}")
    
    print(f"\n🏗️  CONCRETE:")
    print(f"   Volume:   {report['summary']['concrete']['volume_m3']} m³")
    print(f"   Weight:   {report['summary']['concrete']['weight_tonnes']} tonnes")
    print(f"   Area:     {report['summary']['concrete']['area_m2']} m²")
    print(f"   Elements: {report['summary']['concrete']['element_count']}")
    
    print(f"\n🔩 STEEL:")
    print(f"   Length:   {report['summary']['steel']['length_m']} m")
    print(f"   Weight:   {report['summary']['steel']['weight_tonnes']} tonnes")
    print(f"   Elements: {report['summary']['steel']['element_count']}")
    
    print(f"\n📋 Metadata:")
    print(f"   Layers:   {len(report['metadata']['layers'])}")
    print(f"   Blocks:   {len(report['metadata']['blocks'])}")
    print(f"   Total Entities: {report['metadata']['total_entities']}")
    print("=" * 60 + "\n")


def validate_results(report: dict) -> list:
    """Validate calculation results and return warnings"""
    warnings = []
    
    steel_weight = report['summary']['steel']['weight_tonnes']
    concrete_volume = report['summary']['concrete']['volume_m3']
    
    # Check for unrealistic steel quantities
    if steel_weight > 1000:
        warnings.append(f"Steel weight ({steel_weight} tonnes) seems unusually high. Check unit scale.")
    
    if steel_weight > 0 and concrete_volume > 0:
        # Typical steel ratio is 50-150 kg per m³ of concrete
        steel_ratio = (steel_weight * 1000) / concrete_volume
        if steel_ratio > 500:
            warnings.append(f"Steel-to-concrete ratio ({steel_ratio:.1f} kg/m³) is very high. Verify calculations.")
        elif steel_ratio < 10:
            warnings.append(f"Steel-to-concrete ratio ({steel_ratio:.1f} kg/m³) is very low. Verify calculations.")
    
    # Check for zero quantities
    if steel_weight == 0 and concrete_volume == 0:
        warnings.append("No steel or concrete detected. Check layer naming conventions.")
    
    return warnings


if __name__ == "__main__":
    main()
