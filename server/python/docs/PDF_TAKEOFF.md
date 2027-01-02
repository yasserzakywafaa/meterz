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
AI review pass (PDF_TAKEOFF_REVIEW_PASS; default: only sheets that reviewChoice.ts flags)
        • flagged: scale mismatch, overlaps, fewer elements than tags, many unsure
          labels, several elements placed by the AI
        • review_overlay.py draws the computed takeoff over the sheet; the AI
          gets that image + the element table and lists real problems (wrong
          type, double counting, contradicted thickness, missed elements)
        • issues go on the draft (errors lower the element's confidence), then
          quantities are recomputed
   │
   ▼
Quantities (client)  ─► optional corrections, recompute (no AI) ─► Excel / Save to project
```

## Code first: what the AI still reads

Before any AI call the software reads the whole set: scale, beams, slab areas by printed thickness, columns, footings and the schedules
of all sheets (`rebar_reader.py` → `steelTakeoff/assemble.ts`, which returns `concrete` beside the steel records).

- A plan the software covers completely is not sent to the AI (`pdfTakeoff/codeReading.ts`, `notCovered`). It is covered when it has a
  scale from written dimensions and a title, every kind of element drawn on it was measured, every drawn column has a mark, and nothing
  else is on it: walls without a schedule, rafts, piles, ramps, ribbed or post-tensioned slabs, a plan for several floors. One missing thing sends the whole plan to
  the AI as before. A sheet is skipped when all its plans are covered and no other part of it could be a plan.
  `PDF_TAKEOFF_CODE_FIRST=false` turns this off.
- **The money follows the plans, not the pages** (`chooseSheets`): a 20-page PDF may have four plans. Each plan is counted once, also when
  its name is repeated in the title block. Sheets with open plans are read first; notes, details and schedules are read only to help with
  such plans and never count as "not read". What had to be left out is in `limited`, with file and page (`where`).
- **Schedules nobody recognised** (`scheduleReading.ts`): when marks on the plans have no row in any schedule, their steel would be zero. Only then the AI copies
  the cells of the table (pass `schedule_copy`, at most three sheets). Code leaves out every cell that is not printed on that sheet, reads
  the bars with `schedules.py` like any other table and calculates; the lines say that their row came from the AI.
- **Concrete from code** (`PdfQuantityCalculator.ts`, `codeConcrete`): footings and the plain concrete under them from the footing schedule, tie
  beams, columns and walls (section × storey height from the printed levels), beams below the slab, slabs by thickness, and their formwork. In a plan where the code measured an
  element, its figure replaces the shapes the AI labelled for that element. When only a few members of an element could not be
  measured, the figure is used and they are named (`concreteMissing`, the total is labelled partial); when more are missing, the element is left to the
  AI as a whole (`concreteGaps`). Result rows have `byCode: true` and `count`.
- Stairs are not measured in concrete when their thickness is not printed; the concrete total then has its label.

## Steel by the Meterz method

Steel is taken off bar by bar with fixed formulas. Code reads and calculates; the AI may only link:

```
PDF ─► rebar_reader.py (called per page by pdf_extractor.py → page.rebar)   facts, no weights
        scale from written dimensions · mesh notes · additional bars with length and width ·
        beams with spans · slab outline, openings, stairs, marked panels · column and footing
        marks · levels · slab thickness · schedules · notes · what could not be read
    ─► steelTakeoff/links.ts        app only: AI links by id what code could not link
    ─► steelTakeoff/assemble.ts     marks on plans + schedule rows of all sheets → records
    ─► steelTakeoff/edits.ts        app only: values corrected by a person in the review
    ─► steelTakeoff/calculator.ts   one formula per rule → kg
    ─► pdfTakeoff/steelForSet.ts    app only: into the BOQ, in place of the provisional steel it covers
```

- **AI links** (one call per plan that has something open, `PDF_TAKEOFF_STEEL_LINK_PASS`): the AI gets the plan picture with
  numbered items and answers with ids only, e.g. "set A3's length is text T12". Code reads the number from that printed
  text and refuses an id that is unknown, already used, of the wrong kind or too far away. Refused links are listed. The
  answer schema has no number field, so the AI cannot return a quantity. Linked lines are "estimated" and say so.
- **Decisions** (`steelTakeoff/decisions.ts`): what a person has to decide, the largest weight first. Three kinds: a rule
  awaiting confirmation (the weight that uses it, in the total), bars that are open (an indication from similar counted bars,
  shown as "about", never added to the total; null when there is nothing similar), and sections to compare. The command and
  the workbook lead with this list.
- **Assumed steel**: fifteen rules fill a gap the drawing leaves (`fillsGap` in `rulebook.ts`): the length of a bar without an L, top bars
  of marked slabs, common top bars, stirrups and side bars of stepped beams, inner column links, stairs, starters, short beam pieces, top bars near supports given without a length, ties through walls, a storey whose level is not printed (equal storeys between two printed levels). A line can also *rest* on such a rule (`rests`): a column bar whose storey height is assumed is itself assumed. Until such a rule is confirmed its lines
  have the status **assumed**: they have a weight, but in a sum of their own (`assumed_kg`, `assumed` by rule), never in `total_kg`. A
  total with assumed steel is labelled "partial". Confirming the rule on the steel rules page moves its steel into the total of every new or
  recalculated takeoff; a value typed by a person counts at once, for that takeoff. In the BOQ it is a line before the allowance, treated like it.
- **Allowance** (`steelTakeoff/allowance.ts`, `boq/allowanceLine.ts`): the indications of all open kinds together, rounded to two
  figures, on a line of its own beside the counted steel and as the last line of the BOQ (`allowance: true`). It is never added to a
  steel total, never compared with a client's BOQ and has a price only when someone types one. Kinds without a weight stay in its list.
- **Corrections** are one list of events (`pdfTakeoff/corrections.ts`): what, from what to what, where, why it was open, who and
  when, and the weight of the line before and after. The browser sends the list so far and the new inputs (`corrections`, `changes`); the
  server checks them, stamps time and signed-in name ("" for a visitor), applies the list to the drafts and returns it. Applying
  the same list again changes nothing. It is kept with the job (a reload restores it), saved with the project's BOQ, and is a
  sheet of the workbook. Recalculating needs no AI. A corrected line is "estimated" with "entered in the review"; a line taken
  out becomes open, so the total stays partial. **Corrections count for their own takeoff only: nothing learns from them, and no
  rule or default changes through them.**
- **Steel drawn only in sections** (bar notes outside every plan and table) is not taken off: code cannot tell a bar drawn
  again from one that is only there (parapet, kerb, beam without a mark). Each sheet with such notes is one open line, so the
  total stays partial. "Compared, nothing missing" (`sections`) closes that one line for that one sheet, with who and when, and
  can be undone (`sections_undone`); no other open line is touched. If the sections on the sheet are read differently later, the
  confirmation does not apply any more.
- **No double counting**: a part of a slab with its own bars has no general mesh (its bars are open when their direction is not
  printed). In the BOQ, an element whose main bars were read by this method has no provisional or mesh steel besides it. An
  element with only secondary bars read keeps the provisional rate for the rest (`rateKept`, with a remark); the bars that were read are always
  counted, so the headline, the elements and the bar sizes are one total.

- `steelTakeoff/rulebook.ts` is the single source of the formulas, notation and defaults. `yarn steel:rules`
  writes them into the Claude skill (`.claude/skills/steel-takeoff/references/rules.md`); a test fails if they differ.
- **Steel rules page** (admin settings, tab Steel rules; `/dashboard/steel-rules` leads there) opens with the **Meterz rule checklist**: every rule, those awaiting
  confirmation first. Confirming keeps who and when, can be undone, and changes the wording everywhere (`claim`, `rulesUsed`,
  BOQ notes, workbook). Every result carries `rulesVersion`; the review asks for the current one (`steel-rules-version`) when it is
  opened or looked at again and calculates again when it differs. Below the checklist the page shows every rule with its formula, inputs, defaults, source,
  confirmed mark and a worked example that the calculator works out. It is generated from the rulebook
  (`rulebookView.ts`); there is no second copy of a formula in the web app. Translations are found by their English text
  (`rulebookText.ts`), so a changed rule shows English until it is translated; a test fails until then.
- **What a confirmation covers**: the rule with its defaults as they were. Changing a default takes back the confirmation of every
  rule that uses it (`uses` in `rulebook.ts`), until it is confirmed again; the old value coming back is another change, not a
  confirmation. A title or note never does, nor saving a value that is the same. Every confirmation, undo and changed default is
  added to `log` in the same document with who and when, and shown with the rule. A confirmation carries the defaults its reader
  saw (`covers`) and is refused (409) when they changed meanwhile. The weight table and the laps and waste percentage belong to
  the rule "Total", which every counted line rests on (`rulesOfLine`), so changing them puts the whole total on an unconfirmed rule.
- **Edits**: admins can change a rule's title, note, confirmed mark and defaults, not its formula. Edits are kept with who and
  when in one document of the `steelRulebook` collection (`rulebookEdits.ts`), over the rulebook's own values. Every takeoff,
  recalculation, workbook and the demo read them (`currentRulebook()`), so the calculator, BOQ notes and Excel use the edited
  value, and the workbook lists what was changed. Saved BOQs stay as they were saved. A stored value that no longer
  fits is ignored with a warning; if the edits cannot be read at all, the takeoff fails instead of using other values.
  `yarn steel:takeoff` and the Claude skill have no database and always use the standard rulebook.
- **Opening the page to users later** (to read only): `STEEL_RULES_ACCESS=users` on the server and
  `STEEL_RULES_FOR_USERS: true` in `web/src/application/shared/app_constants.ts`. Changing rules stays with admins.
- Every line is **read** (all numbers printed), **estimated** (a measured length or area, or a default) or **open**
  (something is missing; never in the total), or **assumed** (see above; beside the total).
- A total with open or assumed lines is labelled "partial" by the calculator, and no option removes the label.
- The result is never called accurate until every rule it uses is confirmed **and** it was checked against a reference total for the
  same drawings. Until then: "Follows the Meterz method. Some of its rules are awaiting confirmation." or, with all rules
  confirmed, "... with confirmed rules. Not checked against a reference total."
  The rules for columns, footings, tie beams, counted additional bars and the eleven that fill a gap are awaiting confirmation.

```bash
cd server && yarn steel:takeoff plans.pdf schedules.pdf [--out steel.xlsx] [--json steel.json]
```

The workbook has live formulas. No AI and no API key are needed. The app makes the same workbook from the reviewed drafts.

Build plan:

| Phase | Content | State |
|---|---|---|
| 1 | Rulebook, calculator, command, skill | built |
| 2 | Reading bars, schedules, beams, areas and scale from the PDF | built |
| 3 | AI links what code cannot link (never a weight) | built |
| 4 | Steps and results in the app; replaces the provisional steel where it covers an element | built |
| 5 | Scanned and messy sheets | out of scope |

The AI links were tested with recorded answers. A test with the real model is still to come.

## User flow

1. Drop one or more `.pdf` files → **Get quantities**. DWG files and models can go in the same upload: they are read on their own and give a second result.
2. **Reading** (`TakeoffProgressPanel.tsx`): one bar, one sentence. The steel needs no AI, so it is shown first while the
   concrete is still being measured. The page can be closed; the takeoff is found again on coming back (`store/jobMemory.ts`).
3. **Quantities** (`components/Quantities.tsx`) open by themselves and ask nothing:
   - **Download PDF**, **Download Excel**, **Create link** (demo) and **Save to project** (on the demo: create an account to save);
   - counted steel with its "Partial" label, **assumed** steel as a figure of its own, concrete with its label. kg/m³ is shown only when
     neither figure is partial;
   - *Your drawings* (`drawings/`): one tab per drawing and one per element. The chosen element takes its colour, the rest is dimmed, and its
     bars, sizes and volumes stand beside it; a bar set can be corrected there. The places come from `services/drawings/`, in the first
     result only (not on a recalculation: the page keeps them);
   - the BOQ, steel by element and bar size, and what is assumed or missing (`NotCounted.tsx`): each rule that assumes something with its
     weight, then each open kind with its reason and its rough weight or "not known yet";
   - folded: *Correct a number* (`PdfReviewStep/Corrections.tsx`): scales, heights and sizes that are missing, and the record of corrections.
     Every correction recalculates without AI. *How it was measured*: what the totals rest on;
   - a comparison with the client's BOQ, with the usual reasons for a gap.

What the numbers on screen promise (`BulkUpload/resultFacts.ts`, `steelSteps.ts`, tests in `web/tests/`):

- Rows add up to the total shown: `roundToTotal` gives the last cent to the rows with the largest remainder. The server
  does the same for the steel lines of the BOQ. Calculated values are never rounded.
- Concrete that is missing, partly measured or of low confidence has a label wherever its total stands (`ConcreteLabel`).
- `steel.basis_kg` splits the total by where a weight comes from (printed or measured/default) and whether its rules are
  confirmed. Each kilogram is in one part. `estimated_kg` and `unconfirmed_kg` overlap and must not be shown side by side
  without saying so.

## API

A takeoff makes one AI call per sheet, per plan sheet and per review (20+ calls for a 12-sheet
set, several minutes), longer than the hosting proxy keeps a request open. So it runs as a job
(`server/src/services/qtoJobs.ts`): the job and its progress are stored in MongoDB (`takeoffs`),
the uploaded files and the gzipped result as private objects in S3, where they stay with the project
(outside a project 1 day, demo 30 days). A heartbeat every 30 s keeps a running job alive; a job without
one for 2 minutes, for example after a restart, is run again once from its stored files, then reported as failed. Progress is weighted by stage (read 10 %, sheets 30 %,
plan views 30 %, steel links 10 %, review 15 %, BOQ 5 %) and never goes back. `step` counts the sheets of the
current stage. The web app shows one panel for the whole takeoff with the time so far (`TakeoffProgressPanel.tsx`).

Strict JSON schemas: the provider allows at most 16 union-type ("x or null") fields per schema, so
sheet-pass fields that may be absent are plain numbers/strings where 0 / "" mean "not written"
(`countUnionFields` is tested). If a provider still rejects strict mode, that schema switches to
`json_object` for the rest of the process and the provider's error text is logged.


| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/v1/qto/pdf-takeoff` | multipart: `pdfFiles[]`, optional `tenderReferenceId`, `submissionDeadline`, `discipline`, `options` (JSON), `projectId` | Auth required. Starts a background job and responds **202** `{ job }` at once (409 `{ job }` if one is already running for the user) |
| GET | `/api/v1/qto/jobs/:jobId` | — | Owner only. `{ job: { jobId, status: queued\|running\|done\|failed, progress: { stage, percent, message, step: { done, total }, files: [{ fileName, percent }] }, error } }`. Polled every 3 s; exempt from the rate limit |
| GET | `/api/v1/qto/jobs/:jobId/result` | — | Owner only, when done. Gzipped JSON: `AggregatedBoqResult` + `pdfTakeoff: { model, files: [{ fileName, draft, elements, pageScales, warnings }] }` |
| GET | `/api/v1/qto/jobs/active?projectId=` | — | The user's running takeoff (the QTO tab resumes it after a reload) |
| POST | `/api/v1/qto/pdf-takeoff/recompute` | multipart text fields: `drafts` (JSON array of drafts), optional `options` + tender fields | Auth required. No AI call. Send drafts without `previewImage`. 400 when the steel facts in a draft are malformed |
| GET | `/api/v1/dashboard/steel-rulebook?lang=en\|ar\|de\|fr` | — | The steel rules page. Admins only, unless `STEEL_RULES_ACCESS=users` |
| PUT | `/api/v1/dashboard/admin/steel-rulebook/rules/:ruleId` | `{ title?, note?, confirmed?, settings?: { key: value } }`, `null` = back to the rulebook | Admins only. Answers with the whole page; 400 with the reason when a value does not fit |
| POST | `/api/v1/qto/boq-pdf` | as the workbook below | Auth required. The BOQ as a PDF. Public twin under `/api/v1/demo/qto/` |
| POST | `/api/v1/qto/workbook` | as recompute, or `items` (JSON) for a DWG/BIM takeoff | Auth required. One `.xlsx`: BOQ, steel with live formulas, corrections. Public twin under `/api/v1/demo/qto/` |

The result also carries `steel` (every line with formula, status, reason and place on the sheet; totals, open items, remarks;
`null` when nothing was read) and, with the first result only, `drawings` (each sheet with the place of its elements, for the Drawing explorer).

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
| `PDF_TAKEOFF_REVIEW_PASS` | `flagged` | AI checks the computed takeoff drawn over the sheet: `flagged` sheets only, `all`, or `false` |
| `PDF_TAKEOFF_MAX_SHEETS` | `60` | Sheets of one takeoff the AI reads, plans first (demo: `DEMO_MAX_SHEETS`, `20`). The steel reader reads every sheet |
| `AI_DEMO_LIMIT_USD` / `AI_DEMO_LIMIT_USD_CAD` | `4` / `1.5` | What the AI of one demo takeoff may cost at most: a PDF set / a DWG or a model |
| `AI_DEMO_LIMIT_USD_PER_SHEET` | `0.5` | A PDF demo gets this much for each plan the AI has to read, up to the limit above |
| `DEMO_KEEP_RESULTS_DAYS` | `30` | How long the files and the result of a demo takeoff are kept in S3; a daily job deletes them |
| `AI_DEMO_LIMIT_USD_PER_DAY` | `60` | All demo takeoffs of the last 24 hours together. After that they carry on with what the software reads |
| `PDF_TAKEOFF_CODE_FIRST` | `true` | A plan the software reads completely is not sent to the AI |
| `AI_LIMIT_USD` / `AI_LIMIT_USD_PER_SHEET` | `15` / `0.5` | A signed-in user: a whole takeoff at most / for each plan the AI has to read (DWG: each view) |
| `AI_MODEL_<PASS>` / `AI_EFFORT_<PASS>` | – | Another model or thinking level for one pass; names in `services/ai/router.ts` |
| `AI_LIGHT_MODEL` | – | A cheaper model that answers sheet reading, steel links and the two checking passes first. Code checks its answer; only when that fails is the usual model asked. Empty: one model for everything |
| `AI_STORE_ANSWERS` / `AI_KEEP_ANSWERS_DAYS` | `true` / `30` | Same sheet and same question: the stored answer is used |
| `AI_KEEP_COSTS_DAYS` | `180` | How long the cost of a run is kept (`aiRuns`) |
| `TAKEOFFS_PER_HOUR` / `TAKEOFFS_PER_DAY` | `10` / `40` | Takeoffs one signed-in user can start |
| `PDF_TAKEOFF_STEEL_LINK_PASS` | `true` | AI links steel items that code could not link (ids only). `false`: they stay open |
| `STEEL_RULES_ACCESS` | `admins` | Who may read the steel rules page: `admins` or `users` (everyone signed in) |
| `PDF_TAKEOFF_CACHE` | `true` | Reuse the extraction of an identical file for 6 h |
| `PDF_TAKEOFF_WORKERS` | min(4, CPUs) | Sheets extracted in parallel processes |

Cost: nothing for sheets and plans the software covers (see "Code first"). Otherwise one vision call per sheet, one per measurable plan view (tiles ≤ ~2000 px each), one link call per plan with open
steel and one review call per flagged sheet. Every call is recorded with its pass, model, tokens and cost, and the run with its sum
(`services/ai/run.ts`, MongoDB `aiRuns`, log line `[AI] …`). Before a call the run checks what is left of its limit. At the limit
it stops asking: what was not read is in `limited` and named on the page, and the steel is not affected because code reads it. The
demo limit is never passed by estimate. Demo takeoffs are listed for admins under Admin → Demos, each with its AI calls, models,
tokens and approximate cost; for that a demo run is recorded also without AI calls and when it failed, without file names. For signed-in users the last plan that was begun is finished, so a run can pass its limit by
about one plan reading. The low thinking level of the link and review passes has not been measured against the earlier setting.

A result says where its AI answers came from: `aiAnswers: { total, stored }` (first result only; left out when no AI was needed). The
quantities page shows a note when stored answers were used; the quantities themselves are always calculated again.

Cheaper model first (`services/ai/escalate.ts`, off until `AI_LIGHT_MODEL` is set): an answer counts only when it passes the checks in
`pdfTakeoff/answerChecks.ts` (every view of the sheet is there, a scale is one printed on the sheet, the schedule marks were read,
no unknown ids) or, for the links, when code applies more links than it refuses. Otherwise the usual model answers the whole question
again. Plan labels are never asked of the cheaper model. The cost record lists each pass asked twice and why (`escalated`). No model
was measured for this yet.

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

## Drawing styles the reader knows besides the usual one

- Sheets dimensioned in centimetres (`pdf_takeoff/notation.py`), also for beam sizes and slab notes such as `SLAB THICKNESS 15cm`.
- Beams marked by frame, schedules whose ruling is slightly crooked, and a floor spread over two sheets (one with the outlines, one with the bars): its beams are counted once.
- A title that lists its floors ("GROUND, 1st, 2nd and roof") is repeated for the floors it names.
- On foundation plans a bar takes a width only from an arrow of its own; a counted bar with a printed length uses that length.
- A print scale measured from the dimensions is used for every shape of the view.

## Sample drawings of the demo

`services/demoSamples/`: a clear and a complex set from one real building, "G+4 Story Building: Structural Design & Analysis"
(MIT License, Copyright (c) 2026 Zia Bakhteyari). The PDFs, the licence and the prepared results are on S3 (`HOST_AWS_*`), under
`<assets folder>/samples/`. `yarn samples:build <folder>` makes the results in replay mode, `yarn samples:publish <folder>` uploads
everything. `DEMO_SAMPLES_DIR` reads them from a local folder instead (development).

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
- Steel by the Meterz method needs vector text and lines, at least a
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
