# Automated BOQ – Workflow and user journey

This document describes the **Automated BOQ** feature: logic, data flow, and user journey from project setup to tender-ready export.

---

## Overview

The workflow connects: **project context** → **DWG upload & quantity takeoff (extract + calculate)** → **AI description mapping** → **live pricing** → **budget analysis** → **tender export**. Each step is optional; you can stop after any phase (e.g. after pricing for a quick “automated BOQ in minutes”).

---

## 1. Project settings and context

**Purpose:** Give the project a persistent context that drives AI and pricing (location, budget, risk, price URLs, SMM).

**User journey:**

- Open a project → **Settings** tab.
- Set **location** (country/region, currency, e.g. Egypt / EGP).
- Set **project type** (e.g. high-rise, villa, hospital).
- Set **budget** (target cost in project currency).
- Set **risk profile** (low / medium / high) or override **contingency %**.
- Choose **SMM** (e.g. NRM2, CESMM4, custom) for description style.
- **Save** → settings are stored on the project.

**Technical:** `Project.settings` (`ProjectSettingsEmbedded`): `location`, `projectType`, `budget`, `riskProfile`, `contingencyPercent`, `smm`. PATCH/update project API persists `settings`.

---

## 2. Resource library

**Purpose:** Define reusable resources (material, labor, plant) so rates can be built from “material + labor + overhead” and optionally linked to price URLs.

**User journey:**

- In the same project → **Settings** tab → **Resources** section (or sub-tab).
- Add resources: **name**, **type** (material / labor / plant), **unit**, optional **price URL** (`defaultPriceUrl`), optional **default rate** (`defaultRate`).
- Edit or delete existing resources.
- Resources may originate from the workspace library and are copied to the project on creation.
- **Save** → resources are stored with the project.

**Technical:** `Project.resources` (array of `Resource`). Each `Resource` has `_id`, `name`, `type`, `unit`, optional `defaultPriceUrl` (for live pricing), optional `defaultRate` (fallback), and optional `sourceWorkspaceId`. The pricing engine maps BOQ items to resources by `resourceId` or description/unit matching and uses the resource URL or default rate for rate buildup.

---

## 3. Quantity takeoff: DWG upload, layer mapping, extraction, and calculation

**Purpose:** Extract geometric and textual data from DWG/DXF drawings, compute quantities (concrete, steel), and merge results into a single BOQ ready for pricing and export.

**User journey — 3-step flow:**

### Step 1: Stage Files

1. **Open the project** → **Quantity Takeoff** tab.
2. **(Optional)** Fill **tender form** fields: tender reference ID, submission deadline, discipline.
3. **Upload files:**
   - **DWG or DXF:** drag-and-drop or select one or more drawing files (up to 30).
   - **ZIP:** upload a single ZIP archive; the server extracts and processes each file inside (ZIP skips the Layer Mapping step).
4. **Review staged files** in the list; remove any or clear all, then click **Start processing**.

### Step 2: Map Layers

5. **Pre-scan runs:** the server performs a fast layer-only scan of all uploaded files and returns a layer inventory (name, entity count, entity types, auto-detected material, thickness/diameter hints) — no quantity math yet.
6. **Layer Mapping table** is shown with one row per unique layer found across all files:

   | Layer Name | Entity Count | Entity Types | Auto-Detected | Assign As | Thickness (mm) | Diameter (mm) | Element Type |
   |---|---|---|---|---|---|---|---|

7. **Review each layer:**
   - **Assign As** dropdown: Concrete / Steel / Deduction / Annotation / Ignore. All layers must be assigned — the Run QTO button stays disabled while any layer is "Unknown".
   - **Thickness**: shown for concrete/deduction layers. Pre-filled from layer name hints; required for concrete layers without a hint in the name.
   - **Diameter**: shown for steel layers. Pre-filled from layer name hints; must be confirmed if no hint was found.
   - **Element Type**: optional hint (slab / wall / beam / column / foundation / etc.) that drives per-element uplift factor selection.
8. **Read rebar callouts (text mining)** — ON by default. Bar-set tags (`T12-150` + `L=` + spread), counted bars (`3T16T&B` next to a drawn bar) and slab meshes (`T12@150 B` inside a slab outline) are measured and added to steel totals; callouts that would need an assumed span or length are listed for review only.
   - **QS checks & AI review** (results page): rule checks run on every DWG with callouts (slab outline not closed, repeated plans with different slab areas, steel rate per m², unmeasured callouts, beams tagged but not detailed). The takeoff is then drawn over the plan with an id on every item and a vision model reviews each view; its findings are flags with the drawing text that supports them. Dismiss what does not apply; a proposed typical-floor multiplier only changes the steel when you click **Apply**. The overlay images can be opened from the panel.
9. Click **Run QTO** to submit the full QTO with all confirmed layer assignments.

### Step 3: View Results

10. **Confidence Report** (collapsible panel at top of results) summarises all assumptions made:
    - Unit Detection confidence (high/medium/low from DWG header)
    - Layer Classification: how many layers were user-mapped vs auto-detected
    - Concrete Thickness: counts per source (layer name / user override / default)
    - Steel Diameter: counts per source (layer name / user override / 16mm default)
    - Auto-Reclassified entities (lines reclassified as steel by length)
    - Overlap Warnings (potential double-counting between layers)
    - Void Deductions applied
    - Text Mining status
11. **Aggregated BOQ** table: merged line items (description, quantity, unit) from all successful files.
12. **Summary cards:** total concrete (volume m³, weight tonnes, area m²) and total steel (length m, weight tonnes).
13. **Save to project:** click **Save to project** so the merged BOQ is written to the current project.
14. **BOQ tab:** switch to the **BOQ** tab to see the populated items; rate/amount stay empty until you run **Fill rates from prices** (see §5).

**What gets extracted and calculated:**

- **From the drawings:**
  - **Units:** detected from the DWG header or heuristics (mm, cm, m, inches, feet) and normalized (e.g. to meters).
  - **Concrete:** user-assigned layers → polyline areas → volumes (m³), area (m²), weight (tonnes). Thickness priority: user override → layer name hint → element default. Deduction-type layers subtract void areas from enclosing concrete elements.
  - **Steel/rebar:** user-assigned layers → line lengths → weight (tonnes). Diameter priority: user override → layer name hint → explicit 16mm default (tracked). Per-element-type uplift factors applied (configurable in Project Settings). Text annotations optionally reviewed.
  - **Filtering:** annotation, ignore, and grid layers are excluded.
- **Aggregation:** Items from all processed files are merged by **description + unit**: same line has quantities summed; item numbers are renumbered into a single BOQ.

**Technical:** Client: **Quantity Takeoff** tab → `BulkUploadFeature` (Stepper: Stage → Map Layers → Results); pre-scan via `POST .../qto/pre-scan`; full QTO via `POST .../qto/bulk-upload` (with `overrides` JSON field) or `POST .../qto/process-zip`. Server: `QtoService.prescanMultipleFiles()` for layer inventory; `QtoService.processMultipleFiles(overrides)` passes `--layer-map`, `--thickness-map`, `--diameter-map`, `--uplift-map`, `--text-mining` args to Python subprocess. Python: `ezdxf` + LibreDWG; see `server/python/docs/README.md` for parser CLI flags, layer conventions, and confidence metadata.

**Void/Opening Deductions:**
Assign any layer as `Deduction` in the Layer Mapping table. Closed polylines on deduction layers are subtracted from enclosing concrete element areas via centroid point-in-polygon test. The number of deductions applied is reported in the Confidence Report.

**Steel Uplift Factors:**
Configure per-element steel uplift percentages in **Project Settings → Steel uplift factors** (Slab, Beam, Column, Wall, Foundation, Default). These replace the old flat 27.5% uplift and are automatically included in QTO requests as `upliftMap`.

### Alternative: PDF drawings with AI takeoff

Upload **vector PDF** drawings instead of DWG/DXF (they cannot be mixed in one run). The flow becomes **Stage Files → Review AI Takeoff → Results**:

1. **Run AI Takeoff:** the server extracts closed shapes, text and scale text from each sheet (Python + PyMuPDF, pages in parallel, cached). All uploaded files are read as **one drawing set**: the AI first reads every sheet (views, scales, schedules, levels, section heights, general notes), then labels each plan view with that whole-set context — the numbered shapes (slab, wall, column, opening, …), dashed lines (beams, strip footings), written thicknesses/heights/widths, the storey height of the plan, mesh callouts — and points at elements it can see that have no outline (software draws them at the scheduled size). Finally the AI checks the computed takeoff drawn over each sheet. The model never measures; areas and volumes are computed from the PDF geometry.
2. **Review AI Takeoff:** opens in **Simple mode**: totals, a confidence badge, up to five one-click fixes (storey height for columns/walls, accept/reject AI-placed elements) and a box to compare with the engineer's own steel/concrete figures. **Engineer mode** (switch at the top) shows one card per sheet with the drawing (coloured = measured, dashed = AI-placed or unused), the scale status (verified against written dimensions / not cross-checked / mismatch / missing), AI check issues and an editable element table (feet-inches on imperial drawings). Fix types, enter heights for columns/walls marked **needs height** (not counted until entered), accept or reject AI-placed elements, untick elements, click an unused outline or **draw** an area/line to add one, change the scale, then **Recalculate** (no AI call) and **Confirm & view BOQ**.
3. **Results:** same Confidence Report (scale, labelling, thickness sources, overlaps, deductions), merged BOQ and **Save to project**.

Sheets without a scale are not measured. Thickness defaults (slab 200 mm, beam depth 500 mm, foundation 500 mm) are flagged low-confidence; a default storey height is never counted. The same plan on two sheets is counted once and typical floors are multiplied. Steel comes from bar schedules (no uplift) and mesh callouts (with the project's uplift factors); types with neither get a clearly labelled provisional kg/m³ line. The BOQ also lists formwork, blinding, excavation and backfill.

**Technical:** `POST .../qto/pdf-takeoff` (multipart `pdfFiles`, optional `options` JSON) starts a background job (`qtoJobs.ts`); the page polls `GET .../qto/jobs/:jobId` every 3 s, the progress bar moves per sheet with a message ("Read sheet 5 of 12"), and the result comes from `.../result`; reloading the page resumes the running takeoff → `PdfTakeoffService.processPdfFiles()` → `pdfTakeoff/pdfExtractor.ts` (spawns `python/pdf_takeoff/pdf_extractor.py`) → `pdfTakeoff/sheetLabeller.ts` (OpenRouter, `OPENROUTER_VISION_MODEL_NAME`) → `pdfTakeoff/PdfQuantityCalculator.ts`. Review edits go to `POST .../qto/pdf-takeoff/recompute`. Details: `server/python/docs/PDF_TAKEOFF.md`.

---

## 4. Smart Mapper (AI descriptions)

**Purpose:** Turn raw QTO descriptions into SMM-compliant BOQ descriptions; user reviews and approves.

**User journey:**

- In **BOQ** tab, click **Generate descriptions**.
- AI returns suggested descriptions per item (using project SMM and context).
- Review table: **current description** | **suggested description** | **Accept** (or edit).
- **Apply all** (or accept individually) → BOQ item descriptions are updated and saved.

**Technical:** `POST .../boq/suggest-descriptions`; `BoqDescriptionService` uses OpenRouter with a JSON-shaped prompt; suggestions are applied only on “Apply”.

---

## 5. Pricing engine

**Purpose:** Fill **rate** and **amount** using: (1) live prices from project/resource URLs, (2) resource library, (3) rate formula (e.g. material + labor + contingency).

**User journey:**

- In **BOQ** tab, click **Fill rates from prices**.
- Server fetches content from each resource's `defaultPriceUrl`, uses AI to extract a numeric unit price from the fetched page text, maps BOQ items to resources (by `resourceId` or description/unit match), computes rate with contingency (`rate = unitPrice * (1 + contingency%)`), calculates `amount = quantity * rate`, and persists the updated BOQ.
- If a resource has no URL or price extraction fails, the resource's `defaultRate` is used as fallback.
- Table refreshes with rates and amounts filled where a mapping/price was found.

**Technical:** `PriceFetchService.getPricesForResources` (fetch resource URLs + `extractPriceFromText` via AI), `BoqPricingService.runBoqPricing` (resource matching via `findResourceForItem`, contingency from `getContingencyPercent`, persists via `updateProjectBoq`); `POST .../boq/price`.

---

## 6. Financial Advisor

**Purpose:** After BOQ is priced, show budget vs total, top cost drivers (Pareto), and optional value-engineering suggestions.

**User journey:**

- In **BOQ** tab, **Financial summary** card appears when BOQ has items: **total**, **budget**, **variance** (amount and %), **Within budget** / **Over budget**.
- **Pareto** table: top items by cost with cumulative %.
- **Suggestions to reduce cost**: expand section → **Get suggestions** → AI returns alternatives (e.g. substitute materials, scope reduction) with optional estimated savings; user reads (no auto-apply).

**Technical:** `GET .../boq/financial-summary` (summary + Pareto), `POST .../boq/value-engineering` (AI suggestions); `FinancialAdvisorService`.

---

## 7. Tender pack export

**Purpose:** One-click export of a professional, multi-sheet tender pack.

**User journey:**

- **Export Excel** → single-sheet BOQ (existing behavior).
- **Export Tender Pack (detailed)** → multi-sheet XLSX: **Cover** (project name, tender ref, date, total), **Summary** (total), **BOQ** (full items).
- **Export PDF** → single-document BOQ.

**Technical:** `GET .../boq/export/xlsx?template=detailed`; `BoqExportService.generateBoqTenderPackXlsx(project, 'detailed')`.

---

## End-to-end user journey (summary)

1. Create project → open it.
2. **Settings:** location, type, budget, risk, contingency %, SMM, optional steel uplift factors → Save.
3. **Resources:** add materials/labor/plant with units and optional price URLs/default rates → Save.
4. **Quantity Takeoff:**
   a. Upload DWG/DXF (or ZIP) → optional tender form → **Start processing**; or upload vector PDFs → **Run AI Takeoff**.
   b. *(DWG/DXF only)* **Map Layers**: confirm each layer's material, thickness/diameter, and element type → **Run QTO**.
      *(PDF only)* **Review AI Takeoff**: check scale, element types, thicknesses/heights → **Recalculate** → **Confirm & view BOQ**.
   c. Review **Confidence Report** + aggregated BOQ and summary → **Save to project**.
5. **BOQ:** **Generate descriptions** → review → **Apply all**.
6. **BOQ:** **Fill rates from prices** → rates/amounts updated.
7. **BOQ:** Review **Financial summary** and **Pareto**; optionally **Get suggestions** (value engineering).
8. **BOQ:** **Export Tender Pack (detailed)** or Export Excel/PDF.

---

## Key files (reference)

| Area        | Files |
|------------|--------|
| Types      | `server/src/models/types/project.ts` (`Project`, `ProjectSettingsEmbedded`), `resource.ts` (`Resource`), `boq.ts` (`BoqItem`, `BoqDocument`, `QtoSummaryEmbedded`, `TenderInfoEmbedded`) |
| Services   | `QtoService` (DWG processing, `mergeBoqItems`, `aggregateResults`), `PdfTakeoffService` + `pdfTakeoff/` (PDF + AI takeoff), `BoqDescriptionService`, `PriceFetchService`, `BoqPricingService`, `FinancialAdvisorService`, `BoqExportService` (tender pack), `projectService` |
| Client     | **Quantity Takeoff** tab + `BulkUploadFeature` (file drop, staging, tender form, aggregated results, Save to project); Settings tab + `ProjectSettingsForm`, `ProjectResourcesForm`; BOQ tab + `ProjectBoqView` (descriptions, pricing, financial summary, Pareto, value engineering, export buttons) |
| Python QTO | `server/python/dwg_parser` (ezdxf, LibreDWG); `server/python/docs/README.md`; `server/python/pdf_takeoff` (PyMuPDF); `server/python/docs/PDF_TAKEOFF.md` |

## API endpoints (BOQ workflow)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/qto/pre-scan` | Fast layer inventory (multipart, `dwgFiles`) — returns layer names, entity counts, auto-detected materials, hints |
| POST | `/api/v1/qto/bulk-upload` | Upload DWG/DXF files (multipart, `dwgFiles` + optional `overrides` JSON field) |
| POST | `/api/v1/qto/process-zip` | Upload ZIP archive of CAD files (multipart, `zipFile` + optional `overrides` JSON field) |
| POST | `/api/v1/qto/pdf-takeoff` | AI takeoff from vector PDFs (multipart, `pdfFiles` + optional `options` JSON, `projectId`) — starts a background job, responds 202 `{ job }` |
| GET | `/api/v1/qto/jobs/:jobId` | Job status and progress (stage, percent, message, per file); polled every 3 s |
| GET | `/api/v1/qto/jobs/:jobId/result` | Finished job's result: aggregated result + reviewable drafts |
| GET | `/api/v1/qto/jobs/active` | The user's running takeoff (`?projectId=`), to resume after a reload |
| POST | `/api/v1/qto/pdf-takeoff/recompute` | Recompute quantities from reviewed drafts (multipart text field `drafts`; no AI call) |
| POST | `/api/v1/dashboard/projects/create` | Create project |
| GET | `/api/v1/dashboard/projects/get-user-projects` | List user projects |
| GET | `/api/v1/dashboard/projects/get-project-by-id` | Get project by ID |
| PUT | `/api/v1/dashboard/projects/update/:projectId` | Update project (settings, resources, etc.) |
| DELETE | `/api/v1/dashboard/projects/delete/:projectId` | Delete project |
| PUT | `/api/v1/dashboard/projects/:projectId/boq` | Save BOQ to project |
| POST | `/api/v1/dashboard/projects/:projectId/boq/suggest-descriptions` | AI description suggestions |
| POST | `/api/v1/dashboard/projects/:projectId/boq/price` | Run pricing engine |
| GET | `/api/v1/dashboard/projects/:projectId/boq/financial-summary` | Budget analysis + Pareto |
| POST | `/api/v1/dashboard/projects/:projectId/boq/value-engineering` | AI value engineering suggestions |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/xlsx` | Export XLSX (query `?template=detailed` for tender pack) |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/pdf` | Export PDF |
