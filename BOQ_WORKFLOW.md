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
- For projects made in a workspace, resources may originate from the workspace library and are copied to the project on creation. A workspace is optional: without one the project starts with an empty list, and there are no knowledge base suggestions.
- **Save** → resources are stored with the project.

**Technical:** `Project.resources` (array of `Resource`). Each `Resource` has `_id`, `name`, `type`, `unit`, optional `defaultPriceUrl` (for live pricing), optional `defaultRate` (fallback), and optional `sourceWorkspaceId`. The pricing engine maps BOQ items to resources by `resourceId` or description/unit matching and uses the resource URL or default rate for rate buildup.

---

## 3. Quantity takeoff: DWG upload, layer mapping, extraction, and calculation

**Purpose:** Extract geometric and textual data from DWG/DXF drawings, compute quantities (concrete, steel), and merge results into a single BOQ ready for pricing and export.

**User journey — 3-step flow:**

### Step 1: Stage Files

1. **New takeoff** (the project is made from the files), or the **Quantity Takeoff** tab of a project.
2. **Upload files:**
   - **DWG or DXF:** drag-and-drop or select one or more drawing files (up to 30).
   - **ZIP:** upload a single ZIP archive; the server extracts and processes each file inside. A ZIP with only bar schedules (Excel / CSV) works too.
   - **Revit:** a `.rvt` file gives concrete, but not the sizes of its bars. Export the rebar schedules from Revit to Excel or CSV and add them; for exact slab volumes export IFC.
3. **Review staged files** in the list; remove any or clear all, then click **Get quantities**.

### Step 2: Takeoff runs

5. Processing starts straight away: there is no layer-mapping step any more. Layers are classified from their names (NCS prefixes, element words) and the hybrid takeoff (AI reads the drawing, code measures). A short review (files read, what was measured) comes before the results. `/demo` shows the same steps without login or saving.
6. **Revit rebar schedules:** `.xlsx` / `.csv` schedules exported from Revit can be dropped in with the model or drawings; their steel replaces the measured steel for the elements they cover (see CLAUDE.md).
7. **Client's BOQ:** on the results page, upload the client's BOQ (xlsx/csv) to compare steel and concrete per element group.
8. **Read rebar callouts (text mining)** — ON by default. Bar-set tags (`T12-150` + `L=` + spread), counted bars (`3T16T&B` next to a drawn bar) and slab meshes (`T12@150 B` inside a slab outline) are measured and added to steel totals; callouts that would need an assumed span or length are listed for review only.
   - **QS checks & AI review** (results page): rule checks run on every DWG with callouts (slab outline not closed, repeated plans with different slab areas, steel rate per m², unmeasured callouts, beams tagged but not detailed). The takeoff is then drawn over the plan with an id on every item and a vision model reviews each view; its findings are flags with the drawing text that supports them. Dismiss what does not apply; a proposed typical-floor multiplier only changes the steel when you click **Apply**. The overlay images can be opened from the panel.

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
12. **Steel first:** steel (t), concrete (m³) and kg/m³, steel by element and bar size; the Confidence Report and other measurement panels sit under **How it was measured**.
13. **Save to project:** click **Save to project** so the merged BOQ is written to the current project.
14. **BOQ tab:** switch to the **BOQ** tab to see the populated items; rate/amount stay empty until you run **Fill rates from prices** (see §5).

**What gets extracted and calculated:**

- **From the drawings:**
  - **Units:** detected from the DWG header or heuristics (mm, cm, m, inches, feet) and normalized (e.g. to meters).
  - **Concrete:** user-assigned layers → polyline areas → volumes (m³), area (m²), weight (tonnes). Thickness priority: user override → layer name hint → element default. Deduction-type layers subtract void areas from enclosing concrete elements.
  - **Steel/rebar:** user-assigned layers → line lengths → weight (tonnes). Diameter priority: user override → layer name hint → explicit 16mm default (tracked). Per-element-type uplift factors applied (configurable in Project Settings). Text annotations optionally reviewed.
  - **Filtering:** annotation, ignore, and grid layers are excluded.
- **Aggregation:** Items from all processed files are merged by **description + unit**: same line has quantities summed; item numbers are renumbered into a single BOQ.

**Technical:** Client: **Quantity Takeoff** tab → `BulkUploadFeature` (files → reading → quantities); full QTO via `POST .../qto/bulk-upload` (with `overrides` JSON field) or `POST .../qto/process-zip`. Server: `QtoService.prescanMultipleFiles()` for layer inventory; `QtoService.processMultipleFiles(overrides)` passes `--layer-map`, `--thickness-map`, `--diameter-map`, `--uplift-map`, `--text-mining` args to Python subprocess. Python: `ezdxf` + LibreDWG; see `server/python/docs/README.md` for parser CLI flags, layer conventions, and confidence metadata.

**Void/Opening Deductions:**
Layers named as openings/voids are deductions. Closed polylines on deduction layers are subtracted from enclosing concrete element areas via centroid point-in-polygon test. The number of deductions applied is reported in the Confidence Report.

**Steel Uplift Factors:**
Configure per-element steel uplift percentages in **Project Settings → Steel uplift factors** (Slab, Beam, Column, Wall, Foundation, Default). These replace the old flat 27.5% uplift and are automatically included in QTO requests as `upliftMap`.

### Alternative: PDF drawings with AI takeoff

Upload **vector PDF** drawings instead of DWG/DXF, or together with them in one upload (each kind is a takeoff of its own). The flow is the same: **files → reading → quantities**, with no decision before the numbers:

1. **Get quantities:** the server extracts closed shapes, text and scale text from each sheet (Python + PyMuPDF, pages in parallel, cached). All uploaded files are read as **one drawing set**. Plans the software can read completely (scale, beams, slabs, columns, footings, schedules) are measured without AI. For the others the AI first reads every sheet (views, scales, schedules, levels, section heights, general notes), then labels each plan view with that whole-set context — the numbered shapes (slab, wall, column, opening, …), dashed lines (beams, strip footings), written thicknesses/heights/widths, the storey height of the plan, mesh callouts — and points at elements it can see that have no outline (software draws them at the scheduled size). Finally the AI checks the computed takeoff drawn over the sheets where something looks wrong. The steel is read by code and shown while the concrete is still being measured. The model never measures; areas and volumes are computed from the PDF geometry.
2. **Quantities** open by themselves, and the bill of quantities is ready. Nothing is asked. Every number is one of three: **counted** (printed or measured; the total), **assumed** (a value is missing and a Meterz rule fills it in; its own figure, never added to the counted one) or **missing** (listed by element, without a number, or with a rough allowance that is never added). At the top: **Download PDF**, **Download Excel**, **Create link** (demo) and **Save to project**.
3. **Your drawings:** one tab per drawing, one per element (footings, tie beams, columns, walls, beams, slabs, stairs). The chosen element is shown in its own colour with the rest dimmed, and its bars, sizes and volumes stand beside it. A bar set can be corrected there.
4. **Below:** the BOQ, steel by element, what is assumed or missing; folded: *Correct a number* (recalculated without AI, recorded, for this takeoff only) and *How it was measured*. Last, a comparison with the client's BOQ and a review link for an engineer.

Sheets without a scale are not measured. Thickness defaults (slab 200 mm, beam depth 500 mm, foundation 500 mm) are flagged low-confidence; a default storey height is never counted. The same plan on two sheets is counted once and typical floors are multiplied. Steel comes from bar schedules (no uplift) and mesh callouts (with the project's uplift factors); types with neither get a clearly labelled provisional kg/m³ line. The BOQ also lists formwork, blinding, excavation and backfill.

**Technical:** `POST .../qto/pdf-takeoff` (multipart `pdfFiles`, optional `options` JSON) starts a background job (`qtoJobs.ts`); the page polls `GET .../qto/jobs/:jobId` every 3 s, the progress bar moves per sheet with a message ("Read sheet 5 of 12"), and the result comes from `.../result`; reloading the page, or closing it and coming back, resumes the running takeoff, also after a server restart. DWG files and models run the same way (`POST .../qto/bulk-upload` or `process-zip` with `background=1`). Files and results are private S3 objects and stay with the project (`takeoffs.ts`) → `PdfTakeoffService.processPdfFiles()` → `pdfTakeoff/pdfExtractor.ts` (spawns `python/pdf_takeoff/pdf_extractor.py`) → `pdfTakeoff/sheetLabeller.ts` (OpenRouter, `OPENROUTER_VISION_MODEL_NAME`) → `pdfTakeoff/PdfQuantityCalculator.ts`. Review edits go to `POST .../qto/pdf-takeoff/recompute`. Details: `server/python/docs/PDF_TAKEOFF.md`.

### Keeping a demo takeoff with a link

On `/demo`, **Create link** keeps the quantities without an account for 7, 30 or 90 days. The visitor is warned not to do this with confidential projects and may give it a name. The link holds numbers only: no drawings, and file names only when ticked. Anyone with the link can read it and download the PDF and the Excel file. The browser that made it lists it under **Your links** and can stop it. There is no public gallery: it would need the consent of the owners of the drawings and someone to check every entry.

### Asking an engineer to review a takeoff

**Send it to an engineer for review**, at the end of the quantities page, makes a link to the numbers as they are now (signed-in users, in a project or in the demo). Anyone with the link can open it without an account for 7, 30 or 90 days. This is the only place, besides the steel rules page, where rules are asked about.

1. Choose what the link holds: answers and comments on or off, the steel rules awaiting confirmation (only for those who may see the rules), one real bar for each rule, the names of the files. The last two are off until ticked. Drawings, pictures of them, notes and corrections are never in it.
2. The reader sees steel, concrete, steel by element, what is not counted, the BOQ, and each rule with its formula, defaults, example and weight here. For a rule they say **Right as it is**, **Should change** (with what is right instead) or leave a comment.
3. The answers stay with the link; everyone who has it can read them. They change no number and no rule: an admin confirms or changes a rule on the steel rules page.
4. **Your shared links** (in the same dialog and on the projects page) shows how many answers each has, copies it or stops it. A stopped or expired link is deleted with its answers.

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

### Market prices, without doing anything

Every BOQ opens with today's public market prices of ready-mix concrete and reinforcing steel for the chosen country: on the page, in the demo and its samples, behind links, in the PDF and in Excel. The box above the lines gives the total, how many lines have a price, how much of it is assumed, and for each price its date and source.

| A line says | Meaning |
|---|---|
| Market price | quantity measured × published price |
| Assumed: market price of structural concrete | blinding and plain concrete: no price of their own is published |
| Market price, the quantity is assumed | provisional steel at a rate per m³ |
| Own rate | typed in, or from the resources; never replaced |
| No market price | formwork, earthworks, slabs in m² |
| Not priced | assumed steel and the allowance: not counted, so not priced |

Material only: labour, plant, waste and overheads are not in them. The prices come from the Market prices page (`MarketPriceService`), nowhere else. **Technical:** `services/boq/marketRates.ts`, `POST /api/v1/qto/price-boq`.

### Rates from your own resources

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

- **Download PDF** and **Download Excel**, first on the page → the whole bill of quantities: totals, items by section, what is not in them. Changes on the page are saved first.
- **More → Tender pack** → multi-sheet XLSX: **Cover** (project name, tender ref, date, total), **Summary** (total), **BOQ** (full items).

**Technical:** `GET .../boq/export/xlsx?template=detailed`; `BoqExportService.generateBoqTenderPackXlsx(project, 'detailed')`.

---

## End-to-end user journey (summary)

1. **New takeoff:**
   a. Drop vector PDFs, DWG, DXF, RVT, IFC, rebar schedules or a ZIP → **Get quantities**. The project is created and named after the files; no form. PDF and the other files can go together: two results, shown one at a time, never added.
   b. The quantities open by themselves. Optional: **Check or change a number**, **How it was measured**, compare with the client's BOQ.
   c. **Download PDF** or **Excel**, or **Save to project**.
2. **Settings** (for descriptions and prices): location, type, budget, risk, contingency %, SMM, optional steel uplift factors → Save.
3. **Resources:** add materials/labor/plant with units and optional price URLs/default rates → Save.
4. **BOQ:** **Generate descriptions** → review → **Apply all**.
5. **BOQ:** concrete and steel already stand at market prices; **Fill rates** adds the rates of your own resources.
6. **BOQ:** Review **Financial summary** and **Pareto**; optionally **Get suggestions** (value engineering).
7. **BOQ:** **Download PDF** or **Excel**, or **More → Tender pack**.

---

## Key files (reference)

| Area        | Files |
|------------|--------|
| Types      | `server/src/models/types/project.ts` (`Project`, `ProjectSettingsEmbedded`), `resource.ts` (`Resource`), `boq.ts` (`BoqItem`, `BoqDocument`, `QtoSummaryEmbedded`, `TenderInfoEmbedded`) |
| Services   | `QtoService` (DWG processing, `mergeBoqItems`, `aggregateResults`), `PdfTakeoffService` + `pdfTakeoff/` (PDF + AI takeoff), `BoqDescriptionService`, `PriceFetchService`, `BoqPricingService`, `FinancialAdvisorService`, `BoqExportService` (tender pack), `projectService` |
| Client     | **Quantity Takeoff** tab + `BulkUploadFeature` (file drop, progress, quantities, Save to project); Settings tab + `ProjectSettingsForm`, `ProjectResourcesForm`; BOQ tab + `ProjectBoqView` (descriptions, pricing, financial summary, Pareto, value engineering, export buttons) |
| Python QTO | `server/python/dwg_parser` (ezdxf, LibreDWG); `server/python/docs/README.md`; `server/python/pdf_takeoff` (PyMuPDF); `server/python/docs/PDF_TAKEOFF.md` |

## API endpoints (BOQ workflow)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/qto/compare-boq` | Compare with the client's BOQ (multipart `clientBoq` + `items` JSON) |
| GET | `/api/v1/market-prices` | Public material prices per country (daily) |
| GET | `/api/v1/dashboard/admin/demos/*` | Demo takeoffs, their AI cost and the demo links (admins) |
| POST | `/api/v1/qto/bulk-upload` | Upload DWG/DXF files (multipart, `dwgFiles` + optional `overrides` JSON field) |
| POST | `/api/v1/qto/process-zip` | Upload ZIP archive of CAD files (multipart, `zipFile` + optional `overrides` JSON field) |
| POST | `/api/v1/qto/pdf-takeoff` | AI takeoff from vector PDFs (multipart, `pdfFiles` + optional `options` JSON, `projectId`) — starts a background job, responds 202 `{ job }` |
| GET | `/api/v1/qto/jobs/:jobId` | Job status and progress (stage, percent, message, per file); polled every 3 s |
| GET | `/api/v1/qto/jobs/:jobId/result` | Finished job's result: aggregated result + reviewable drafts |
| GET | `/api/v1/qto/jobs/active` | The user's running takeoff (`?projectId=`), to resume after a reload |
| POST | `/api/v1/qto/boq-pdf` | The BOQ of a takeoff as a PDF (no AI call) |
| POST | `/api/v1/qto/workbook` | The takeoff as one Excel file: BOQ, steel with live formulas, corrections (no AI call) |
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
