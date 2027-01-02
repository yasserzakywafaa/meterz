# Meterz

React PWA + Node.js + Python application for quantity surveying and automated Bill of Quantities (BOQ) workflows.

---

## Quick start

- **Client:** `cd web && yarn install && yarn start`
- **Server:** `cd server && yarn install && yarn start:watch`
- **Python dependencies:** `pip3 install -r server/python/requirements.txt`

### Prerequisites

- **Node.js 22.23.4+** and **Yarn** (Node 20 is EOL and unpatched)
- **Python 3.11+** (for DWG/DXF parsing)
- **MongoDB** (database)
- **LibreDWG** (optional, for binary DWG file support) -- see `server/python/docs/DWG_CONVERSION_SETUP.md`

### Docker (production)

```bash
cd server
docker build -t meterz-server .
```

The Dockerfile uses a multi-stage build: stage 1 compiles LibreDWG 0.12.5 from source, stage 2 runs `node:22.23.4-bookworm-slim` with Python 3 and the compiled `dwg2dxf` binary. See `server/python/docs/RAILWAY_DEPLOYMENT.md` for deployment details.

---

## Features

- **Projects** -- Create and manage construction/tender projects with settings, resources, and BOQ.
- **Quantity Takeoff (QTO)** -- Bulk upload DWG/DXF drawings (or ZIP archives); a 3-step flow (Stage → Map Layers → Results) lets users confirm layer assignments, thickness/diameter, and void deductions before the Python pipeline extracts concrete and steel quantities. A Confidence Report surfaces all assumptions made. Per-element steel uplift factors are configurable in Project Settings.
- **PDF + AI Takeoff** -- Upload vector PDF drawings instead: a vision model (via OpenRouter) labels the shapes and dashed beam/footing lines on each sheet and reads scale, thicknesses and schedules, while deterministic code measures everything from the PDF geometry. Metric and imperial drawings (1:100 or 1/8" = 1'-0"); imperial drawings give a BOQ in CY/tons. All files are read as one drawing set (schedules, levels and notes on any sheet apply everywhere); the AI places elements that have no outline and checks the finished takeoff; columns/walls without a known height are never guessed. The BOQ includes formwork, blinding, excavation and backfill. The quantities open by themselves, steel first; checking or changing a number is optional. See [PDF_TAKEOFF.md](./server/python/docs/PDF_TAKEOFF.md).
- **Automated BOQ** -- End-to-end QS workflow: project context -> AI description mapping -> live pricing -> budget analysis -> tender-ready export. See [BOQ_WORKFLOW.md](./BOQ_WORKFLOW.md) for logic and user journey.
- **Market prices in every BOQ** -- Concrete and steel lines at the latest public prices of the chosen country, with date and source; assumed and unpriced lines say so.
- **Demo and samples** -- `/demo` without an account, also with the drawings of a real, openly licensed building (MIT, source named on the page).
- **Exports** -- Single-sheet BOQ (Excel/PDF) or multi-sheet **Tender Pack** (Cover, Summary, BOQ).
- **Individuals and workspaces** -- Sign up, create a project and upload drawings; a workspace is optional and can be made later. Multi-user collaboration with shared resource libraries, join codes, and member management.
- **Payments** -- Stripe-based subscription tiers (Free, Lite, Basic, Essential, Premium) with per-tier project limits.
- **Authentication** -- Email/password, Google OAuth, LinkedIn OAuth.
- **Admin** -- User management dashboard (block/unblock, view all projects).
- **PWA** -- Installable progressive web app with service worker for offline support.
- **SEO** -- Schema.org JSON-LD, sitemaps, robots.txt.

---

## User journey (high level)

1. **Create a project** from the dashboard.
2. **Configure project** (Dashboard -> Project -> **Settings**): location/currency, project type, budget, risk profile, contingency %, SMM (e.g. NRM2, CESMM4).
3. **Add resources** (Settings -> **Resources**): materials, labor, plant with units and optional price URLs or default rates for pricing.
4. **Quantity takeoff**: upload files in the **Quantity Takeoff** tab; confirm layer assignments in the Layer Mapping step; view the Confidence Report in results; save processed quantities to the BOQ.
5. **BOQ tab**:
   - **Generate descriptions** -- AI suggests SMM-compliant descriptions; review and apply.
   - **Fill rates from prices** -- Fetches live prices from resource URLs, maps items to resources, applies rate buildup and contingency; updates BOQ rates/amounts.
   - **Financial summary** -- Budget vs total, Pareto (top cost drivers), and optional **value-engineering** AI suggestions.
   - **Export** -- Excel (single sheet), **Export Tender Pack (detailed)** (multi-sheet XLSX), or PDF.

Detailed flow and technical notes are in [BOQ_WORKFLOW.md](./BOQ_WORKFLOW.md).

---

## Documentation

| Document | Description |
|----------|-------------|
| [README.md](./README.md) | This file -- quick start and overview |
| [BOQ_WORKFLOW.md](./BOQ_WORKFLOW.md) | Full automated BOQ workflow, user journey, and API endpoints |
| [STRUCTURE.md](./STRUCTURE.md) | Complete project folder structure |
| [CLAUDE.md](./CLAUDE.md) | Claude Code project knowledge |
| [server/python/docs/README.md](./server/python/docs/README.md) | DWG QTO Python module: features, setup, configuration |
| [server/python/docs/PDF_TAKEOFF.md](./server/python/docs/PDF_TAKEOFF.md) | PDF + AI takeoff: pipeline, API, config, tests, limitations |
| [server/python/docs/DEVELOPMENT.md](./server/python/docs/DEVELOPMENT.md) | Extension and customization guide |
| [server/python/docs/DWG_CONVERSION_SETUP.md](./server/python/docs/DWG_CONVERSION_SETUP.md) | LibreDWG installation guide |
| [server/python/docs/RAILWAY_DEPLOYMENT.md](./server/python/docs/RAILWAY_DEPLOYMENT.md) | Railway Docker deployment guide |

---

## Tech stack

| Layer | Technologies |
|-------|-------------|
| Frontend | React 18, TypeScript 5, MUI, SCSS, PWA, Axios, React Router 6, Stripe.js |
| Backend | Node.js 22 (22.23.4+), Express 4, TypeScript, MongoDB, Passport.js (Google/LinkedIn OAuth), JWT, Stripe, ExcelJS, PDFKit, Nodemailer |
| AI | OpenRouter API (configurable model) |
| CAD parsing | Python 3.11+, ezdxf, LibreDWG (DWG->DXF conversion) |
| Infrastructure | Docker (multi-stage), Railway |
