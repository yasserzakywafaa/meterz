# CLAUDE.md -- Project knowledge for Claude Code

## What is Meterz?

Meterz is a full-stack **Quantity Surveying (QS) and Bill of Quantities (BOQ) automation platform** for construction professionals. Users upload CAD drawings (DWG/DXF), the system extracts quantities, and then walks them through an AI-assisted pipeline to produce a priced, tender-ready BOQ.

## Tech stack

- **Client:** React 18 + TypeScript + MUI + SCSS + PWA (`web/`)
- **Server:** Node.js 22 (22.23.4+) + Express 4 + TypeScript + MongoDB (`server/src/`)
- **CAD parser:** Python 3.11+ with ezdxf + LibreDWG (`server/python/dwg_parser/`)
- **AI:** OpenRouter API (configurable model via `OPENROUTER_DEFAULT_MODEL_NAME`)
- **Payments:** Stripe (subscriptions)
- **Auth:** JWT + Passport.js (Google, LinkedIn OAuth)
- **Deployment:** Docker multi-stage (LibreDWG builder + Node+Python runtime), Railway

## Build and run

```bash
# Client
cd web && yarn install && yarn start

# Server
cd server && yarn install && yarn start:watch

# Python deps (from repo root)
pip3 install -r server/python/requirements.txt

# Docker (production)
cd server && docker build -t meterz-server .
```

## Project structure (key paths)

| Path | Purpose |
|------|---------|
| `web/src/application/` | App root, routing, context providers, shared config |
| `web/src/Pages/Dashboard/DashboardProject/` | Main project editor (3 tabs: Settings, QTO, BOQ) |
| `web/src/Pages/Dashboard/DashboardProject/features/` | ProjectSettingsForm (incl. steel uplift factors), ProjectResourcesForm, ProjectBoqView, BulkUpload/ |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/Quantities.tsx` | The one page after reading, for every kind of file: PDF, Excel, link and save at the top; counted steel and concrete; the drawings (`drawings/`); the BOQ; steel by element (`SteelByElement.tsx`); what is assumed or missing (`NotCounted.tsx`); then folded (`Fold.tsx`): "Correct a number", "How it was measured" (`HowMeasured.tsx`); the client's BOQ (`ClientBoqCompare.tsx`); last, small, the review link for an engineer. It asks nothing |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/drawings/` | The **Drawing explorer**, the same for PDF, DWG and models: one tab per drawing, one per element; the chosen element in its own colour, the rest dimmed, its lines and sizes beside it (`DrawingExplorer.tsx`, `DrawingSheet.tsx`, `ElementDetails.tsx`, `drawingFacts.ts`) |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/resultFacts.ts` | What the takeoff pages say about a result: role of a file, overlaps grouped, whether concrete is partial, steel rows, parts not read. `store/progress.ts`: stages, time and early steel of a running takeoff (`components/TakeoffProgressPanel.tsx`); `store/jobMemory.ts` finds the takeoff again after the page was closed |
| `web/tests/` | Tests of the web app's logic (`cd web && yarn test`, Node's test runner) |
| `web/src/Pages/Dashboard/DashboardNewTakeoff/` | New takeoff (`/dashboard/projects/create`): files first, no form. Shows `BulkUpload` with a connection that creates the project, named after the files, and hands them over (`filesOnTheWay.ts`) |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/uploadRules.ts` | Which files an upload takes and why not, PDF vs DWG / model, name of a project from its files |
| `web/src/Pages/Demo/Demo.tsx` | Public demo (`/demo`, no login): the same BulkUpload feature as in a project, with its own connection (`demoTakeoffConnection.ts`). A result a visitor wants to keep waits in the browser for a day (`keptResult.ts`) and becomes a project once they are signed in (`useKeptDemoResult.ts`) |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/store/connection.ts` | `TakeoffConnection`: all that may differ between the pages that show the takeoff (endpoints, limits, project settings, finding a running job, saving). Project: `DashboardProject/projectTakeoffConnection.ts` |
| `web/src/Pages/SharedTakeoff/` | A takeoff behind a link (`/share/:id`, no login), of two kinds: a **demo link** (numbers, PDF and Excel, read only) and a **review link** for an engineer (also the rules awaiting confirmation, with answers and comments). Made and stopped in `BulkUpload/share/` (`LinkDialog.tsx`, `MyLinks.tsx`; `ShareDialog.tsx`, `SharedLinks.tsx`, also on the projects page); `sharedResult.ts` decides what goes into a link. The links a visitor made are remembered in their browser (`Pages/Demo/keptLinks.ts`) |
| `web/src/components/shared/HowItWorks/` | "How it works", one component for the public page and the dashboard: overview, quantities, drawing, BOQ, descriptions and prices, questions. Texts in `howItWorks` of `page.json`. Change it when the steps of the app change |
| `web/src/components/shared/TimeSaver/` | The time saver on the home page: hours by hand and with Meterz from the reader's own numbers. `timeSaver.ts` holds the sum and every assumption; each is shown, and most can be changed |
| `web/src/Pages/Dashboard/DashboardProject/features/shared/` | BOQ tables and prices for every page that shows a BOQ: `boqPrices.ts` (what a line's price is), `LinePrice.tsx`, `BoqPriceSummary.tsx` (total, date, source, country), `usePricedBoq.ts` |
| `web/src/components/shared/TakeoffSample/` | The worked example on the home page and in "How it works": a small copy of the Drawing explorer with its BOQ |
| `web/src/application/publicPages.tsx` | The public pages, each in a file of its own, loaded before hydration (`preloadPublicPage`); a new public page goes in here, or it shows blank while its script loads |
| `web/src/components/shared/Scene/` | Animated canvas scenes (`<Scene name>`, `<SceneHead scene>`): engine `useScene.ts`, helpers `draw.ts`, one file per scene in `scenes/` |
| `web/src/Pages/Brand/` | Brand guidelines (`/:locale/brand`, text version `/brand.md`): shared values `brand.ts` (from `themes.ts`), texts in `text/<language>.ts`; logo files in `web/public/brand/` built by `web/scripts/brand-files.py` |
| `web/src/Pages/Dashboard/Admin/` | Admin pages (`/dashboard/admin/*`, admins and super admins): `DashboardAdminUsers/`, `DashboardAdminProjects/` and `DashboardAdminWorkspaces/` (all of them), `DashboardAdminDemos/` (every demo takeoff with its AI calls, models, tokens and cost; every demo link with its views), `DashboardAdminSettings/` (one page with tabs; a tab is one line in `settingsTabs.ts` and its name in four languages). `shared/`: `ServerGrid.tsx` (list with pages, order and search from the server, kept in the address by `useListQuery.ts`), `useAdminFormat.ts` |
| `web/src/Pages/Dashboard/DashboardMarketPrices/` | Market prices page (`/dashboard/market-prices`), the only place that shows the prices themselves: latest public prices per country, change, source link, 12-month chart |
| `web/src/Pages/Dashboard/Admin/DashboardSteelRules/` | Steel rules (the Steel rules tab of the admin settings, `/dashboard/admin/settings/steel-rules`; `/dashboard/steel-rules` leads there): Meterz rule checklist with who confirmed and when (`RuleChecklist.tsx`), map from drawing to total (`RulesMap.tsx`), rule cards, edit dialog; all content comes from the API |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/PdfReviewStep/` | Optional corrections inside the quantities page: `Corrections.tsx`, `MissingValues.tsx` (heights, sizes, scales that are missing), `steel/SteelLineEdit.tsx` (one bar set, opened from the Drawing explorer), `CorrectionRecord.tsx`. `ConcreteBasis.tsx` and `steel/SteelBasis.tsx`: what the totals rest on. Logic in `reviewSummary.ts` and `steelSteps.ts`, wording of the engine's reasons in `steelText.ts`, `PartialLabel.tsx` beside every steel total. No drawing editor: the app is for QS / assistants, not engineers |
| `web/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/` | KB document management UI, resource suggestions panel |
| `server/src/controllers/DashboardController.ts` | Projects CRUD, BOQ operations, QTO upload, export |
| `server/src/controllers/AuthController.ts` | Auth, OAuth callbacks |
| `server/src/controllers/PaymentsController.ts` | Stripe checkout, subscriptions |
| `server/src/controllers/WorkspaceController.ts` | Workspace CRUD, members |
| `server/src/services/QtoService.ts` | Spawns Python parser, merges BOQ items, aggregates results |
| `server/src/services/dwgHybrid/` | Hybrid DWG takeoff: `schema.ts` (prompts, strict JSON schemas), `index.ts` (read pass per view + merge pass), `calculator.ts` (deterministic volumes and bar weights) |
| `server/src/services/bimTakeoff/` | BIM model takeoff (.rvt / .ifc): runs `python/bim_takeoff/bim_reader.py`, groups model elements for the hybrid calculator, `crossCheck()` model vs drawings |
| `server/python/bim_takeoff/` | `bim_reader.py`: Revit via the Apache-2.0 `rvt` reader (no Revit needed), IFC via IfcOpenShell → structural elements with sizes, levels, plan position and bar notes; tests with a generated IFC (`tests/make_ifc.py`) |
| `server/src/services/media.ts` | The only way to store a file: private S3 objects (`putMedia`, `removeMedia`), keys in MongoDB, a deletion that failed is written down (`mediaDeletions`) and repeated. Tests swap the store (`setMediaStore`) |
| `server/src/services/qtoJobs.ts` | Background jobs of every takeoff (PDF, DWG, models): record and progress in MongoDB `takeoffs`, files and gzipped result in S3, heartbeat |
| `server/src/services/takeoffs.ts` | Life of a takeoff: start (files to S3 first), taken up again after a restart (once), what a project keeps, demo takeoff into a project, deletion |
| `server/src/services/storageCleanup.ts` + `oldMedia.ts` | Daily (02:17 UTC and after a start): expired takeoffs and demo days deleted from S3, failed deletions repeated, results from before January 2027 moved out of GridFS |
| `server/src/services/PdfTakeoffService.ts` | PDF + AI takeoff: extract (Python/PyMuPDF) → label sheets (vision LLM) → compute; recompute from reviewed drafts |
| `server/src/services/ai/` | The AI of a takeoff: `router.ts` (model, thinking and usual cost per pass; `AI_MODEL_<PASS>`, `AI_EFFORT_<PASS>`; `AI_LIGHT_MODEL`), `escalate.ts` (cheaper model first, the usual one when code finds its answer wrong), `run.ts` (one run: cost of every call, spending limit, MongoDB `aiRuns`), `answers.ts` (same sheet and question: stored answer, MongoDB `aiAnswers`) |
| `server/src/services/pdfTakeoff/` | `pdfExtractor.ts` (cached), `sheetLabeller.ts` (OpenRouter vision: sheet/view/review passes, JSON schema, sanitiser), `setContext.ts` (whole drawing set), `placement.ts` (AI positions → geometry), `PdfQuantityCalculator.ts` (deterministic maths, full BOQ), `units.ts`, tests (`fixture.test.ts`, `score.ts`, `replay/`) |
| `server/src/services/steelTakeoff/` | Steel from PDF drawings by the Meterz method: `rulebook.ts` (single source of formulas and defaults), `facts.ts` (what the reader reports), `links.ts` (AI links by id), `rulebookEdits.ts` (admins' changes, MongoDB `steelRulebook`; `currentRulebook()`), `rulebookView.ts` / `rulebookText.ts` / `rulebookExamples.ts` (the steel rules page, its translations and worked examples), `assemble.ts` (marks + schedules → records), `edits.ts` (values corrected in the review), `decisions.ts` (what a person has to decide, by kg), `allowance.ts` (rough weight of the open bars, never in a total), `calculator.ts`, `report.ts`, `cli.ts` (`yarn steel:takeoff <pdfs>`) |
| `server/src/services/pdfTakeoff/answerChecks.ts` | What code checks in an answer of the cheaper model (views, scale, schedule marks, ids) |
| `server/src/utils/refusal.ts` | Why files or a request are refused: `code` + `params`, and English text for logs |
| `server/src/services/pdfTakeoff/corrections.ts` | Record of corrections of a PDF takeoff (what, from, to, who, when): one list, stamped by the server, applied to the drafts; kept with the job and the saved BOQ |
| `server/src/services/pdfTakeoff/codeReading.ts` | Code first: which plans and sheets the software covers, so the AI does not read them, and why not (`notCovered`) |
| `server/src/services/pdfTakeoff/scheduleReading.ts` | Marks on the plans without any schedule row: the AI copies the table cells (pass `schedule_copy`), code checks that each is printed on the sheet, reads the bars and calculates |
| `server/src/services/pdfTakeoff/steelForSet.ts` | Steel takeoff of a PDF set in the app: links, plan pictures, and which elements replace the provisional steel in the BOQ |
| `.claude/skills/steel-takeoff/` | Claude skill for the same method; `references/rules.md` is generated by `yarn steel:rules` |
| `server/src/services/bimTakeoff/rebarSchedule.ts` + `server/python/bim_takeoff/rebar_schedule.py` | Rebar schedules exported from Revit (.xlsx/.csv, EN/AR headers): steel per element group, floor and bar size; copies and summary sheets detected, summary vs detail totals checked |
| `server/src/routes/demoRoutes.ts` + `controllers/DemoController.ts`, `middleware/demoGuard.ts`, `services/DemoService.ts` | Public demo API (no login, no project or workspace): same takeoff services, files and result kept in S3 under `demo/<date>/<job id>/` for 30 days, limits per visitor / day / at once |
| `server/src/services/takeoffShares.ts` + `controllers/ShareController.ts`, `routes/shareRoutes.ts` | Links to a takeoff: a copy of the numbers with the rules as they were, answers of readers, expiry (MongoDB `takeoffShares`, TTL on `expiresAt`) |
| `server/src/services/adminService.ts` + `controllers/AdminController.ts` | Lists of the admin pages: projects, workspaces, demo takeoffs, demo links, sums of 30 days |
| `server/src/services/demoDays.ts` | Visits to the demo page, demo links made and their views: one count per day, nothing about a visitor (MongoDB `demoDays`) |
| `server/src/services/boq/` | The BOQ as a document: `boqDocument.ts` (sections, figures, what is missing and what the steel rests on; shared by both files), `boqPdf.ts` (PDF; English labels, Arabic item texts work; fonts in `server/assets`), `boqSheet.ts` (the BOQ sheet with live amounts), `takeoffWorkbook.ts` (the one Excel file of a takeoff: BOQ, steel with formulas, corrections), `allowanceLine.ts` (the allowance as the last line, `allowance: true`; not priced, not compared) |
| `server/src/services/drawings/` | The uploaded drawings with the place of every element, for the Drawing explorer: PDF sheets (`index.ts`), DWG / DXF / models (`cad.ts`) |
| `server/src/services/boq/marketRates.ts` | Market prices in a BOQ: which price a line gets, what is assumed, what stays without one (`priceBoq`) |
| `server/src/services/demoSamples/` | The sample drawings of the demo: list and source (`index.ts`), `yarn samples:build` / `samples:publish` (`cli.ts`). Files on S3 under `samples/` in the assets folder, never in the repository |
| `web/src/Pages/Dashboard/DashboardProject/features/BulkUpload/components/OtherTakeoff.tsx`, `OriginalFiles.tsx` | In a reopened takeoff: saved BOQ and last takeoff differ (notice, switch); download of the uploaded files |
| `server/src/services/boq/boqOrder.ts` | Order of BOQ lines: by element from the ground up, and within one: earthworks, blinding, concrete, formwork, steel |
| `server/src/services/BoqCompareService.ts` | Reads the client's BOQ (xlsx/csv, EN/AR) and compares steel and concrete per element group with ours |
| `server/src/services/marketPrices/` | `catalog.ts` (materials, countries, regions, preferred sources), `MarketPriceService.ts` (daily web-browsing model search, cleaning, `marketPrices` store, latest + history) |
| `server/src/services/BoqDescriptionService.ts` | AI SMM-compliant description suggestions |
| `server/src/services/PriceFetchService.ts` | Fetches resource URLs, AI extracts prices |
| `server/src/services/BoqPricingService.ts` | Rate buildup (resource match + contingency), persists BOQ |
| `server/src/services/FinancialAdvisorService.ts` | Budget vs total, Pareto, AI value engineering |
| `server/src/services/BoqExportService.ts` | XLSX (default + tender pack), PDF |
| `server/src/services/KnowledgeBaseService.ts` | KB document CRUD, S3 upload, entry management |
| `server/src/services/KnowledgeProcessingService.ts` | AI extraction pipeline (XLSX/PDF/CSV/DOCX parsing + OpenRouter) |
| `server/src/services/KnowledgeSuggestionService.ts` | Resource/rate/settings suggestions from KB entries |
| `server/src/controllers/KnowledgeBaseController.ts` | KB HTTP handlers (upload, process, suggest, learn) |
| `server/src/routes/knowledgeBaseRoutes.ts` | KB Express routes (auto-loaded) |
| `server/src/models/types/knowledgeBase.ts` | KB TypeScript interfaces (KnowledgeDocument, KnowledgeEntry, suggestion types) |
| `server/src/models/types/` | TypeScript interfaces: project (incl. SteelUpliftFactors), boq, resource, user, workspace, payment, knowledgeBase, qto (LayerInfo, LayerMapping, QtoOverrides, QtoConfidenceMetadata) |
| `server/src/models/endpoints.ts` | API endpoint path constants |
| `server/src/config.ts` | Environment config, subscription tiers, project limits |
| `server/python/dwg_parser/` | Python DWG/DXF parser (ezdxf + LibreDWG) |
| `server/python/pdf_takeoff/` | Vector PDF extractor (PyMuPDF + shapely): views per sheet, title block/border, polygonized faces, hatch, layer filter, tables, numbered view tiles |
| `server/Dockerfile` | Multi-stage Docker build |

## Core data model

- **Project** has `settings` (ProjectSettingsEmbedded), `resources` (Resource[]), `boq` (BoqDocument), `tenderInfo` (TenderInfoEmbedded)
- A **workspace is optional**. A project without `workspaceId` (missing or null) is its creator's alone; one with it belongs to the workspace and its current members. A member sees both kinds
- **ProjectSettingsEmbedded**: `location`, `projectType`, `budget`, `riskProfile`, `contingencyPercent`, `smm`
- **Resource**: `name`, `type` (material/labor/plant), `unit`, `defaultPriceUrl?`, `defaultRate?`, `sourceWorkspaceId?`
- **BoqItem**: `item_no`, `description`, `quantity`, `unit`, `notes`, `rate?`, `amount?`, `suggestedDescription?`, `resourceId?`
- **BoqDocument**: `items` (BoqItem[]), `qtoSummary?`, `processedAt?`, `sourceFiles?`, `currency?`, `sections?`
- **KnowledgeDocument**: `workspaceId`, `fileName`, `fileType`, `fileSize`, `s3Key` (never sent to the browser), `status` (uploaded/processing/processed/error), `entriesCount`
- **KnowledgeEntry**: `workspaceId`, `sourceDocumentId`, `entryType` (resource_price/boq_pattern/project_config/general), `data`, `confidence`

## Core workflow (BOQ pipeline)

1. **QTO** -- "New takeoff": drop the files, wait, see the quantities. The project is made from the files. No form, no steps and no decision before the numbers:
   a. **Files** -- PDF, DWG / DXF / RVT / IFC / rebar schedules or one ZIP of them; PDF and the others can go in one upload and give two results
   b. **Reading** -- one progress bar; for PDFs the counted steel is shown as soon as it is known. The page can be closed and opened again
   c. **Quantities** -- steel and concrete, labelled counted / assumed / missing; every element on the drawing; the BOQ. **PDF**, **Excel**, **Create link** (demo) and **Save to project** are at the top. Corrections are optional; the QS can upload the client's BOQ to compare
   - **PDF** -- a vision LLM labels shapes and reads scale/thicknesses/schedules; `PdfQuantityCalculator` measures everything from PDF geometry; corrections recalculate without AI
2. **Settings** -- for descriptions and prices only: location, type, budget, risk, SMM, optional steel uplift factors per element type
3. **Resources** -- User adds materials/labor/plant with optional price URLs and default rates
4. **AI Descriptions** -- `suggestBoqDescriptions` calls OpenRouter to convert raw QTO descriptions to SMM-compliant wording
5. **Pricing** -- `runBoqPricing` fetches live prices from resource URLs (AI extracts prices from page text), matches BOQ items to resources, applies contingency, calculates rate & amount
6. **Financial Advisor** -- Budget vs total, Pareto analysis, AI value engineering suggestions
7. **Export** -- XLSX (single sheet or 3-sheet tender pack), PDF

## Workspace Knowledge Base

The Knowledge Base (KB) feature allows workspace members to upload previous project files (BOQ spreadsheets, PDFs, reports). AI extracts structured knowledge entries (resource prices, BOQ patterns, project configs) that power smart suggestions across the platform.

**KB Pipeline:**
1. **Upload** -- File uploaded to S3 (`workspaces/{workspaceId}/knowledgeBase/{docId}/{fileName}`, private)
2. **Process** -- AI extraction: deterministic XLSX BOQ parsing (0.9 confidence) + OpenRouter AI extraction for unstructured content (0.7 confidence)
3. **Suggest** -- Entries queried to suggest resources, rates, and settings for new projects
4. **Learn** -- Extract knowledge directly from completed project BOQ/resources/settings without file upload

**KB Integration Points:**
- `BoqDescriptionService` -- KB BOQ patterns injected into AI prompt for richer descriptions
- `BoqPricingService` -- KB price fallback when no URL or default rate is available
- `ProjectResourcesForm` -- "KB Suggestions" button to import resources from knowledge base
- `ProjectBoqView` -- "Learn from this project" menu item to capture knowledge

**MongoDB Collections:** `knowledgeDocuments`, `knowledgeEntries` (indexed by workspaceId)

## Key API endpoints

| Method | Path | Service |
|--------|------|---------|
| POST | `/api/v1/qto/compare-boq` | BoqCompareService (multipart `clientBoq` + `items` JSON; auth) |
| GET | `/api/v1/market-prices?country=EG` · `/history?country&material&days` | Latest prices per country / one material's history (auth) |
| POST | `/api/v1/market-prices/refresh` | Fetch one country now (`{country}`; at most once per 20 h, also after a failure; admins may `force`) |
| POST | `/api/v1/qto/bulk-upload` | QtoService.processMultipleFiles (accepts `overrides` JSON field) |
| POST | `/api/v1/qto/process-zip` | QtoService.processZipFile (accepts `overrides` JSON field) |
| POST | `/api/v1/qto/pdf-takeoff` | Starts a background job (`qtoJobs.ts`) running PdfTakeoffService.processPdfFiles (multipart `pdfFiles`, optional `options` JSON, `projectId`; auth) → 202 `{ job }` |
| GET | `/api/v1/qto/jobs/:jobId` · `/:jobId/result` · `/active` | Job progress (polled every 3 s), gzipped result, running job to resume (auth, owner only) |
| POST | `/api/v1/qto/pdf-takeoff/recompute` | PdfTakeoffService.recomputeFromDrafts (multipart `drafts`, `corrections` so far, `changes`, `jobId`; no AI; auth) |
| GET | `/api/v1/qto/jobs/:jobId/files/:n` · `/api/v1/dashboard/projects/:projectId/takeoffs` | One uploaded file of a takeoff; the kept and running takeoffs of a project (whoever may open the project) |
| GET · POST | `/api/v1/workspace/logo` | Workspace logo: the picture for members, a new one from the owner (PNG, JPEG, WebP, 2 MB) |
| GET | `/api/v1/qto/steel-rules-version` (demo: `/api/v1/demo/qto/steel-rules-version`) | Version of the steel rules; a takeoff with another one is calculated again |
| POST | `/api/v1/qto/workbook` · `/boq-pdf` | The takeoff as one Excel file (BOQ, steel with live formulas, corrections) or the BOQ as a PDF (multipart `drafts` + `corrections`, or `items` JSON for a DWG/BIM takeoff; no AI; auth) |
| POST · GET | `/api/v1/qto/shares` · DELETE `/api/v1/qto/shares/:shareId` | Make a link to a takeoff, list my links, stop one (auth, owner only) |
| GET · POST | `/api/v1/share/:shareId` · `/:shareId/boq.pdf` · `/boq.xlsx` · `/:shareId/answers` | Read a shared takeoff (`?lang`), its BOQ as a file, answer or comment on a review link (no login: the random id is the key; 60 answers per 15 min and IP) |
| POST · DELETE | `/api/v1/demo/links` · `/:shareId` | Link of a demo visitor: make one (20 per hour and IP, 1000 a day for all), stop it with the key returned when it was made |
| POST | `/api/v1/demo/visits` · `/api/v1/share/:shareId/views` | Count one visit to the demo page, one view of a demo link (204; the web app leaves out admins and the browser that made the link) |
| POST | `/api/v1/qto/price-boq` · `/api/v1/demo/qto/price-boq` | BOQ lines at today's market prices of a country (`{ items, country, ownCurrency? }` → `{ items, prices, otherCurrency?, countries }`); nothing is stored |
| GET | `/api/v1/demo/samples` · `/:sampleId/result` · `/:sampleId/files/:file` · `/licence` | Sample drawings: list with source and licence, prepared result, one PDF, licence text. No AI, no demo limit |
| GET | `/api/v1/dashboard/admin/demos/runs/:runId/result` | The full result of a demo takeoff while it is kept (admins) |
| GET | `/api/v1/dashboard/admin/projects` · `/workspaces` · `/demos/summary` · `/demos/runs` · `/demos/runs/:runId` · `/demos/links` | Admin pages (`pageNumber`, `pageSize`, `q`, `sort`, `order`, `workspaceId`, `userId`; admins) |
| GET | `/api/v1/dashboard/steel-rulebook` | Steel rules page (admins; `STEEL_RULES_ACCESS=users` lets signed-in users read) |
| PUT | `/api/v1/dashboard/admin/steel-rulebook/rules/:ruleId` | Change a rule's title, note, confirmed mark or defaults (admins) |
| POST | `/api/v1/demo/qto/bulk-upload` · `/process-zip` · `/pdf-takeoff` · `/pdf-takeoff/recompute` · `/workbook` · `/boq-pdf` · `/compare-boq` | Public demo: as the QTO routes above, without login (DemoController) |
| GET | `/api/v1/demo/qto/jobs/:jobId` · `/:jobId/result` | Demo job (PDF, DWG or model); the random job id is the key (owner `demo`, never a user's job) |
| PUT | `/api/v1/dashboard/projects/:projectId/boq` | projectService.updateProjectBoq |
| POST | `/api/v1/dashboard/projects/:projectId/share-with-workspace` | A member moves a project of their own into their workspace |
| POST | `/api/v1/dashboard/projects/:projectId/boq/suggest-descriptions` | BoqDescriptionService |
| POST | `/api/v1/dashboard/projects/:projectId/boq/price` | BoqPricingService.runBoqPricing |
| GET | `/api/v1/dashboard/projects/:projectId/boq/financial-summary` | FinancialAdvisorService |
| POST | `/api/v1/dashboard/projects/:projectId/boq/value-engineering` | FinancialAdvisorService |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/xlsx` | BoqExportService (?template=detailed for tender pack) |
| GET | `/api/v1/dashboard/projects/:projectId/boq/export/pdf` | BoqExportService |
| POST | `/api/v1/workspace/knowledge-base/upload` | KnowledgeBaseService.uploadDocument |
| GET | `/api/v1/workspace/knowledge-base/documents` | KnowledgeBaseService.listDocuments |
| POST | `/api/v1/workspace/knowledge-base/documents/:docId/process` | KnowledgeProcessingService |
| GET | `/api/v1/workspace/knowledge-base/suggest/resources/:projectId` | KnowledgeSuggestionService |
| GET | `/api/v1/workspace/knowledge-base/suggest/rates/:projectId` | KnowledgeSuggestionService |
| GET | `/api/v1/workspace/knowledge-base/suggest/settings` | KnowledgeSuggestionService |
| POST | `/api/v1/workspace/knowledge-base/learn/:projectId` | KnowledgeBaseController.learnFromProject |

## State management (client)

- React Context API with per-page stores (each page/feature has `store/` folder with `Provider.tsx`, `manager.ts`, `state.ts`, `store.ts`)
- Global app state in `web/src/application/store/`
- HTTP via Axios (`web/src/application/shared/axiosConfig.ts`)

## Subscription tiers

Free, Lite, Basic, Essential, Premium -- each has a project limit defined in `server/src/config.ts`.

## Conventions

- Files: every file of a user, project, workspace or visitor is a private S3 object; MongoDB holds keys and figures, never a file, and nothing may live only in memory, on the server's disk or in the repository. Use `services/media.ts` and serve a file through a route that checks who asks; never store or send a public address. A new kind of file needs its key layout, its time and its deletion (with the project, workspace and account), a line in the privacy policy (`legal.files`) and tests (`storage.test.ts`, `privateFiles.test.ts`)
- How long: a project keeps per kind (PDF; DWG and models) the last finished takeoff and the one of its saved BOQ, until the project or account is deleted; outside a project 1 day; demo 30 days (`DEMO_KEEP_RESULTS_DAYS`); logo and knowledge base until replaced or deleted. Keys: `projects/<id>/takeoffs/<job>/…`, `users/<id>/takeoffs/<job>/…`, `demo/<date>/<job>/…`, `workspaces/<id>/logo-…`, `workspaces/<id>/knowledgeBase/<doc>/…`

- Shared UI, motion, toasts, drag and drop, i18n, SEO and more come from `@yasserzakywafaa/client-core`. Before building or changing any of these, read `web/node_modules/@yasserzakywafaa/client-core/AGENTS.md` (run the install first if it is missing) and use what is there.
- BOQ rows are dragged into order (`BoqTableEditable.tsx`). Plain numbers (1, 2, 3) follow the position; codes from a takeoff (`C-1`) stay with their item. AI suggestions are kept by item number, so pass `renumbered` on whenever numbers change
- Design: colours, type and component styles live in `web/src/application/shared/themes.ts` (one blue accent; `elementColors` mark footing / column / beam / slab everywhere, through `shared/utils/elementOf.ts` for BOQ text). In `sx` use palette names or `theme.vars`, never hex or `theme.palette.mode`; `<Typography color>` takes `textSecondary` / `success`, not `text.secondary` / `success.main` (MUI ignores those). There is no RTL plugin: use `marginInlineStart/End` and `textAlign: "start"`, not `ml` / `mr` / `left`. Numbers go through `useNumberFormat` and are right-aligned in tables. File formats named in copy must match what the upload accepts (DWG, DXF, vector PDF, RVT, IFC, XLSX / XLSM / CSV rebar schedules, ZIP without PDFs)
- Shape: corners are square (radius 0) everywhere; `fontMono` (IBM Plex Mono) only for tags, dimensions and figures on drawings, never for sentences. The brand guide at `/brand` explains the rules: change it together with the design
- Names: the interactive drawing is the **Drawing explorer** (Zeichnungs-Explorer, Explorateur de plans, مستكشف الرسومات) in the app, on the website and in docs, never "viewer" or "drawing view" (a *view* is a plan or section on a sheet). The names are in the brand guide (`naming` in `Pages/Brand/text/`)
- Scenes: each shows the job done at its place on the site. They follow SwissLII's motion rules: 48 px grid, thin lines, small squares, one smooth step (no bounce, glow or 3D), element colours only for elements, a pause button remembered for the whole site, one still frame for reduced motion. A scene is a pure function of time (`SceneDef`: `draw`, `node`, `still`); totals shown are the sum of the rows shown. Arabic mirrors the figure and `text()` turns letters back
- Landing page: `web/src/Pages/Features/sections/`; its worked example is computed in `components/shared/TakeoffSample/sampleTakeoff.ts`, so change the inputs there, not the figures
- Shown numbers: rows of a table must add up to the total beside them (`shared/utils/roundToTotal.ts`, steel weights through `shownKg` in `steelSteps.ts`); round for display only. A concrete total always stands with `ConcreteLabel`, a steel total with `PartialLabel`. A percentage names what it is a share of. Steel under rules being verified (counted) and assumed steel (not counted) are two different things: never let one read as the other. Never show internal ids (`p1-236`) or two overlapping sums side by side without saying they overlap. Server or user text inside a translated page goes in `<bdi>`
- TypeScript throughout (client and server)
- Server services encapsulate business logic; controllers delegate to services
- Python parser is invoked as a child process by QtoService (spawns `python3` with JSON output delimited by `QTO_JSON_START`/`QTO_JSON_END` markers)
- All AI calls go through `openRouterClient.ts` wrapper (supports text, image and PDF file content parts, `json_schema` output). It calls server-core's `handleOpenRouterAIRequest` (0.21.0 or newer) with the `openai` package as SDK only: choose the model in config, never a provider; there is no direct OpenAI path
- PDF takeoff: the LLM only labels, reads and points; all quantities are computed deterministically from PDF geometry. Vision model: `OPENROUTER_VISION_MODEL_NAME` (default `anthropic/claude-opus-5.5`). All uploaded files are read as one drawing set: AI sheet pass on every sheet first (views, per-view scale, schedules, levels, section heights, general notes) → `pdfTakeoff/setContext.ts` merges them → AI view pass per plan view (labels, storey height, positions of unoutlined elements → `pdfTakeoff/placement.ts` snaps them to geometry) → `PdfQuantityCalculator` → AI review pass on the takeoff drawn over the sheet (`review_overlay.py`), only for sheets where the calculation shows something odd (`reviewChoice.ts`; `PDF_TAKEOFF_REVIEW_PASS=all` for every sheet) → recompute. At most `PDF_TAKEOFF_MAX_SHEETS` (60) sheets of a set are read by the AI, plans first; what was left out is reported in `limited` and shown. Columns/walls with only a default height are not counted ("needs height"); duplicate plans counted once; typical floors repeated. BOQ includes formwork, blinding, excavation, backfill and provisional steel. Rotated sheets (/Rotate, common in CAD exports) are de-rotated in memory before extraction; content outside the sheet's inner frame (the 1-2-3 / A-B-C reference strip) is not part of any view. Scale is per view (metric and imperial; `pdfTakeoff/units.ts` computes ratios); dashed beams/strip footings are line elements; BOQ in CY/tons for imperial drawings. Extraction runs pages in parallel and is cached. Runs as a background job (202 + job id; client polls progress every 3 s; result from GridFS) because a set takes minutes. Strict JSON schemas stay within 16 union-type fields (provider limit; 0 / "" = not written). Replay mode for testing without an API key: `yarn pdf-takeoff:benchmark <folder> --replay <dir>`. Tests: `cd server && yarn test:pdf-takeoff`; regression gate: `yarn pdf-takeoff:score src/services/pdfTakeoff/tests/replay/manifest.fixtures.json`; real drawings: `yarn pdf-takeoff:benchmark <folder> [--ai]`
- AI cost: every takeoff runs inside `withAiRun` (`services/ai/run.ts`). It records each call and its cost, and stops asking when the limit is reached: `AI_DEMO_LIMIT_USD` (4 per demo PDF set, DWG and models `AI_DEMO_LIMIT_USD_CAD` 1.50; within it `AI_DEMO_LIMIT_USD_PER_SHEET` 0.50 per plan the AI has to read, never passed by estimate; all demo takeoffs of 24 hours `AI_DEMO_LIMIT_USD_PER_DAY` 60), signed-in `AI_LIMIT_USD_PER_SHEET` (0.50 per plan the AI has to read; a plan already begun is finished) up to `AI_LIMIT_USD` (15). The money follows the open plans, not the pages (`chooseSheets`). Steel needs no AI, so it is always complete. A result says in `aiAnswers` how many of its AI answers were stored from an earlier reading, and the quantities page shows it. Give a new AI call a pass name in `router.ts`; change a model or its thinking there or by env, and only after measuring. `AI_LIGHT_MODEL` (empty: one model for everything) is asked first in the passes marked `light`; each of them passes a check to `withEscalation`, and a failed check asks the usual model, whose answer replaces the other one, never mixed. Plan labels and DWG readings are not `light`: code cannot tell when they are wrong. Signed-in users start at most `TAKEOFFS_PER_HOUR` (10) / `TAKEOFFS_PER_DAY` (40). Tests: `cd server && npx vitest run src/services/ai`
- Code first: a plan the software covers completely is not sent to the AI (`codeReading.ts`; `PDF_TAKEOFF_CODE_FIRST=false` turns it off). When the reader learns to see something it does not take off, add it to `other_elements` (`find_other_elements`) so that the plan goes to the AI. Concrete from code replaces the AI's shapes per element and plan; an element with one member of unknown size stays with the AI as a whole
- One upload, two results: PDF drawings and DWG files or models are two takeoffs (two requests, each counted and capped on its own). Show one at a time (`BothTakeoffs.tsx`), never add them together; Excel, corrections and saving use the one shown
- One steel total: all counted steel is in the BOQ, the headline, the elements and the bar sizes. An element whose main bars were not read keeps a rate per m³ for the rest only (`rateKept`), listed after the counted total (`provisionalT`); when the rate is more than the counted steel the page warns. Drawings differ: when the reader meets another style, teach `schedules.py` / `foundations.py` / `rebar_reader.py` the convention with a synthetic test, never one project
- No questions for users: the demo and the dashboard never show a question or a decision waiting for them. Each number is counted, assumed or missing, in these words. Questions about rules go only to an engineer's review link and the steel rules page
- Errors of a takeoff are shown in the user's language: refuse on the server with a `Refusal` code, give it a sentence under `bulkUpload.errors` in the four `dashboard.json` files, and show it through `takeoffError` / `errorText`. Never show the server's English text in a toast
- Steel from PDF (`steelTakeoff/` + `python/pdf_takeoff/rebar_reader.py`): code reads and calculates; AI may only link (ids, never a number; off with `PDF_TAKEOFF_STEEL_LINK_PASS=false`), never return a weight. Change formulas or defaults in `rulebook.ts` only, then run `yarn steel:rules`, and translate new texts in `rulebookText.ts` (a test lists them). Never write a formula or default in the web app: the steel rules page shows what the API sends. Admins' changes on that page are used by every takeoff, so pass the rulebook on (`steelRulebook` in the options, `opts.rulebook`) instead of reading `DEFAULT_SETTINGS`; the command and the skill use the standard rulebook. Anything missing is an Open line, never a guess, unless a rule with `fillsGap` covers it: until that rule is confirmed its lines are **assumed**, with a weight in a sum of its own (`assumed_kg`), never in a total. Use `isCounted(line)`, not `status !== "open"`, when you add weights. Its rough weight goes only into the allowance: a line of its own, two figures, never added to a total, with every open kind listed, also those without a weight. A total with open or assumed lines is always labelled "partial" (set in the calculator; nothing may hide it), and no result is called accurate until the rules it uses are confirmed and it was checked against a reference total. Meterz owns the rules and the checklist: never put a person's name on them, and a rule is "awaiting confirmation", not waiting for someone. A confirmation covers a rule with its defaults: saving another default resets every rule that uses it (`saveRuleEdit`), a title or note does not. Corrections count for their own takeoff only: nothing may learn from them or change a rule or default. In the web app send corrections through `manager.correct`; never edit drafts there. Phases 1 to 4 (rulebook, reader, command, skill, AI linking, app steps) are built; phase 5 (scanned sheets) is out of scope. New reason or remark texts of the engine need an entry in `steelText.ts` and the four `dashboard.json` files; details in `PDF_TAKEOFF.md`. Tests: `cd server && npx vitest run src/services/steelTakeoff`; `cd server/python/pdf_takeoff && python3 -m unittest discover -s tests`
- DWG rebar: `server/python/dwg_parser/rebar_annotations.py` measures bars from callouts (bar-set tags with spread ticks, counted bars, slab meshes over the slab outline) and adds them to totals; NCS layer names decide material (`A-`/`G-` and annotation groups are never material). Tests: `cd server/python/dwg_parser && python3 -m unittest discover -s tests`
- DWG review: `dwg_review.py` (views, overlay tiles with S#/C#/M#/U# ids, `metadata.qs_checks` rule checks) + `server/src/services/dwgReview.ts` (vision model reviews each view → `metadata.ai_review`, flags only; a typical-floor multiplier changes steel only when the QS clicks Apply in `DwgReviewPanel.tsx`). Config `DWG_REVIEW_PASS`, `DWG_REVIEW_MAX_TILES`. Tests: `cd server && yarn test:dwg-review`
- BIM models (.rvt / .ifc) in a bulk upload or ZIP: `python/bim_takeoff/bim_reader.py` reads the structural elements (Revit through the `rvt` reader, from element sizes: exact for rectangular members, slab areas flagged as upper bounds for L-shaped or cut slabs; IFC through IfcOpenShell with exact geometry volumes). Masonry walls and a floor lying on another floor are left out and listed; bar values repeated unchanged across 3+ types of different sizes are family defaults and are dropped (steel then comes from the drawings). `bimTakeoff/` groups the elements into the hybrid calculator's element groups, so the model is measured with the drawing rules. Alone, the model is the takeoff and BOQ; with drawings, the drawings' BOQ stays, `crossCheck` (model vs drawings per BOQ group, variance %) is returned and groups only the model has (e.g. parapets) are added to the BOQ, marked. Web: `BimTakeoffPanel.tsx`. Tests: `cd server && yarn test:bim-takeoff`; Python `cd server/python/bim_takeoff && python3 -m unittest discover -s tests`
- DWG hybrid takeoff (default for DWG/DXF uploads; `DWG_HYBRID_PASS=false` turns it off): AI reads, code measures and calculates. `server/python/dwg_parser/dwg_hybrid.py` (parser flag `--hybrid-dir`) writes per view: plain renders sized so text is legible, the view's text row by row (schedules keep their columns), repeated tag counts, per-layer measures (closed outline areas, linework length, area enclosed by loose lines) and the bars measured from callouts. `server/src/services/dwgHybrid/` runs one vision call per view (`DWG_HYBRID_MAX_VIEWS`, default 30; plans first, then each file's best view, then by score) and one text-only merge call, then `calculator.ts` computes every volume and bar weight (the AI points at layers, never multiplies). The parser closes outlines broken under crossing members (footing edges stopping at a tie beam drawn over them) and reports each layer's linework length outside other layers' outlines, so `clip_layer` measures tie beams between footings (the part inside a footing counted above it only) and blinding between the plain concrete; beams are measured below the slab of their floor; a slab on grade measured on the ground beam linework is the panels between the beams and is billed in m²; plain concrete is billed apart under footings and under tie beams. When it yields quantities, its totals and BOQ replace the code-only ones (kept in `codeOnly`); a failure leaves the code-only result and sets `hybridError`. Web: `HybridTakeoffPanel.tsx`. Replay mode via `PDF_TAKEOFF_REPLAY_DIR`. Tests: `cd server && yarn test:dwg-hybrid`; Python `tests/test_dwg_hybrid.py`
- Revit rebar schedules: `.xlsx/.xlsm/.csv` files in a bulk upload are read as rebar schedules (`rebar_schedule.py`; weight from the sheet, else q × L × members × d²/162.2). Their steel replaces the model/drawing steel for the element groups they cover; copies (≥85% same bars) are counted once and a summary sheet is only checked against the detail sheets with the same bars, by bar size (`gap_by_dia`). A row goes to its own element by partition, comment and mark (a core wall, stair or beam in a column sheet is not a column); rows without a weight are calculated and reported (`calculated_rows`). A Revit file can be asked how many sets of bars it holds (`rebar_objects`), not their sizes, and the reader cannot give most slab outlines: for steel ask for the rebar schedules as Excel / CSV, for exact slabs for an IFC export. Keep `rvt` at 0.31 or newer (`saved_elements()`).
- Steel missing from a DWG or BIM takeoff: `bimTakeoff/steelGaps.ts` names the elements with concrete but no bars, the floors no schedule covers and floors where only links are listed; the last step of `QtoService` (`applySteelGaps`) puts them in `steelGaps` and marks those BOQ lines "(partial)". In the web app a steel total stands with `PartialLabel` and `missing={steelPartial(result)}`; `SteelGaps.tsx` lists them. Nothing is estimated for them. Tests: `cd server/python/bim_takeoff && python3 -m unittest discover -s tests`
- Demo (`/demo`): anyone can start takeoffs that cost AI calls, so `demoGuard.ts` caps them (`DEMO_ENABLED`, `DEMO_MAX_FILES` 10, bar schedules on top of these `DEMO_MAX_SCHEDULES` 20, `DEMO_MAX_UPLOAD_MB` 200, `DEMO_TAKEOFFS_PER_HOUR` 5 per IP, `DEMO_TAKEOFFS_PER_DAY` 100 for all, `DEMO_MAX_CONCURRENT` 2, `DEMO_MAX_SHEETS` 20; counters in MongoDB `demoRateLimits`). The web copies of the file limits are in `web/src/Pages/Demo/demoTakeoffConnection.ts`. The demo and the project page show one takeoff: same pages (files → reading → quantities, for drawings, models and PDFs). Never fork them or ask inside `BulkUpload/` which page it is on; put a difference in data, access or saving into the connection. A new app-shell path must also be added to `APP_SHELL_PATH` in `web/app/entry.server.tsx`, or it is served as a 404. Tests: `cd server && npx vitest run src/routes`
- Demo links: a visitor keeps or sends the quantities without an account, for 7, 30 (standard) or 90 days. They hold numbers only; file names only when ticked; drawings never. The visitor is warned about confidential projects first. They cannot be answered, and only the browser that made one can stop it (its stop key; the server keeps a hash)
- The page of one demo takeoff shows `Quantities` itself with a `readOnly` connection (`KeptTakeoff.tsx`), then what only admins see. An older one says that the full page was not kept
- Admin pages read and open only; a new action there needs a decision. The server decides who may read them (`apiGuards.ts` guards the whole prefix; `adminRoutes.test.ts` checks every route for 401 / 403). Every demo takeoff leaves a run record (`aiRuns`), also without AI and when it failed: kind, number and types of files, sheets, totals, every AI call; never a file name. A record appears when the takeoff has finished and is kept `AI_KEEP_COSTS_DAYS`. Costs are always labelled approximate: the provider's bill of a call, else tokens × list price (`services/ai/prices.ts`, marked `*`), else unknown and the sum is "or more". What was not recorded at the time is said to be so, never shown as 0. Tests: `cd server && npx vitest run src/routes`
- Shared takeoffs (`/share/:id`): a link holds a copy of the numbers, never drawings, pictures, positions, BOQ notes or corrections; file names and one bar per rule only when the person sharing ticks them. `readSharedResult` keeps a fixed list of fields: a new field needs a decision there and in `sharedResultOf`, and a line in both tests. The steel rules go in only when the person making the link may see them (`STEEL_RULES_ACCESS`), without the names of who changed or confirmed them. Answers belong to the link: they never confirm or change a rule (an admin does that on the steel rules page), never change a number, and are deleted with the link, project or account. A link works 7, 30 or 90 days. Its address is a key: keep it out of Google Analytics (`isPrivatePath`), search engines, referrers and the service worker's cache. Tests: `cd server && npx vitest run src/routes/__tests__/shareRoutes.test.ts`; `cd web && yarn test`
- Market prices: Agenda job `market-prices-daily` (03:00 UTC, then every 4 hours for countries that failed; each country is stored once per UTC day; `MARKET_PRICES_DAILY=false` turns it off; model `MARKET_PRICES_MODEL`, default the web-browse model) searches each country in `catalog.ts`, two at a time. Only dated quotes (≤120 days) with a source URL, in t or m³, are kept; indexes are dropped; one per country/material/region/day; a >40% move is flagged `suspect`. Tests: `cd server && yarn test:market-prices`
- Prices in a BOQ: every BOQ (demo, sample, link, project, PDF, Excel) gets its market prices from `priceBoq`, never from a second calculation. Concrete in m³ takes ready-mix concrete, steel in t takes rebar; nothing else is priced. A rate somebody typed or a resource gave is never replaced. Each line says what its price is: market price, assumed (plain concrete at the structural price, or a provisional quantity), own rate, no market price, not priced. Date and source stand with the total, a total with unpriced lines is "Partial", and the assumed part is named. They are prices of the material only. A link keeps the prices of the day it was made; a saved BOQ keeps its own until "Use today's prices". Quantities never depend on prices
- Samples: a real project with an open licence, named with its author and licence wherever a sample is shown; never client drawings, never PDFs in the repository. Their results are made in advance with `yarn samples:build <folder>` (answers from files, no AI) and published with `yarn samples:publish <folder>`; build and publish again when the reader or the rules change. Without the files on S3 the demo shows no samples
- Resources define price URLs per-resource (not project-level); pricing fetches from `Resource.defaultPriceUrl` and falls back to `Resource.defaultRate`, then to KB historical prices
- Accounts: sign up → project → drawings → BOQ works without a workspace, and nothing may ask for one first. `DashboardWorkspace/features/CreateOrJoin.tsx` offers it. The rule who sees a project is in two places that must agree: `canAccessProject` (`middleware/ownership.ts`) and `visibleTo` (`projectService.ts`, for lists and counts); never take a workspace or owner from the request. Projects move into a workspace only when their owner says so (creating a workspace, or "Share with workspace" in the list), never on joining. Deleting an account deletes the projects that are its own. Name and logo of a workspace are the owner's. The knowledge base needs a workspace: hide it without one. Tests: `cd server && npx vitest run src/routes/__tests__/optionalWorkspace.test.ts`
- KB services are workspace-scoped; all KB entries belong to a workspace (not a user or project)
- KB document processing uses `pdf-parse`, `mammoth`, `csv-parser` for text extraction + OpenRouter for AI extraction

## Documentation map

| File | Contents |
|------|----------|
| `README.md` | Quick start, features, tech stack |
| `BOQ_WORKFLOW.md` | Full BOQ workflow, user journey, API endpoints |
| `STRUCTURE.md` | Complete folder structure |
| `CLAUDE.md` | This file |
| `server/python/docs/README.md` | Python QTO module docs |
| `server/python/docs/PDF_TAKEOFF.md` | PDF + AI takeoff pipeline, API, config, tests, limitations |
| `server/python/docs/DEVELOPMENT.md` | Extension guide |
| `server/python/docs/DWG_CONVERSION_SETUP.md` | LibreDWG setup |
| `server/python/docs/RAILWAY_DEPLOYMENT.md` | Railway deployment |
