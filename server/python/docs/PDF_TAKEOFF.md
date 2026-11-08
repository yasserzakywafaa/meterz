# PDF + AI Quantity Takeoff

Upload **vector PDF drawings** (exported from CAD/Revit) and get a draft BOQ. The
AI reads each sheet; deterministic code does all the measuring; the QS reviews
everything before the BOQ is built.

> **Status: draft-quality takeoff for human review.** Current AI models are good
> at reading drawings but weak at measuring them, so this pipeline never lets the
> model do arithmetic. Do not submit tender quantities without the review step.
> Retire the DWG/layer-mapping path only once the accuracy gate below is met on
> your own projects.

## Pipeline

Built for real, dense sheets: several views per sheet at different scales,
hatching, dimension chains, grids, notes, schedules and a title block.

```
PDF ─► pdf_extractor.py (PyMuPDF + shapely)                    deterministic
        • sheet border and title block found and excluded
        • views: drawing content grouped around its view label (title + scale
          line, e.g. FOOTING PLAN / SCALE 1:100 or FOUNDATION PLAN /
          SCALE: 1/8" = 1'-0"); untitled pieces join the nearest titled view
        • scales: metric (1:100, 1/50) and imperial (1/8" = 1'-0" -> 1:96,
          1" = 20' -> 1:240); "strong" only when clearly a scale (slopes like
          1:6 MAX and inch fractions in notes are ignored)
        • closed shapes: rectangles, quads, closed/filled paths, plus faces
          recovered from loose lines with shapely polygonize, per line style /
          layer (walls drawn as two parallel lines with end caps, exploded
          outlines); grid-line lattices are skipped so they don't chop elements
        • hatch strokes detected; the smallest shape containing them is flagged
          `hatched` (cut walls / concrete)
        • dashed lines (exported as many short strokes) joined into runs L1, L2…
          for hidden beams, strip footings and ground beams; dashed outlines
          also closed into shapes
        • tag boxes and grid bubbles around a label are not candidate shapes
        • CAD layer names (PDF optional content) used to drop dimension, text,
          grid, title, furniture geometry (keyword list from dwg_parser/config.py)
        • schedules parsed as tables (find_tables), incl. sparse schedules with
          blank columns; plan grids rejected as tables
        • per-view tiles at ~2 px/pt: red numbered shapes, blue L-numbered
          lines, labels kept off the drawing's text; plus a sheet preview
   │
   ▼
sheetLabeller.ts (vision LLM via OpenRouter)          labels and reads only
   1. sheet pass (1 call/sheet): preview + views + text by region + tables
      → view kind (plan/section/detail/...), measure yes/no (plans only),
        scale PER VIEW, bar schedule rows, tag dimensions
        (W1 = 200 thk × 3000 high, S1 = 200, B1 = 300×500)
   2. view pass (1 call per measurable plan view): its tiles + shapes + text
      → which numbered shape is slab/wall/column/beam/opening..., which
        line is a beam/strip footing (+ width/depth), written thicknesses/
        heights, mesh callouts, scale check, missed elements (warnings)
      Scale: the AI copies the scale text, code computes the ratio.
      Imperial values are converted to mm (8" = 203.2), US bars #n = n/8"
      JSON-schema constrained, sanitised (shapes from other views rejected)
   │
   ▼
PdfQuantityCalculator.ts                                     deterministic
        • mm per point per VIEW = 25.4/72 ÷ print factor × that view's scale;
          status verified / stated / from-dimension / mismatch / missing
        • only views with elements are measured; sections/details are not
        • dimension priority: written next to the element → reviewer edit →
          schedule by tag → flagged default
        • openings deducted from the smallest enclosing element (same view)
        • line elements: length x width x depth; a beam under a labelled slab
          is measured below the slab only (downstand); both edge lines of one
          beam are counted once
        • volumes, schedule steel (no uplift), mesh steel (+ project uplift)
        • BOQ units: m³ / tonnes, or CY / tons with SF and LF in notes when the
          drawings are imperial (options.unitSystem: auto | metric | imperial)
   │
   ▼
Review step (client)  ─► recompute (no AI) ─► Results / Save to project
```

## User flow

1. **Quantity Takeoff** tab → drop one or more `.pdf` files → **Run AI Takeoff**.
   PDFs and DWG/DXF files cannot be mixed in one run.
2. **Review AI Takeoff** (one card per sheet that has elements):
   - Each measured view shows its own scale chip (*verified* / *not cross-checked* /
     *mismatch* / *no scale*); type a scale to override it. Sections, details and
     elevations are listed as "not measured".
   - Fix element types, fill in missing thickness/height (red "default" fields;
     grey "schedule" values came from a schedule by tag),
     untick anything that must not be measured.
   - Click a dashed grey outline (or a blue dashed line, for a beam or strip
     footing) on the drawing to add an element the AI missed. Line elements
     have a width column.
   - **Recalculate** (instant, no AI call), then **Confirm & view BOQ**.
3. **Results**: the usual Confidence Report (scale, labelling, thickness sources,
   overlaps, deductions), merged BOQ, **Save to project**.

## API

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/v1/qto/pdf-takeoff` | multipart: `pdfFiles[]`, optional `tenderReferenceId`, `submissionDeadline`, `discipline`, `options` (JSON) | Auth required. Returns `AggregatedBoqResult` + `pdfTakeoff: { model, files: [{ fileName, draft, elements, pageScales, warnings }] }` |
| POST | `/api/v1/qto/pdf-takeoff/recompute` | multipart text fields: `drafts` (JSON array of drafts), optional `options` + tender fields | Auth required. No AI call. Send drafts without `previewImage` |

`options`:

```json
{
  "upliftMap": { "slab": 0.195, "wall": 0.22, "default": 0.25 },
  "defaults": { "slabThicknessMm": 200, "storeyHeightMm": 3000, "beamDepthMm": 500, "foundationThicknessMm": 500, "beamWidthMm": 300 },
  "unitSystem": "auto"
}
```

## Configuration (server env)

| Variable | Default | Purpose |
|---|---|---|
| `OPENROUTER_API_KEY_DEV` / `_PROD` | – | Required for the AI step (endpoint returns 503 without it) |
| `OPENROUTER_VISION_MODEL_NAME` | `anthropic/claude-opus-5.5` | Any OpenRouter model with image input; structured output preferred |
| `PDF_TAKEOFF_ENABLED` | `true` | Set `false` to disable the endpoint |
| `PDF_TAKEOFF_MAX_FILES` | `10` | Files per request |
| `PDF_TAKEOFF_MAX_FILE_SIZE_MB` | `50` | Per file (enforced by multer) |
| `PDF_TAKEOFF_MAX_PAGES` | `30` | Sheets analysed per file |
| `PDF_TAKEOFF_MAX_POLYGONS` | `600` | Shapes outlined per sheet |
| `PDF_TAKEOFF_MAX_POLYGONS_PER_VIEW` | `200` | Shapes outlined per view (largest first); dashed lines: 80 per view |
| `PDF_TAKEOFF_MAX_VIEWS_PER_SHEET` | `6` | Plan views labelled per sheet |
| `PDF_TAKEOFF_CONCURRENCY` | `3` | Sheets processed in parallel |
| `PDF_TAKEOFF_MAX_TEXT_CHARS` | `24000` | Drawing text sent per sheet |

Cost: one vision call per non-blank sheet plus one per measurable plan view
(tiles ≤ ~2000 px each). Token usage is logged per call
(`[PDF takeoff] sheet N v1: … tokens`).

If the provider rejects strict `json_schema`, the labeller retries with
`json_object` and the schema in the prompt; output is sanitised either way.

## Extractor CLI

```bash
python3 server/python/pdf_takeoff/pdf_extractor.py drawing.pdf --out-dir /tmp/sheets \
    [--max-pages 30] [--max-polygons 600] [--max-per-view 120] [--max-text-lines 3000]
```

Prints JSON between `QTO_JSON_START` / `QTO_JSON_END`. Requires `pymupdf>=1.24,<2`
and `shapely>=2,<3`.

## Tests

```bash
cd server && yarn test:pdf-takeoff
```

Scale text parsing (metric, imperial, false positives) plus three synthetic
sheets with hand-calculated quantities, real extractor, stub AI answers passed
through the real sanitisers:

- `tests/make_fixture.py` — A3 slab plan at 1:100: polygon joining, void
  deduction, volumes, schedule + mesh steel, recompute after review, scale
  safeguards (missing, from-dimension, mismatch, reprinted sheet).
- `tests/make_dense_fixture.py` — A1 sheet with border, title block, plan 1:100
  + section 1:50 + detail 1:20, walls as hatched line pairs, dashed grids,
  dimension chains, notes, wall/column and bar schedules as tables: per-view
  scales, title block/border excluded, wall faces recovered and flagged hatched,
  grid cells and grid "tables" rejected, schedules parsed, dimensions from
  schedules by tag, only the plan measured (59.04 m³ exact).
- `tests/make_imperial_fixture.py` — US sheet at 1/8" = 1'-0": 80' x 40' slab
  on grade, grade beam drawn as two exploded dashed lines, dash-dot grids, a
  3/4" detail and a "1 : 6" slope note: 1:96 / 1:16 scales, dashed runs, beam
  counted once as a downstand, BOQ in CY (79.01 + 3.93).

## Benchmark on real drawings

```bash
cd server
yarn pdf-takeoff:benchmark path/to/folder            # extraction only, no AI cost
yarn pdf-takeoff:benchmark path/to/folder --ai --out report.json
```

Without an API key, `--replay <dir>` writes each model request (prompt,
schema, text, image paths) to `<dir>/requests` and reads answers from
`<dir>/answers`; another model (e.g. Claude in a coding session) answers them.
Run again after answering: sheet passes, then view passes, then results.

Prints per sheet the views, scales, shapes, tables and warnings; with `--ai`
runs the full pipeline and compares against `expected.json` in the folder
(`{"S-101.pdf": {"concrete_m3": 59.04, "steel_t": 5.06}}`). Put client drawings
in `server/python/pdf_takeoff/tests/samples/` (git-ignored).

## Known limitations

- **Scanned/raster PDFs**: detected and flagged; shapes cannot be measured (text and
  schedules can still be read). Only vector PDFs are supported for quantities.
- **Plan views only** are measured; beam depths and wall heights come from notes,
  schedules (by tag) or the reviewer. Sections/elevations are not cross-referenced
  geometrically.
- **View detection is heuristic** (content grouped around title + scale labels).
  Views drawn touching each other may merge; check the view list on each sheet
  card and correct scales there.
- Walls must form closed faces (parallel lines plus end caps or junctions), or be
  drawn dashed. Solid-line beams/footings without closing lines are reported by
  the AI as "not outlined" and must be added by hand. Very large single-style
  line groups (> 25k segments) are skipped with a warning.
- The review table edits dimensions in mm (imperial drawings are converted).
- Overlapping elements (e.g. wall over slab) are flagged, not auto-resolved.
- Curves are approximated by one midpoint per Bézier segment.
- Accuracy on real projects is **unmeasured** until the benchmark below is run.

## Accuracy gate before retiring the DWG pipeline

Build a benchmark of 10–20 real projects with both the PDF and DWG-derived or
hand-measured quantities. Retire the DWG/layer-mapping path only if:

- median per-line error ≤ 5–10% on concrete and steel totals on ≥ 80% of projects,
- the scale is detected correctly on every sheet that carries elements,
- QS review time is clearly lower than today's layer-mapping workflow.

Otherwise keep DWG as the high-accuracy path and PDF as the quick-draft path.
