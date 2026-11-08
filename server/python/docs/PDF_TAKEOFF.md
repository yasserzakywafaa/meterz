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

```
PDF ─► pdf_extractor.py (PyMuPDF)          deterministic
        • closed polygons in PDF points (rects, quads, closed polylines,
          exploded line segments re-joined, A→B→A retraces removed)
        • text lines with positions, scale text ("SCALE 1:100 @ A1")
        • paper size check (title block says A1, sheet is A3 → print factor)
        • OCG layer names, scanned-sheet detection
        • PNG per sheet with numbered red outlines ("set-of-marks")
   │
   ▼
sheetLabeller.ts (vision LLM via OpenRouter)  labels only, no maths
        • sheet type, drawing scale, optional scale check (a written
          dimension that spans a polygon edge)
        • which numbered polygon is slab / wall / beam / column /
          foundation / footing / raft / pile / opening
        • thickness / height ONLY if written on the drawing (+ evidence quote)
        • bar schedule rows, mesh callouts (T12@200 B1&T1 both ways)
        • output is JSON-schema constrained, then sanitised
          (unknown ids dropped, absurd values rejected)
   │
   ▼
PdfQuantityCalculator.ts                     deterministic
        • mm per point = 25.4/72 ÷ print factor × scale
        • scale status: verified / stated / from-dimension / mismatch / missing
          (sheets with no scale are not measured)
        • openings deducted from the smallest enclosing element (centroid test)
        • volumes: plan area × thickness (slabs, rafts, footings, beams)
          or × height (walls, columns, piles); defaults flagged low-confidence
        • steel: bar schedules (n × L × πd²/4 × 7850, no uplift) +
          mesh callouts (area × 1000/spacing × layers × directions, with the
          project's per-element uplift factors)
        • BOQ items per element type + confidence metadata
   │
   ▼
Review step (client)  ─► recompute (no AI) ─► Results / Save to project
```

## User flow

1. **Quantity Takeoff** tab → drop one or more `.pdf` files → **Run AI Takeoff**.
   PDFs and DWG/DXF files cannot be mixed in one run.
2. **Review AI Takeoff** (one card per sheet that has elements):
   - Check the scale chip (*verified* / *not cross-checked* / *mismatch* / *no scale*);
     type a scale to override it.
   - Fix element types, fill in missing thickness/height (red "default" fields),
     untick anything that must not be measured.
   - Click a dashed grey outline on the drawing to add an element the AI missed.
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
  "defaults": { "slabThicknessMm": 200, "storeyHeightMm": 3000, "beamDepthMm": 500, "foundationThicknessMm": 500 }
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
| `PDF_TAKEOFF_MAX_POLYGONS` | `200` | Largest shapes outlined per sheet |
| `PDF_TAKEOFF_CONCURRENCY` | `3` | Parallel AI calls (one per sheet) |
| `PDF_TAKEOFF_MAX_TEXT_CHARS` | `24000` | Drawing text sent per sheet |

Cost: one vision call per non-blank sheet (image ≤ 2400 px + text). Token usage
is logged per sheet (`[PDF takeoff] sheet N: … tokens`).

If the provider rejects strict `json_schema`, the labeller retries with
`json_object` and the schema in the prompt; output is sanitised either way.

## Extractor CLI

```bash
python3 server/python/pdf_takeoff/pdf_extractor.py drawing.pdf --out-dir /tmp/sheets \
    [--dpi 110] [--max-pages 30] [--max-polygons 200] [--max-text-lines 800]
```

Prints JSON between `QTO_JSON_START` / `QTO_JSON_END`. Requires `pymupdf>=1.24,<2`.

## Tests

```bash
cd server && yarn test:pdf-takeoff
```

Generates a synthetic A3 slab plan at 1:100 with known quantities
(`python/pdf_takeoff/tests/make_fixture.py`), runs the real extractor, replaces the
AI with a stub answer passed through the same sanitiser, and checks: polygon
joining, scale verification against a written dimension, void deduction,
slab/wall/column volumes, schedule + mesh steel with uplift, recompute after
review edits, and the scale safeguards (missing, from-dimension, mismatch,
reprinted-sheet factor).

## Known limitations

- **Scanned/raster PDFs**: detected and flagged; shapes cannot be measured (text and
  schedules can still be read). Only vector PDFs are supported for quantities.
- **Plan view only**: elements are measured from plan outlines. Section/elevation
  views are ignored to avoid double counting; beam depths and wall heights must
  be written on the sheet or entered in review.
- **Shapes must be closed** in the PDF (or re-joinable line segments). Walls drawn
  as two parallel unconnected lines are not detected as polygons; add them in CAD
  or measure manually.
- Overlapping elements (e.g. wall over slab) are flagged, not auto-resolved.
- Curves are approximated by one midpoint per Bézier segment.

## Accuracy gate before retiring the DWG pipeline

Build a benchmark of 10–20 real projects with both the PDF and DWG-derived or
hand-measured quantities. Retire the DWG/layer-mapping path only if:

- median per-line error ≤ 5–10% on concrete and steel totals on ≥ 80% of projects,
- the scale is detected correctly on every sheet that carries elements,
- QS review time is clearly lower than today's layer-mapping workflow.

Otherwise keep DWG as the high-accuracy path and PDF as the quick-draft path.
