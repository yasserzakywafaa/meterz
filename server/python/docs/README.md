# Metriz DWG QTO Module

This module provides automated extraction of Steel and Concrete quantities from DWG/DXF files for the Metriz application. It operates as a standalone Python application invoked by the Node.js server.

## 🌟 Features

- **Automatic Unit Detection**: Smartly detects drawing units (mm, cm, m, inches, feet) and converts to meters.
- **Smart Material Detection**: Identifies steel and concrete elements based on configurable layer naming conventions.
- **Entity Filtering**: Automatically excludes annotations, dimensions, and construction lines.
- **Block Support**: Handles block insertions (commonly used for rebar representation).
- **Dual Mode**: Works as a CLI tool or an integrated server module.

## 📂 Structure

The module is integrated into the Metriz Server structure:

- **Python Parser**: `server/python/dwg-parser/`
  - `main.py`: CLI entry point.
  - `dwg_parser.py`: Core logic using `ezdxf`.
  - `requirements.txt`: Python dependencies.
- **Node.js Integration**: `server/src/services/QtoService.ts`
  - Handles file uploads.
  - Spawns the Python process.
  - Parses the JSON output.

## 🚀 Setup & Installation

The Python environment is managed as part of the Metriz Server setup.

### 1. Prerequisites

- **Python 3.11+** installed on your system.
- **Node.js 18+** (for the server).
- **LibreDWG** (for DWG support).

### 2. Install Dependencies

In the `server` directory:

```bash
# Install Node.js dependencies
yarn install

# Install Python dependencies
pip3 install -r python/dwg-parser/requirements.txt
```

### 3. Install LibreDWG (Required for .dwg files)

- **macOS**: `brew install libredwg`
- **Ubuntu/Debian**: `sudo apt-get install libredwg-dev`
- **Fedora/RHEL**: `sudo dnf install libredwg`

*Note: In production (Docker), these are handled automatically.*

## 🐳 Docker Support

The `server/Dockerfile` is configured to build the Metriz Server with full Python support.

```bash
# Build the image from server directory
docker build -t metriz-server .
```

It uses a multi-stage build to ensure both Node.js and Python environments are correctly set up.

## 🎮 Usage

### API Usage (Integrated)

The QTO functionality is exposed via the Metriz API.

1.  **Start the Server**:
    ```bash
    npm run start:watch
    ```

2.  **Upload a File**:
    POST to `/api/v1/qto/upload` with `dwgFile` (multipart/form-data).

### CLI Usage (Standalone)

You can run the parser directly for testing or batch processing:

```bash
cd server/python/dwg-parser

# Process a DWG file
python main.py drawing.dwg

# Process with verbose output
python main.py drawing.dwg -v

# Force unit scale (e.g., if drawing is in millimeters)
python main.py drawing.dwg --unit-scale 0.001
```

## ⚙️ Configuration

The parser uses a `config.json` file (or defaults) to customize behavior.

### Key Configuration Options

| Option | Description | Default |
| :--- | :--- | :--- |
| `steel_density` | Steel density in kg/m³ | 7850 |
| `concrete_density` | Concrete density in kg/m³ | 2400 |
| `rebar_diameter` | Default rebar diameter in mm | 12 |
| `concrete_keywords` | Layer keywords for concrete | `["conc", "concrete", ...]` |
| `steel_keywords` | Layer keywords for steel | `["steel", "rebar", ...]` |

### Layer Naming Conventions

For best results, use standard layer naming:
- **Concrete**: `CONC-SLAB`, `CONC-WALL`, `FOUNDATION`, `COLUMN_CONC`
- **Steel**: `REBAR-MAIN`, `REBAR-DIST`, `STEEL-BEAM`
- **Excluded**: `DEFPOINTS`, `ANNOTATION`, `DIM`, `GRID`

## 🛠️ Development

- The Python script expects a file path as the first argument.
- It outputs a JSON file (`_qto.json`) in the same directory.
- `QtoService` reads this JSON and transforms it for the frontend.

## 📄 License

MIT License
