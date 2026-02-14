# CLAUDE.md -- Project knowledge for Claude Code

## What is Metriz?

Metriz is a full-stack **Quantity Surveying (QS) and Bill of Quantities (BOQ) automation platform** for construction professionals. Users upload CAD drawings (DWG/DXF), the system extracts quantities, and then walks them through an AI-assisted pipeline to produce a priced, tender-ready BOQ.

## Tech stack

- **Client:** React 18 + TypeScript + MUI + SCSS + PWA (`client/`)
- **Server:** Node.js 20 + Express 4 + TypeScript + MongoDB (`server/src/`)
- **CAD parser:** Python 3.11+ with ezdxf + LibreDWG (`server/python/dwg_parser/`)
- **AI:** OpenRouter API (configurable model via `OPENROUTER_DEFAULT_MODEL_NAME`)
- **Payments:** Stripe (subscriptions)
- **Auth:** JWT + Passport.js (Google, LinkedIn OAuth)
- **Deployment:** Docker multi-stage (LibreDWG builder + Node+Python runtime), Railway

## Build and run

```bash
# Client
cd client && yarn install && yarn start

# Server
cd server && yarn install && yarn start:watch

# Python deps (from repo root)
pip3 install -r server/python/requirements.txt

# Docker (production)
cd server && docker build -t metriz-server .
```

## Project structure (key paths)

| Path | Purpose |
|------|---------|
| `client/src/application/` | App root, routing, context providers, shared config |
| `client/src/Pages/Dashboard/DashboardProject/` | Main project editor (3 tabs: Settings, QTO, BOQ) |
| `client/src/Pages/Dashboard/DashboardProject/features/` | ProjectSettingsForm, ProjectResourcesForm, ProjectBoqView, BulkUpload/ |
| `server/src/controllers/DashboardController.ts` | Projects CRUD, BOQ operations, QTO upload, export |
| `server/src/controllers/AuthController.ts` | Auth, OAuth callbacks |
| `server/src/controllers/PaymentsController.ts` | Stripe checkout, subscriptions |
| `server/src/controllers/WorkspaceController.ts` | Workspace CRUD, members |
| `server/src/services/QtoService.ts` | Spawns Python parser, merges BOQ items, aggregates results |
| `server/src/services/BoqDescriptionService.ts` | AI SMM-compliant description suggestions |
| `server/src/services/PriceFetchService.ts` | Fetches resource URLs, AI extracts prices |
| `server/src/services/BoqPricingService.ts` | Rate buildup (resource match + contingency), persists BOQ |
| `server/src/services/FinancialAdvisorService.ts` | Budget vs total, Pareto, AI value engineering |
| `server/src/services/BoqExportService.ts` | XLSX (default + tender pack), PDF |
| `server/src/models/types/` | TypeScript interfaces: project, boq, resource, user, workspace, payment |
| `server/src/models/endpoints.ts` | API endpoint path constants |
| `server/src/config.ts` | Environment config, subscription tiers, project limits |
| `server/python/dwg_parser/` | Python DWG/DXF parser (ezdxf + LibreDWG) |
| `server/Dockerfile` | Multi-stage Docker build |

## Core data model

- **Project** has `settings` (ProjectSettingsEmbedded), `resources` (Resource[]), `boq` (BoqDocument), `tenderInfo` (TenderInfoEmbedded)
- **ProjectSettingsEmbedded**: `location`, `projectType`, `budget`, `riskProfile`, `contingencyPercent`, `smm`
- **Resource**: `name`, `type` (material/labor/plant), `unit`, `defaultPriceUrl?`, `defaultRate?`, `sourceWorkspaceId?`
- **BoqItem**: `item_no`, `description`, `quantity`, `unit`, `notes`, `rate?`, `amount?`, `suggestedDescription?`, `resourceId?`
- **BoqDocument**: `items` (BoqItem[]), `qtoSummary?`, `processedAt?`, `sourceFiles?`, `currency?`, `sections?`

## Core workflow (BOQ pipeline)

1. **Settings** -- User configures project: location, type, budget, risk, SMM
2. **Resources** -- User adds materials/labor/plant with optional price URLs and default rates
3. **QTO** -- User uploads DWG/DXF files -> Python parser extracts concrete/steel quantities -> merged into BOQ items
4. **AI Descriptions** -- `suggestBoqDescriptions` calls OpenRouter to convert raw QTO descriptions to SMM-compliant wording
5. **Pricing** -- `runBoqPricing` fetches live prices from resource URLs (AI extracts prices from page text), matches BOQ items to resources, applies contingency, calculates rate & amount
6. **Financial Advisor** -- Budget vs total, Pareto analysis, AI value engineering suggestions
7. **Export** -- XLSX (single sheet or 3-sheet tender pack), PDF

## Key API endpoints

| Method | Path | Service |
|--------|------|---------|
| POST | `/api/v1/qto/bulk-upload` | QtoService.processMultipleFiles |
| POST | `/api/v1/qto/process-zip` | QtoService.processZipFile |
| PUT | `/api/v1/dashboard/projects/:projectId/boq` | projectService.updateProjectBoq |
| POST | `/api/v1/dashboard/projects/:projectId/boq/suggest-descriptions` | BoqDescriptionService |
| POST | `/api/v1/dashboard/projects/:projectId/boq/price` | BoqPricingService.runBoqPricing |
| GET | `/api/v1/dashboard/projects/:projectId/boq/financial-summary` | FinancialAdvisorService |
| POST | `/api/v1/dashboard/projects/:projectId/boq/value-engineering` | FinancialAdvisorService |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/xlsx` | BoqExportService (?template=detailed for tender pack) |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/pdf` | BoqExportService |

## State management (client)

- React Context API with per-page stores (each page/feature has `store/` folder with `Provider.tsx`, `manager.ts`, `state.ts`, `store.ts`)
- Global app state in `client/src/application/store/`
- HTTP via Axios (`client/src/application/shared/axiosConfig.ts`)

## Subscription tiers

Free, Lite, Basic, Essential, Premium -- each has a project limit defined in `server/src/config.ts`.

## Conventions

- TypeScript throughout (client and server)
- Server services encapsulate business logic; controllers delegate to services
- Python parser is invoked as a child process by QtoService (spawns `python3` with JSON output delimited by `QTO_JSON_START`/`QTO_JSON_END` markers)
- All AI calls go through `openRouterClient.ts` wrapper
- Resources define price URLs per-resource (not project-level); pricing fetches from `Resource.defaultPriceUrl` and falls back to `Resource.defaultRate`

## Documentation map

| File | Contents |
|------|----------|
| `README.md` | Quick start, features, tech stack |
| `BOQ_WORKFLOW.md` | Full BOQ workflow, user journey, API endpoints |
| `STRUCTURE.md` | Complete folder structure |
| `CLAUDE.md` | This file |
| `server/python/docs/README.md` | Python QTO module docs |
| `server/python/docs/DEVELOPMENT.md` | Extension guide |
| `server/python/docs/DWG_CONVERSION_SETUP.md` | LibreDWG setup |
| `server/python/docs/RAILWAY_DEPLOYMENT.md` | Railway deployment |
