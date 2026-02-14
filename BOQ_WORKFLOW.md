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

## 3. Quantity takeoff: DWG upload, extraction, and calculation

**Purpose:** Extract geometric and textual data from DWG/DXF drawings, compute quantities (concrete, steel), and merge results into a single BOQ ready for pricing and export.

**User journey:**

1. **Open the project** → **Quantity Takeoff** tab.
2. **(Optional)** Fill **tender form** fields: tender reference ID, submission deadline, discipline.
3. **Upload files:**
   - **DWG or DXF:** drag-and-drop or select one or more drawing files (up to the configured limit, e.g. 30).
   - **ZIP:** upload a single ZIP archive containing multiple DWG/DXF files; the server extracts and processes each file.
4. **Review staged files** in the list; remove any or clear all, then click **Start processing** (or equivalent).
5. **Processing runs** (with live logs): the server sends each file to the Python DWG parser; quantities are extracted and calculated per file, then aggregated.
6. **View results:**
   - **Aggregated BOQ** table: merged line items (description, quantity, unit) from all successful files.
   - **Summary cards:** total concrete (volume m³, weight tonnes, area m²) and total steel (length m, weight tonnes).
   - Per-file success/failure and optional per-file breakdown.
7. **Save to project:** click **Save to project** (or **Save BOQ to project**) so the merged BOQ is written to the current project.
8. **BOQ tab:** switch to the **BOQ** tab to see the populated items (description, quantity, unit); rate/amount stay empty until you run **Fill rates from prices** (see §5).

**What gets extracted and calculated:**

- **From the drawings:**
  - **Units:** detected from the DWG header or heuristics (mm, cm, m, inches, feet) and normalized (e.g. to meters).
  - **Concrete:** layers matching configurable keywords (e.g. CONC-SLAB, CONC-WALL, FOUNDATION) → volumes (m³), area (m²), weight (tonnes). Thickness is taken from layer names (e.g. SLAB-150) or element defaults.
  - **Steel/rebar:** layers matching steel keywords (e.g. REBAR, STEEL) → length (m), weight (tonnes). Rebar counts can be taken from text (e.g. "20-T16", "T12@200"); imperial rebar sizes (#3–#18) are converted to metric.
  - **Filtering:** annotations, dimensions, formwork, grid lines, etc. are excluded so only measurable elements are counted.
- **Aggregation:** Items from all processed files are merged by **description + unit**: same line (e.g. "Concrete Works (Walls, Slabs, Foundations)", "m³") has quantities summed; item numbers are renumbered into a single BOQ.

**Technical:** Client: **Quantity Takeoff** tab → `BulkUploadFeature` (file drop, staging, tender form); processing via SSE to `POST .../qto/bulk-upload` (multiple DWG/DXF) or `POST .../qto/process-zip` (ZIP). Server: `QtoService` receives files, spawns Python DWG parser (`server/python/dwg_parser`), reads JSON output, then `mergeBoqItems` + `aggregateResults`; streams aggregated result back. **Save to project** calls project BOQ update so the merged BOQ is stored on the project. Python: `ezdxf` + LibreDWG; see `server/python/docs/README.md` for parser options, layer conventions, and unit detection.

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
2. **Settings:** location, type, budget, risk, contingency %, SMM → Save.
3. **Resources:** add materials/labor/plant with units and optional price URLs/default rates → Save.
4. **Quantity Takeoff:** upload DWG/DXF (or ZIP) → optional tender form → **Start processing** → view aggregated BOQ and summary (concrete/steel totals) → **Save to project** → BOQ populated with quantities.
5. **BOQ:** **Generate descriptions** → review → **Apply all**.
6. **BOQ:** **Fill rates from prices** → rates/amounts updated.
7. **BOQ:** Review **Financial summary** and **Pareto**; optionally **Get suggestions** (value engineering).
8. **BOQ:** **Export Tender Pack (detailed)** or Export Excel/PDF.

---

## Key files (reference)

| Area        | Files |
|------------|--------|
| Types      | `server/src/models/types/project.ts` (`Project`, `ProjectSettingsEmbedded`), `resource.ts` (`Resource`), `boq.ts` (`BoqItem`, `BoqDocument`, `QtoSummaryEmbedded`, `TenderInfoEmbedded`) |
| Services   | `QtoService` (DWG processing, `mergeBoqItems`, `aggregateResults`), `BoqDescriptionService`, `PriceFetchService`, `BoqPricingService`, `FinancialAdvisorService`, `BoqExportService` (tender pack), `projectService` |
| Client     | **Quantity Takeoff** tab + `BulkUploadFeature` (file drop, staging, tender form, aggregated results, Save to project); Settings tab + `ProjectSettingsForm`, `ProjectResourcesForm`; BOQ tab + `ProjectBoqView` (descriptions, pricing, financial summary, Pareto, value engineering, export buttons) |
| Python QTO | `server/python/dwg_parser` (ezdxf, LibreDWG); `server/python/docs/README.md` |

## API endpoints (BOQ workflow)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/qto/bulk-upload` | Upload DWG/DXF files (multipart, `dwgFiles`, up to 30) |
| POST | `/api/v1/qto/process-zip` | Upload ZIP archive of CAD files (multipart, `zipFile`) |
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
