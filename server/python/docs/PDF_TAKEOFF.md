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
        • pages run in parallel processes (PDF_TAKEOFF_WORKERS, default
          min(4, CPUs)); results cached by file content for 6 h
   │
   ▼
sheetLabeller.ts (vision LLM via OpenRouter)          labels and reads only
   1. sheet pass (1 call per sheet, EVERY sheet of EVERY file first):
      preview + views + text by region + tables
      → view kind (plan/section/detail/...), measure yes/no (plans only),
        scale PER VIEW, typical-floor repeat ("LEVELS 2-5" = 4), bar schedule
        rows, tag dimensions with schedule quantities (W1 = 200 thk × 3000
        high, PF1 = 1200 × 1200 × 450, No. 12), and project data: levels,
        floor-to-floor / wall heights from sections, general notes (default
        slab/footing depth, founding depth, blinding, concrete grade, cover)
   ── setContext.ts: the whole drawing set ─────────────────────────────────
      schedules, levels, heights and notes from all sheets and files are
      merged (conflicts reported) and given to every view pass and to the
      calculator
   2. view pass (1 call per measurable plan view): its tiles + shapes + text
      + set context
      → which numbered shape is slab/wall/column/beam/opening..., which
        line is a beam/strip footing (+ width/depth), written thicknesses/
        heights, mesh callouts, up to 3 scale-check dimensions, the storey
        height of the columns/walls in this plan (from levels/sections),
        and the POSITION of every element it can see that has no outline
        (point / line / box on the image)
      Scale: the AI copies the scale text, code computes the ratio.
      Imperial values are converted to mm (8" = 203.2), US bars #n = n/8"
      JSON-schema constrained, sanitised (shapes from other views rejected)
   │
   ▼
placement.ts                                                 deterministic
        • AI positions -> PDF points via the tile it looked at
        • point: the unlabelled shape under it, else a rectangle of the
          scheduled size centred on the nearest column/shape centre; no size
          known -> marker kept out of totals ("needs size")
        • line: ends snapped to vertices within 3 mm of paper
        • placed elements are shown dashed for the QS to accept or reject
   │
   ▼
PdfQuantityCalculator.ts                                     deterministic
        • mm per point per VIEW = 25.4/72 ÷ print factor × that view's scale;
          status verified / stated / from-dimension / mismatch / missing
        • only views with elements are measured; sections/details are not
        • dimension priority: written next to the element → reviewer edit →
          schedule by tag (any sheet/file) → section/levels height (AI, per
          view) or the single storey height of the set / general notes →
          default. Columns and walls with only a default height are NOT
          counted ("needs height", options.includeDefaultHeights to override);
          slab/footing defaults are counted but flagged low confidence
        • the same plan on two sheets/files (same title, element counts
          within 10%) is counted once; typical floors multiplied
        • openings deducted from the smallest enclosing element (same view)
        • line elements: length x width x depth; a beam under a labelled slab
          is measured below the slab only (downstand); both edge lines of one
          beam are counted once
        • volumes, schedule steel (no uplift), mesh steel (+ project uplift)
        • full BOQ (options.fullBoq, default on): formwork per element type
          (slab soffit + edges, edges only for slabs on grade; beam sides +
          soffit; column/wall faces; foundation sides), blinding (notes, else
          50 mm flagged), excavation with 300 mm working space to the founding
          depth from the notes (else to underside of footing, flagged),
          backfill, and PROVISIONAL steel at kg/m³ for types with no bar
          schedule or mesh (labelled, not added to measured steel)
        • self-checks: scale verified when most of up to 3 dimensions agree;
          tag labels written on the plan vs elements measured ("PF1 written
          62 times, 49 measured"); schedule quantities vs measured
        • BOQ units: m³ / tonnes, or CY / tons with SF and LF in notes when the
          drawings are imperial (options.unitSystem: auto | metric | imperial)
   │
   ▼
AI review pass (1 call per measured sheet, PDF_TAKEOFF_REVIEW_PASS)
        • review_overlay.py draws the computed takeoff over the sheet; the AI
          gets that image + the element table and lists real problems (wrong
          type, double counting, contradicted thickness, missed elements)
        • issues go on the draft (errors lower the element's confidence), then
          quantities are recomputed
   │
   ▼
Review step (client)  ─► recompute (no AI) ─► Results / Save to project
```

## Steel by the engineer's method

Steel is taken off bar by bar with fixed formulas, by code only:

```
PDF ─► rebar_reader.py (called per page by pdf_extractor.py → page.rebar)   facts, no weights
        scale from written dimensions · mesh notes · additional bars with length and width ·
        beams with spans · slab outline, openings, stairs, marked panels · column and footing
        marks · levels · slab thickness · schedules · notes · what could not be read
    ─► steelTakeoff/assemble.ts     marks on plans + schedule rows of all sheets → records
    ─► steelTakeoff/calculator.ts   one formula per rule → kg
```

- `steelTakeoff/rulebook.ts` is the single source of the formulas, notation and defaults. `yarn steel:rules`
  writes them into the Claude skill (`.claude/skills/steel-takeoff/references/rules.md`); a test fails if they differ.
- Every line is **read** (all numbers printed), **estimated** (a measured length or area, or a default) or **open**
  (something is missing; never in the total).
- A total with open lines is labelled "partial" by the calculator, and no option removes the label.
- The result is never called accurate until the engineer has confirmed every rule it uses and given their own total for the
  same drawings. Until then: "Follows the engineer's method. Not yet confirmed by the engineer."
  The rules for columns, footings, tie beams and counted additional bars are not confirmed yet.

```bash
cd server && yarn steel:takeoff plans.pdf schedules.pdf [--out steel.xlsx] [--json steel.json]
```

The workbook has live formulas. No AI and no API key are needed.

Build plan and approvals:

| Phase | Content | State |
|---|---|---|
| 1 | Rulebook, calculator, command, skill | built |
| 2 | Reading bars, schedules, beams, areas and scale from the PDF | built |
| Gate | Evidence report; the reviewer is Kris, by delegation from Yasser | waiting for Kris's go |
| 3 | AI links what code cannot link (never a weight) | only after the go |
| 4 | Steps and results in the app; replaces the provisional steel where it covers an element | only after the go |
| 5 | Scanned and messy sheets | out of scope |

After phase 4 one pull request goes to Kris for review. Merging, deploying, changing environments and writing to
production are not part of this work.

## User flow

1. **Quantity Takeoff** tab → drop one or more `.pdf` files → **Run AI Takeoff**.
   PDFs and DWG/DXF files cannot be mixed in one run.
2. **Review AI Takeoff** has two modes (switch at the top, remembered in the browser):
   - **Simple (default)**: concrete and steel totals with concrete by element type, a
     High / Medium / Low confidence badge with the reasons, at most five "Needs your
     input" items with one-click fixes (storey height *Apply to all* for columns/walls
     without a height, *Accept all* / *Reject all* AI-placed elements, open the sheet
     with a scale problem or AI check point), and *Compare with your engineer's figure*
     (difference in %: green within ±5 %, amber within ±15 %, red beyond, with the usual
     reasons for a gap). Logic in `PdfReviewStep/reviewSummary.ts`.
   - **Engineer mode**: one card per sheet that has elements, sheets that need action
     first and open, the others collapsed to a one-line header; information-only sheet
     notes are folded into "Show N notes". Each card:
   - Each measured view shows its own scale chip (*verified* / *not cross-checked* /
     *mismatch* / *no scale*); type a scale to override it. Sections, details and
     elevations are listed as "not measured".
   - Fix element types, fill in missing thickness/height (red fields; grey
     values show where they came from: schedule, section, notes, default),
     untick anything that must not be measured. Columns/walls marked
     **needs height** are not in the totals until a height is entered.
   - Imperial drawings show and accept feet-inches (`1'-6"`, `8 1/2"`), SF and CY.
   - **AI-placed** elements (dashed) can be accepted or rejected one by one or
     all at once; unsized ones ask for W × L. **AI check** issues can be dismissed.
   - Click a dashed grey outline (or a blue dashed line, for a beam or strip
     footing) to add an element the AI missed, or use **Draw area / Draw line**
     when the drawing has no outline at all. Line elements have a width column.
   - **Recalculate** (instant, no AI call), then **Confirm & view BOQ**.
3. **Results**: the usual Confidence Report (scale, labelling, thickness sources,
   overlaps, deductions), merged BOQ, **Save to project**.

## API

A takeoff makes one AI call per sheet, per plan sheet and per review (20+ calls for a 12-sheet
set, several minutes), longer than the hosting proxy keeps a request open. So it runs as a job
(`server/src/services/qtoJobs.ts`): the job and its progress are stored in MongoDB (`qtoJobs`, 24 h
TTL), the result gzipped in GridFS (`qtoJobResults`, it can exceed 16 MB with sheet previews). A
heartbeat every 30 s keeps a running job alive; a job without one for 2 minutes, or one running when
the server restarts, is reported as failed. Progress is weighted by stage (read 10 %, sheets 35 %,
plan views 35 %, review 15 %, BOQ 5 %).

Strict JSON schemas: the provider allows at most 16 union-type ("x or null") fields per schema, so
sheet-pass fields that may be absent are plain numbers/strings where 0 / "" mean "not written"
(`countUnionFields` is tested). If a provider still rejects strict mode, that schema switches to
`json_object` for the rest of the process and the provider's error text is logged.


| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/v1/qto/pdf-takeoff` | multipart: `pdfFiles[]`, optional `tenderReferenceId`, `submissionDeadline`, `discipline`, `options` (JSON), `projectId` | Auth required. Starts a background job and responds **202** `{ job }` at once (409 `{ job }` if one is already running for the user) |
| GET | `/api/v1/qto/jobs/:jobId` | — | Owner only. `{ job: { jobId, status: queued\|running\|done\|failed, progress: { stage, percent, message, files: [{ fileName, percent }] }, error } }`. Polled every 3 s; exempt from the rate limit |
| GET | `/api/v1/qto/jobs/:jobId/result` | — | Owner only, when done. Gzipped JSON: `AggregatedBoqResult` + `pdfTakeoff: { model, files: [{ fileName, draft, elements, pageScales, warnings }] }` |
| GET | `/api/v1/qto/jobs/active?projectId=` | — | The user's running takeoff (the QTO tab resumes it after a reload) |
| POST | `/api/v1/qto/pdf-takeoff/recompute` | multipart text fields: `drafts` (JSON array of drafts), optional `options` + tender fields | Auth required. No AI call. Send drafts without `previewImage` |

`options`:

```json
{
  "upliftMap": { "slab": 0.195, "wall": 0.22, "default": 0.25 },
  "defaults": { "slabThicknessMm": 200, "storeyHeightMm": 3000, "beamDepthMm": 500, "foundationThicknessMm": 500, "beamWidthMm": 300, "blindingMm": 50, "workingSpaceMm": 300 },
  "unitSystem": "auto",
  "includeDefaultHeights": false,
  "fullBoq": true,
  "steelRatesKgPerM3": { "slab": 100, "beam": 160, "column": 200, "wall": 120, "foundation": 90 }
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
| `PDF_TAKEOFF_REVIEW_PASS` | `true` | AI checks the computed takeoff drawn over each measured sheet |
| `PDF_TAKEOFF_CACHE` | `true` | Reuse the extraction of an identical file for 6 h |
| `PDF_TAKEOFF_WORKERS` | min(4, CPUs) | Sheets extracted in parallel processes |

Cost: one vision call per non-blank sheet, one per measurable plan view
(tiles ≤ ~2000 px each) and one review call per measured sheet. Token usage is logged per call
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
- Whole-set and checking features on the A3 sheet: AI placement (pad sized
  from the schedule and centred on its column, strip footing snapped to
  corners, unsized pier), needs-height, heights/schedules/notes from another
  file, duplicate plan counted once, typical floors, scale dimensions voting,
  tag and schedule count checks, review issues, formwork / blinding /
  excavation / backfill / provisional steel against hand calculations, the
  two-file pipeline with the review overlay, and the extraction cache.

### Steel

```bash
cd server && npx vitest run src/services/steelTakeoff                         # formulas, joining, labels
cd server/python/pdf_takeoff && python3 -m unittest discover -s tests         # the reader
```

The reader tests draw their own sheet with invented values: printed at 1:110 with "1 : 100" in the title, upright and
rotated, crossed and close bars, a width under a revision cloud, a beam ending on a beam, schedules with and without
their mark column, Arabic digits stored backwards.

### Score (regression gate)

```bash
cd server
yarn pdf-takeoff:score src/services/pdfTakeoff/tests/replay/manifest.fixtures.json
```

Runs drawing sets through the whole pipeline with recorded AI answers and
fails outside tolerance. To measure
real accuracy, make a manifest for your own past jobs (drawings + the
quantities you priced, see the header of `tests/score.ts`) and run it with
`--ai`, or record the answers once with `--replay` and keep them.
`tests/replay/makeFixtureAnswers.ts` regenerates the fixture answers.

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
  schedules (by tag, any sheet), levels/sections read by the AI, or the reviewer.
  Sections are read, not measured geometrically.
- **View detection is heuristic** (content grouped around title + scale labels).
  Views drawn touching each other may merge; check the view list on each sheet
  card and correct scales there.
- Walls must form closed faces (parallel lines plus end caps or junctions), or be
  drawn dashed. Elements without an outline are placed from the AI's position;
  how well depends on the model pointing accurately (always shown for review).
  Very large single-style line groups (> 25k segments) are skipped with a warning.
- Excavation needs the founding depth from the notes; without it only the
  depth of the footing + blinding is measured (flagged). Provisional steel is a
  rate, not a takeoff.
- Overlapping elements (e.g. wall over slab) are flagged, not auto-resolved.
- Steel by the engineer's method is so far only in the command, not in the app. It needs vector text and lines, at least a
  few written dimensions, and one mesh for a whole floor; otherwise the lines are open. Stepped beam sections (`120/250X1000`)
  have open stirrups and side bars.
- Curves are approximated by one midpoint per Bézier segment.
- Accuracy on real projects is **unmeasured** until the benchmark below is run.

## Accuracy gate before retiring the DWG pipeline

Build a benchmark of 10–20 real projects with both the PDF and DWG-derived or
hand-measured quantities. Retire the DWG/layer-mapping path only if:

- median per-line error ≤ 5–10% on concrete and steel totals on ≥ 80% of projects,
- the scale is detected correctly on every sheet that carries elements,
- QS review time is clearly lower than today's layer-mapping workflow.

Otherwise keep DWG as the high-accuracy path and PDF as the quick-draft path.
