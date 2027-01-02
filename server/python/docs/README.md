# Meterz DWG QTO Module

This module provides automated extraction of Steel and Concrete quantities from DWG/DXF files for the Meterz application. It operates as a standalone Python application invoked by the Node.js server.

## 🌟 Features

- **Automatic Unit Detection**: Smartly detects drawing units (mm, cm, m, inches, feet) with confidence scoring and converts to meters.
- **Pre-Scan Mode**: Fast layer-only scan (`--layers-only`) returns layer names, entity counts, auto-detected materials, and thickness/diameter hints — without running any quantity math. Used to drive the client-side Layer Mapping UI.
- **User Layer Mapping Override**: Accepts a `--layer-map` JSON argument that maps any layer name to a material type (`concrete`, `steel`, `annotation`, `deduction`, `ignore`). User-confirmed mappings take priority over auto-detection and keyword rules.
- **Smart Material Detection**: Identifies steel and concrete elements based on configurable layer naming conventions. Auto-detection is a fallback — user mapping takes precedence.
- **Imperial Rebar Support**: Automatically converts US rebar sizes (#3-#18) to metric diameters (ASTM A615 standard).
- **Dynamic Concrete Thickness**: User-confirmed thickness (via `--thickness-map`) is applied first; then layer name hints (e.g. "SLAB-150"); then element-specific defaults. Source is tracked per element (`user_override`, `layer_name`, `default`).
- **Dynamic Steel Diameter**: User-confirmed diameter (via `--diameter-map`) is applied first; then layer name hints; then the explicit 16mm default. Source is tracked per element — no silent fallbacks.
- **Per-Element-Type Uplift Factors**: Steel uplift factors are applied per element type (slab, wall, beam, column, foundation) using `--uplift-map`. Industry defaults defined in `config.py`; user overrides applied at runtime.
- **Void/Opening Deduction**: Closed polylines on `deduction`-type layers are subtracted from enclosing concrete element areas using a centroid point-in-polygon test.
- **Overlap Warning Detection**: Bounding-box overlap check between concrete elements on different layers; overlaps >5% of the smaller element generate warnings surfaced in output metadata.
- **Storey Height Detection**: Determines column heights from floor indicators (GF, 1F, BASEMENT, etc.).
- **Entity Filtering**: Automatically excludes annotations, dimensions, formwork, and construction lines.
- **Block Support**: Handles block insertions with non-uniform scaling support.
- **Rebar callouts** (`--text-mining`, on by default in the app): bars described in text are measured from the drawing and added to totals (`metadata.annotation_steel`); callouts that would need an assumed span or length go to `text_steel_pending_review` instead.
- **Confidence Metadata**: Extended output JSON includes transparency counters: `thickness_from_layer_name`, `thickness_from_user_override`, `thickness_from_default`, `diameter_from_layer_name`, `diameter_from_user_override`, `diameter_from_default_16mm`, `reclassified_count`, `deductions_applied`, `overlap_warnings`, `user_mapped_layers`, `auto_detected_layers`, `unit_confidence`.
- **Dual Mode**: Works as a CLI tool or an integrated server module.

## 📂 Structure

The module is integrated into the Meterz Server structure:

- **Python Parser**: `server/python/dwg_parser/`
  - `main.py`: CLI entry point.
  - `dwg_parser.py`: Core logic using `ezdxf`.
  - `dwg_utils.py`: Helper utilities.
  - `config.py`: Configuration defaults, layer keywords, and default uplift factors by element type.
  - `utils/logger.py`: Logging utilities.
  - `utils/validators.py`: Input validation.
- **Python Dependencies**: `server/python/requirements.txt`
- **Node.js Integration**: `server/src/services/QtoService.ts`
  - Handles file uploads.
  - Spawns the Python process with override flags.
  - Parses the JSON output.
  - Exports `prescanMultipleFiles()` for the pre-scan endpoint.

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

2.  **Pre-scan (layer info only)**:
    POST to `/api/v1/qto/pre-scan` with `dwgFiles` (multipart/form-data). Returns `{ layers[], filesScanned }` without running quantity math.

3.  **Upload files (full QTO)**:
    POST to `/api/v1/qto/bulk-upload` with `dwgFiles` and optional `overrides` JSON field. Or POST to `/api/v1/qto/process-zip` with `zipFile` for a ZIP archive.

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

# Pre-scan only (no geometry math, returns layers JSON)
python main.py drawing.dwg --layers-only

# Full QTO with user layer mapping
python main.py drawing.dwg --layer-map '{"S1": {"material": "concrete"}, "REBAR": {"material": "steel"}}'

# Apply thickness and diameter overrides
python main.py drawing.dwg \
  --layer-map '{"SLAB-GF": {"material": "concrete"}}' \
  --thickness-map '{"SLAB-GF": 200}' \
  --diameter-map '{"REBAR-MAIN": 16}'

# Enable text mining for rebar schedule annotations
python main.py drawing.dwg --text-mining

# Apply per-element-type uplift factors (values are fractions, not percentages)
python main.py drawing.dwg --uplift-map '{"slab": 0.195, "beam": 0.27, "column": 0.30}'
```

## ⚙️ Configuration

The parser uses a `config.py` file (or defaults) to customize behavior.

### Key Configuration Options

| Option | Description | Default |
| :--- | :--- | :--- |
| `steel_density` | Steel density in kg/m³ | 7850 |
| `concrete_density` | Concrete density in kg/m³ | 2400 |
| `rebar_diameter` | Default rebar diameter in mm | 16 (explicit, tracked) |
| `concrete_keywords` | Layer keywords for concrete | `["conc", "concrete", ...]` |
| `steel_keywords` | Layer keywords for steel | `["steel", "rebar", ...]` |
| `IMPERIAL_REBAR_MM` | US rebar size conversion (#3-#18) | `{3: 9.5, 4: 12.7, ...}` |
| `CONCRETE_THICKNESS_BY_TYPE` | Element-specific thickness defaults | `{slab: 0.15, wall: 0.20, ...}` |
| `DEFAULT_UPLIFT_FACTORS_BY_ELEMENT` | Per-element steel uplift factors | `{slab: 0.195, beam: 0.27, column: 0.30, ...}` |
| `STOREY_HEIGHTS` | Floor-specific column heights | `{basement: 3.5, ground: 4.0, ...}` |
| `MIN_REBAR_LENGTH_M` | Min length for line→steel reclassification | 0.3m |
| `MAX_REBAR_LENGTH_M` | Max length for line→steel reclassification | 15.0m |

### Pre-Scan Mode

Run with `--layers-only` (or call `DWGQuantityExtractor.extract_layers_only()`) to get a fast layer inventory without running quantity calculations:

```json
{
  "layers": [
    {
      "name": "SLAB-GF",
      "autoDetected": "concrete",
      "entityTypes": { "LWPOLYLINE": 14, "LINE": 3 },
      "entityCount": 17,
      "thicknessHint": 200,
      "diameterHint": null
    },
    {
      "name": "REBAR-T16",
      "autoDetected": "steel",
      "entityTypes": { "LINE": 42 },
      "entityCount": 42,
      "thicknessHint": null,
      "diameterHint": 16
    }
  ],
  "filesScanned": 1
}
```

This output drives the client-side **Layer Mapping** step where users confirm or override each layer's assignment before running the full QTO.

### User Layer Mapping

Pass `--layer-map` as a JSON object mapping layer name → mapping entry:

```json
{
  "S1": { "material": "concrete", "elementType": "slab" },
  "WALL-200": { "material": "concrete", "elementType": "wall" },
  "REBAR-MAIN": { "material": "steel", "diameterMm": 16 },
  "OPENING": { "material": "deduction" },
  "GRID": { "material": "ignore" }
}
```

User-provided mappings are checked **before** any keyword-based auto-detection. Layer names not present in the map fall through to keyword matching.

Supported material types:
- `concrete` — extracts polyline areas → volumes
- `steel` — extracts line lengths → weight
- `deduction` — closed polylines subtract their area from enclosing concrete elements
- `annotation` / `ignore` — entities skipped

### Concrete Thickness Extraction

Priority order (highest first):

| Priority | Source | Example |
| :--- | :--- | :--- |
| 1 | User override (`--thickness-map`) | `{"SLAB-GF": 200}` → 200mm |
| 2 | Layer name hint | `SLAB-150`, `WALL_200` → extracted mm |
| 3 | Element type default | `FOUNDATION` → 450mm default |

Source is tracked per element and reported in output metadata (`thickness_from_user_override`, `thickness_from_layer_name`, `thickness_from_default`).

### Steel Diameter Sources

Priority order (highest first):

| Priority | Source | Tracked As |
| :--- | :--- | :--- |
| 1 | User override (`--diameter-map`) | `diameter_from_user_override` |
| 2 | Layer name hint | `diameter_from_layer_name` |
| 3 | Explicit 16mm default | `diameter_from_default_16mm` |

The 16mm fallback is **explicit and tracked** — it is never silently applied.

### Per-Element-Type Uplift Factors

Steel uplift (waste, laps, hooks) is applied per element type. Default factors in `config.py`:

| Element | Default Factor |
| :--- | :--- |
| Slab | 19.5% |
| Wall | 22% |
| Beam | 27% |
| Column | 30% |
| Foundation / Footing / Raft / Pile | 22% |
| Default (fallback) | 25% |

Override at runtime with `--uplift-map '{"slab": 0.195, "beam": 0.27}'` (values as fractions). Per-element-type factors replace the old flat 27.5% uplift.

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

Layer names are **suggestions, not requirements** — the user can assign any layer to any material in the Layer Mapping UI before running the full QTO. Auto-detection based on layer names acts as a helpful starting point:

- **Concrete hints**: `CONC-SLAB`, `CONC-WALL`, `FOUNDATION`, `COLUMN_CONC`, `SLAB-150`
- **Steel hints**: `REBAR-MAIN`, `REBAR-DIST`, `STEEL-BEAM`, `#4-BARS`, `T16-MAIN`
- **Excluded by default**: `DEFPOINTS`, `ANNOTATION`, `DIM`, `GRID`, `FORMWORK`, `AXIS`

Non-standard layer names (e.g. `S1`, `A-WALL`) may appear as `unknown` or partially auto-detected and must be confirmed in the Layer Mapping UI before the full QTO run.

### Unit Detection Confidence

The parser reports confidence levels for unit detection:
- **High**: Units explicitly set in DWG header ($INSUNITS)
- **Medium**: Strong heuristic match (large coordinates + typical entity lengths)
- **Low**: Weak heuristic - manual verification recommended

### Rebar callouts (`--text-mining`)

Most structural drawings, and all Revit exports, draw one representative bar per set and describe
the set in text. `rebar_annotations.py` reads those callouts and measures them from the drawing:

| Callout | How it is measured |
|---|---|
| Bar-set tag: `T12-150` + `L =4000` + spread `3500` between two ticks | floor(3500 / 150) + 1 = 24 bars × 4.0 m |
| Counted bars: `3T16T&B`, `20-T16` | count (× 2 for T&B / EF) × the drawn bar line next to the label |
| Slab mesh: `T12@150 B`, `T10-150TOP`, `5Ø12/m` | over the closed slab outline (floor/slab layers) the label sits in, both ways; one way each when a zone has two different bars on the same face. Voids (no text) are deducted; drop panels (thickness tag) are kept; stairs or zones with their own mesh label are measured separately |

Callout parts are paired by minimum total distance (Hungarian matching), not nearest-first.
Measured callouts are added to the steel totals (`summary.steel.text_weight_kg`,
`metadata.annotation_steel`) and get the slab uplift factor when they are inside a slab outline.
If the drawing also has bars on explicit steel layers, the callouts stay in review to avoid double
counting. When callouts are measured, loose lines on unknown layers are not reclassified as bars,
and lines on concrete layers (element outlines) never are.

### Review package, QS checks and AI review (`--review-dir`)

Code is the only source of numbers; the review makes them easy to check. `dwg_review.py` runs after
extraction whenever callouts were read:

- **Views**: one per paper-space viewport (titled from the plan title on the sheet), or model-space
  clusters split at empty bands that no line crosses.
- **QS checks** (`metadata.qs_checks`, always, no AI): mesh label outside any closed slab outline
  (error), open slab outline ends, repeated plans (same callouts) whose slab areas differ by > 5%,
  net steel outside 8–80 kg/m² of slab, callouts that could not be measured, beam/column tags such as
  `B1 (250X700)` with no counted-bar callout beside the tag (their bars are not in the takeoff).
- **Overlay tiles** (with `--review-dir <dir>`): each view rendered in tiles of about 20 m of plan
  at ~2000 px (`--review-max-tiles`, default 12), plan in black, takeoff drawn over it: green `S#`
  bar sets with the spread used, green `C#` counted bars with the bar line used, blue `M#` mesh
  regions (label gives 1-way/2-way and area), grey deducted openings, red `U#` callouts not measured.
  `review.json` lists every id with its numbers, per-view totals and the checks.

`server/src/services/dwgReview.ts` sends each view's tiles and table rows to the vision model
(`OPENROUTER_VISION_MODEL_NAME`), which returns issues (`missing`, `double_counted`, `wrong_value`,
`multiplier`, `out_of_scope`) tied to ids and quoting the drawing, plus an optional typical-floor
multiplier. They are stored as `metadata.ai_review` and shown in the results panel "QS checks & AI
review"; nothing changes a quantity unless the QS clicks **Apply** on a multiplier. A failed review
is a note, never a failed takeoff. Config: `DWG_REVIEW_PASS` (default on), `DWG_REVIEW_MAX_TILES`,
`DWG_REVIEW_MAX_VIEWS`. Replay mode (no API key): `PDF_TAKEOFF_REPLAY_DIR`, request keys prefixed
`dwg-`. Tests: `python3 -m unittest discover -s tests` (here) and `cd server && yarn test:dwg-review`.

Layers named to the US National CAD Standard are classified by discipline: only `S-` (structural)
and `C-` (civil) layers carry material; `A-DETL`, `A-WALL`, `A-FLOR`, `G-ANNO-*` and structural
annotation groups (`S-*-IDEN`, `-ANNO`, `-NOTE`, `-SYMB`, ...) are not measured.

Tests: `cd server/python/dwg_parser && python3 -m unittest discover -s tests -v`.

Callouts that cannot be measured (no spread, no bar line, mesh outside any slab outline) are returned in `metadata.text_steel_pending_review` as:

```json
{
  "text_steel_pending_review": {
    "weight_kg": 450.0,
    "annotation_count": 12
  },
  "text_annotations_found": [
    { "pattern": "20-T16", "assumed_span_m": 7.0, "derived_bars": 20, "weight_kg": 37.5 }
  ]
}
```

Estimated (pending) steel is **not added to totals**.

### Hybrid takeoff measures (`--hybrid-dir`)

`dwg_hybrid.py` writes, per view, what the AI reads and what the code measured. Besides closed
outlines and linework per layer it reports:

- **Outlines from loose lines**: lines whose ends stop where a member crosses (footing edges stopping
  at the tie beam drawn over them) are joined, straight gaps and hidden corners up to 0.8 m, after
  snapping endpoints to 0.5 mm. `outline_n` / `outline_m2` (everything enclosed) and `inner_m2` (the
  innermost outlines: the RC footing inside its plain concrete; the slab panels between beams).
- **Linework outside other layers' outlines** (`outside`): e.g. the tie beam edges outside the
  footings, both outside the innermost and the outer outlines. A layer whose faces form one
  connected patch (a grid, a slab outline) never cuts anything.

The calculator uses them through `clip_layer` (tie beams between footings, blinding between the plain
concrete) and for a slab on grade measured on the ground beam linework (panels between the beams).

## BIM models (`../bim_takeoff/bim_reader.py`)

Reads a Revit project (`.rvt`, with the Apache-2.0 `rvt` reader: no Revit needed) or an IFC model
(`.ifc`, with IfcOpenShell) and prints the structural elements between `QTO_JSON_START` /
`QTO_JSON_END`: category (footing, plain concrete, tie beam, beam, column, slab, slab on grade, RC
wall / parapet, or `excluded` with a note), level and the floor it serves, section and size, plan
position, the geometry source, and the reinforcement written in parameters (`10T12`, `T12-200`,
`4T16`). No quantities: `server/src/services/bimTakeoff/` measures them with the drawing calculator.

- Revit: element sizes (bounding boxes) and type parameters: exact for rectangular members; slab
  areas flagged as upper bounds (an L-shaped or cut slab is over-measured). The reader can also
  export meshes for Revit 2023+ files; using them for slab outlines is the next step.
- IFC: volumes from base quantities or the geometry, so L-shaped slabs are exact.
- Bars: a Revit file gives the number of modelled bar sets (`rebar_objects`), not their sizes. Export the
  rebar schedules from Revit to Excel or CSV and upload them with the model or alone (`rebar_schedule.py`).
- Checks: masonry walls are left out; a floor lying on top of another floor of the same level is
  left out and flagged; bar values repeated unchanged across 3+ types of different sizes are the
  family's defaults and are dropped; a member typed as a tie beam but framing an upper floor is a beam;
  tie beam lengths outside the RC footings / plain concrete are measured in plan.

### Rebar schedules (`../bim_takeoff/rebar_schedule.py`)

- Each row goes to its own element: partition, comment and mark come before the file's name, so a core wall,
  stair or beam listed in a column sheet is not counted as a column. Mesh layers without a mark there are
  "Other reinforcement".
- A row without a weight is calculated (number × length × members × d²/162.2), counted and reported
  (`calculated_rows`, `calculated_kg`).
- Copies are counted once. A summary is compared only with the bars it lists itself (same comment), per bar
  size (`gap_by_dia`); more steel in the summary than in the details means bars are missing.
- `links_only`: floors whose columns or core walls list nothing thicker than Ø10 while other floors do.

`bimTakeoff/steelGaps.ts` then names the elements and floors with concrete but without bars. The steel total
is labelled partial while there are any.

Tests: `cd server/python/bim_takeoff && python3 -m unittest discover -s tests -v` and
`cd server && yarn test:bim-takeoff`.

## 🛠️ Development

- The Python script expects a file path as the first argument.
- It outputs a JSON file (`_qto.json`) in the same directory.
- `QtoService` reads this JSON and transforms it for the frontend.

## 📄 License

MIT License
