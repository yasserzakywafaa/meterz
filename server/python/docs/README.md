# Meterz DWG QTO Module

This module provides automated extraction of Steel and Concrete quantities from DWG/DXF files for the Meterz application. It operates as a standalone Python application invoked by the Node.js server.

## 🌟 Features

- **Automatic Unit Detection**: Smartly detects drawing units (mm, cm, m, inches, feet) with confidence scoring and converts to meters.
- **Smart Material Detection**: Identifies steel and concrete elements based on configurable layer naming conventions.
- **Imperial Rebar Support**: Automatically converts US rebar sizes (#3-#18) to metric diameters (ASTM A615 standard).
- **Dynamic Concrete Thickness**: Extracts thickness from layer names (e.g., "SLAB-150") or uses element-specific defaults.
- **Storey Height Detection**: Determines column heights from floor indicators (GF, 1F, BASEMENT, etc.).
- **Entity Filtering**: Automatically excludes annotations, dimensions, formwork, and construction lines.
- **Block Support**: Handles block insertions with non-uniform scaling support.
- **Text Mining**: Extracts rebar counts from annotations (e.g., "20-T16", "T12@200").
- **Dual Output Tracking**: Separates geometry-derived and text-derived steel quantities for transparency.
- **Dual Mode**: Works as a CLI tool or an integrated server module.

## 📂 Structure

The module is integrated into the Meterz Server structure:

- **Python Parser**: `server/python/dwg_parser/`
  - `main.py`: CLI entry point.
  - `dwg_parser.py`: Core logic using `ezdxf`.
  - `dwg_utils.py`: Helper utilities.
  - `config.py`: Configuration defaults and layer keywords.
  - `utils/logger.py`: Logging utilities.
  - `utils/validators.py`: Input validation.
- **Python Dependencies**: `server/python/requirements.txt`
- **Node.js Integration**: `server/src/services/QtoService.ts`
  - Handles file uploads.
  - Spawns the Python process.
  - Parses the JSON output.

## 🚀 Setup & Installation

The Python environment is managed as part of the Meterz Server setup.

### 1. Prerequisites

- **Python 3.11+** installed on your system.
- **Node.js 22.23.4+** (for the server).
- **LibreDWG** (for DWG support).

### 2. Install Dependencies

In the `server` directory:

```bash
# Install Node.js dependencies
yarn install

# Install Python dependencies
pip3 install -r python/requirements.txt
```

### 3. Install LibreDWG (Required for .dwg files)

- **macOS**: `brew install libredwg`
- **Ubuntu/Debian**: `sudo apt-get install libredwg-dev`
- **Fedora/RHEL**: `sudo dnf install libredwg`

*Note: In production (Docker), these are handled automatically.*

## 🐳 Docker Support

The `server/Dockerfile` is configured to build the Meterz Server with full Python support.

```bash
# Build the image from server directory
docker build -t meterz-server .
```

It uses a multi-stage build to ensure both Node.js and Python environments are correctly set up.

## 🎮 Usage

### API Usage (Integrated)

The QTO functionality is exposed via the Meterz API.

1.  **Start the Server**:
    ```bash
    npm run start:watch
    ```

2.  **Upload files**:
    POST to `/api/v1/qto/bulk-upload` with `dwgFiles` (multipart/form-data, one or more DWG/DXF files). Or POST to `/api/v1/qto/process-zip` with `zipFile` for a ZIP archive.

### CLI Usage (Standalone)

You can run the parser directly for testing or batch processing:

```bash
cd server/python/dwg_parser

# Process a DWG file
python main.py drawing.dwg

# Process with verbose output
python main.py drawing.dwg -v

# Force unit scale (e.g., if drawing is in millimeters)
python main.py drawing.dwg --unit-scale 0.001
```

## ⚙️ Configuration

The parser uses a `config.py` file (or defaults) to customize behavior.

### Key Configuration Options

| Option | Description | Default |
| :--- | :--- | :--- |
| `steel_density` | Steel density in kg/m³ | 7850 |
| `concrete_density` | Concrete density in kg/m³ | 2400 |
| `rebar_diameter` | Default rebar diameter in mm | 12 |
| `concrete_keywords` | Layer keywords for concrete | `["conc", "concrete", ...]` |
| `steel_keywords` | Layer keywords for steel | `["steel", "rebar", ...]` |
| `IMPERIAL_REBAR_MM` | US rebar size conversion (#3-#18) | `{3: 9.5, 4: 12.7, ...}` |
| `CONCRETE_THICKNESS_BY_TYPE` | Element-specific thickness defaults | `{slab: 0.15, wall: 0.20, ...}` |
| `STOREY_HEIGHTS` | Floor-specific column heights | `{basement: 3.5, ground: 4.0, ...}` |
| `MIN_REBAR_LENGTH_M` | Min length for line→steel reclassification | 0.3m |
| `MAX_REBAR_LENGTH_M` | Max length for line→steel reclassification | 15.0m |

### Concrete Thickness Extraction

The parser extracts thickness from layer names or uses element-specific defaults:

| Pattern | Example | Thickness |
| :--- | :--- | :--- |
| Layer suffix | `SLAB-150`, `WALL_200` | Extracted (150mm, 200mm) |
| Element type | `FOUNDATION`, `FOOTING` | Default (450mm, 500mm) |
| Slab | `CONC-SLAB` | 150mm |
| Wall | `CONC-WALL` | 200mm |
| Beam | `S-BEAM` | 500mm |

### Imperial Rebar Support

US rebar sizes are automatically converted to metric:

| Imperial | Metric (mm) | Imperial | Metric (mm) |
| :--- | :--- | :--- | :--- |
| #3 | 9.5 | #8 | 25.4 |
| #4 | 12.7 | #9 | 28.7 |
| #5 | 15.9 | #10 | 32.3 |
| #6 | 19.1 | #11 | 35.8 |
| #7 | 22.2 | #14 | 43.0 |

### Layer Naming Conventions

For best results, use standard layer naming:
- **Concrete**: `CONC-SLAB`, `CONC-WALL`, `FOUNDATION`, `COLUMN_CONC`, `SLAB-150`
- **Steel**: `REBAR-MAIN`, `REBAR-DIST`, `STEEL-BEAM`, `#4-BARS`, `T16-MAIN`
- **Excluded**: `DEFPOINTS`, `ANNOTATION`, `DIM`, `GRID`, `FORMWORK`, `AXIS`

### Unit Detection Confidence

The parser reports confidence levels for unit detection:
- **High**: Units explicitly set in DWG header ($INSUNITS)
- **Medium**: Strong heuristic match (large coordinates + typical entity lengths)
- **Low**: Weak heuristic - manual verification recommended

## 🛠️ Development

- The Python script expects a file path as the first argument.
- It outputs a JSON file (`_qto.json`) in the same directory.
- `QtoService` reads this JSON and transforms it for the frontend.

## 📄 License

MIT License
