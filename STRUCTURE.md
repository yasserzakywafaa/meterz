# Project Folder Structure

    meterz
    │── web                              # React PWA frontend
    │   ├── public/
    │   │   ├── icons/                      # Favicon and PWA app icons (multiple sizes)
    │   │   ├── sitemaps/                   # XML sitemaps for SEO
    │   │   ├── scripts/                    # SW version updater, nonce generator
    │   │   ├── app.webmanifest.json        # PWA manifest
    │   │   ├── index.html                  # Entry HTML
    │   │   ├── robots.txt
    │   │   ├── serviceworker.js            # Service worker for offline/PWA
    │   │   └── sw-register.js              # Service worker registration
    │   ├── src/
    │   │   ├── application/
    │   │   │   ├── layouts/                # DashboardLayout (sidebar, breadcrumbs)
    │   │   │   ├── shared/                 # endpoints, axiosConfig, app_constants, themes
    │   │   │   ├── store/                  # Global state (React Context: state, manager, store, Provider)
    │   │   │   ├── App.tsx                 # Root component
    │   │   │   ├── AppContent.tsx          # Router & main layout
    │   │   │   ├── AppContextProviders.ts  # Context provider composition
    │   │   │   └── routes.ts              # Route path definitions
    │   │   ├── Pages/
    │   │   │   ├── Dashboard/
    │   │   │   │   ├── DashboardProject/
    │   │   │   │   │   ├── DashboardProject.tsx   # Tabs: Settings (0), Quantity Takeoff (1), BOQ (2)
    │   │   │   │   │   ├── features/
    │   │   │   │   │   │   ├── ProjectSettingsForm.tsx    # location, budget, risk, SMM, contingency
    │   │   │   │   │   │   ├── ProjectResourcesForm.tsx   # resource library (material/labor/plant)
    │   │   │   │   │   │   ├── ProjectBoqView.tsx          # BOQ table, generate descriptions, pricing, financial summary, export
    │   │   │   │   │   │   ├── BulkUpload/                 # QTO upload (file drop, staging, results)
    │   │   │   │   │   │   │   ├── BulkUploadFeature.tsx   # Files → reading → quantities
    │   │   │   │   │   │   │   ├── components/             # FileDropZone, FileList, TakeoffProgressPanel, Quantities, NotCounted, ClientBoqCompare
    │   │   │   │   │   │   │   ├── drawings/               # Drawing explorer: tabs per drawing and element
    │   │   │   │   │   │   │   ├── share/                  # Demo links, review links for an engineer
    │   │   │   │   │   │   │   ├── PdfReviewStep/          # Corrections, what the totals rest on
    │   │   │   │   │   │   │   │   └── Corrections.tsx         # Optional corrections
    │   │   │   │   │   │   │   └── store/
    │   │   │   │   │   │   └── shared/                     # BoqTableEditable, BoqTable
    │   │   │   │   │   └── store/                          # Project page context
    │   │   │   │   ├── DashboardProjects/                  # Project list page
    │   │   │   │   ├── DashboardOverview/                  # Dashboard overview/stats
    │   │   │   │   ├── DashboardProfile/                   # User profile page
    │   │   │   │   ├── DashboardWorkspace/                 # Workspace management
    │   │   │   │   ├── DashboardNewTakeoff/                # New takeoff: files first, the project is made from them
    │   │   │   │   └── Admin/
    │   │   │   │       ├── DashboardAdminUsers/            # Admin user list
    │   │   │   │       ├── DashboardAdminUser/             # Single admin user editor
    │   │   │   │       ├── DashboardAdminProjects/         # All projects
    │   │   │   │       ├── DashboardAdminWorkspaces/       # All workspaces
    │   │   │   │       ├── DashboardAdminDemos/            # Demo takeoffs with their AI calls and cost, demo links with views
    │   │   │   │       ├── DashboardAdminSettings/         # Settings in tabs: prices, steel rules
    │   │   │   │       ├── shared/                         # List from the server, page head, figures, formats
    │   │   │   │       └── DashboardSteelRules/            # Steel rules: Meterz rule checklist, map, rule cards, edit dialog
    │   │   │   ├── Features/                               # Marketing features page
    │   │   │   ├── Pricing/                                # Pricing page with modal
    │   │   │   ├── Brand/                                  # Brand guidelines page (/brand, /brand.md)
    │   │   │   ├── Contact/                                # Contact/support form
    │   │   │   ├── HowItWorks/                             # How it works page
    │   │   │   ├── Login.tsx, Register.tsx                  # Auth pages
    │   │   │   ├── PaymentStatus/                          # Post-payment status
    │   │   │   ├── PrivacyPolicy/, TermsAndConditions/     # Legal pages
    │   │   │   └── NotFound/                               # 404 page
    │   │   ├── components/
    │   │   │   ├── Modals/                 # LoginModal, RegisterModal, PricingModal, InstallAppModal, CancelSubscriptionModal
    │   │   │   └── shared/                 # ApplicationBar, Footer, Logo (inline SVG), Pricing, HowItWorks, TakeoffSample, TimeSaver, LandingSections (shared section parts), Scene (animated scenes), Auth
    │   │   ├── shared/
    │   │   │   ├── types/                  # project, resource, boq, user, workspace, payment (mirror server types)
    │   │   │   ├── hooks/                  # useAutoScroll, useDetectScroll, useDeviceSize, useDetectBrowserType
    │   │   │   ├── utils/                  # getCurrencyCode, dateTimeUtils, schemaOrg (JSON-LD generators)
    │   │   │   ├── mockedData/             # Mock data for development
    │   │   │   ├── languages.ts, countries.ts
    │   │   │   └── ...
    │   │   ├── assets/
    │   │   │   ├── fonts/                  # Archivo, Plex Sans Arabic (woff2, OFL)
    │   │   │   ├── images/                 # Images
    │   │   │   └── scss/                   # Global styles, grid, fonts
    │   │   └── index.tsx                   # React entry point
    │   ├── .env.example
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── yarn.lock
    │── server                              # Express backend + Python QTO
    │   ├── src/
    │   │   ├── controllers/
    │   │   │   ├── DashboardController.ts  # Projects CRUD, BOQ suggest-descriptions, price, financial-summary, value-engineering, export
    │   │   │   ├── AuthController.ts       # User auth, Google/LinkedIn OAuth callbacks
    │   │   │   ├── PaymentsController.ts   # Stripe checkout, subscriptions, webhooks
    │   │   │   ├── WorkspaceController.ts  # Workspace CRUD, members, join codes
    │   │   │   ├── ContactController.ts    # Contact form submissions
    │   │   │   ├── ScheduleController.ts   # Scheduled tasks
    │   │   │   └── TestController.ts       # Health checks
    │   │   ├── routes/
    │   │   │   ├── index.ts                # Route aggregation
    │   │   │   ├── dashboardRoutes.ts      # Project, BOQ, QTO, admin endpoints
    │   │   │   ├── authRoutes.ts           # Auth, OAuth, token endpoints
    │   │   │   ├── paymentsRoutes.ts       # Stripe payment endpoints
    │   │   │   ├── paymentsWebhooksRoutes.ts # Stripe webhook (before express.json())
    │   │   │   ├── workspaceRoutes.ts      # Workspace management endpoints
    │   │   │   ├── contactRoutes.ts        # Contact form endpoint
    │   │   │   ├── scheduleRoutes.ts       # Scheduled tasks endpoints
    │   │   │   └── ...
    │   │   ├── services/
    │   │   │   ├── QtoService.ts                 # DWG/DXF processing: spawns Python parser, mergeBoqItems, aggregateResults
    │   │   │   ├── PdfTakeoffService.ts          # PDF + AI takeoff orchestration (extract → label → compute), recompute
    │   │   │   ├── pdfTakeoff/
    │   │   │   │   ├── pdfExtractor.ts           # Spawns python/pdf_takeoff/pdf_extractor.py
    │   │   │   │   ├── sheetLabeller.ts          # Vision LLM labelling (OpenRouter), JSON schema, sanitiser
    │   │   │   │   ├── corrections.ts            # Record of corrections: checked, stamped, applied to the drafts
    │   │   │   │   ├── PdfQuantityCalculator.ts  # Deterministic scale/area/volume/steel + BOQ items
    │   │   │   │   └── tests/pdfTakeoff.fixture.test.ts  # yarn test:pdf-takeoff
    │   │   │   ├── BoqDescriptionService.ts      # AI SMM-compliant description suggestions
    │   │   │   ├── PriceFetchService.ts           # URL fetch + AI price extraction per resource
    │   │   │   ├── BoqPricingService.ts           # Rate buildup (resource matching, contingency), update BOQ
    │   │   │   ├── FinancialAdvisorService.ts     # Budget vs total, Pareto (cost drivers), value-engineering AI
    │   │   │   ├── BoqExportService.ts            # XLSX (default + detailed tender pack), PDF export
    │   │   │   ├── projectService.ts              # Project CRUD, BOQ update
    │   │   │   ├── workspaceService.ts            # Workspace CRUD, members, join codes
    │   │   │   ├── dashboardService.ts            # Dashboard stats
    │   │   │   ├── tokenService.ts                # JWT creation/verification
    │   │   │   ├── passportService.ts             # Passport.js setup
    │   │   │   ├── googleService.ts               # Google OAuth & Analytics
    │   │   │   ├── email/
    │   │   │   │   ├── emailTemplateService.ts    # Handlebars template rendering
    │   │   │   │   ├── registrationEmailService.ts # Welcome email on signup
    │   │   │   │   ├── templates/                 # Handlebars email templates
    │   │   │   │   └── utils/                     # Plain text generator
    │   │   │   ├── contact/                       # Contact form service
    │   │   │   ├── amazonS3/                      # S3 client (server-core)
    │   │   │   ├── media.ts                       # Every stored file: private S3 objects, keys in MongoDB
    │   │   │   ├── takeoffs.ts                    # Takeoffs kept with their project, restart, deletion
    │   │   │   ├── storageCleanup.ts              # Daily deletion of what is over its time
    │   │   │   ├── agenda/                        # Job scheduling (Agenda)
    │   │   │   │   ├── agendaService.ts
    │   │   │   │   └── jobs/
    │   │   │   └── webhooks/                      # N8N webhook integrations
    │   │   ├── middleware/
    │   │   │   ├── authMiddleware.ts               # JWT authentication
    │   │   │   └── apiAuthMiddleware.ts            # API key authentication
    │   │   ├── strategies/
    │   │   │   ├── googleStrategy.ts               # Passport Google OAuth 2.0
    │   │   │   └── linkedinStrategy.ts             # Passport LinkedIn OAuth 2.0
    │   │   ├── models/
    │   │   │   ├── types/
    │   │   │   │   ├── project.ts                  # Project, ProjectSettingsEmbedded, SteelUpliftFactors
    │   │   │   │   ├── qto.ts                      # NEW: LayerInfo, LayerMapping, UpliftMapping, PrescanResponse, QtoOverrides, QtoConfidenceMetadata
    │   │   │   │   ├── boq.ts                      # BoqItem, BoqDocument, QtoSummaryEmbedded, TenderInfoEmbedded
    │   │   │   │   ├── resource.ts                 # Resource (material/labor/plant)
    │   │   │   │   ├── user.ts                     # User, UserSubscription, subscription tiers
    │   │   │   │   ├── workspace.ts                # Workspace, WorkspaceMember
    │   │   │   │   ├── payment.ts                  # Payment types
    │   │   │   │   ├── integrations.ts             # External service types
    │   │   │   │   ├── database.ts                 # Database connection types
    │   │   │   │   └── express.d.ts                # Express augmentation (AuthenticatedRequest)
    │   │   │   ├── mongoDb/
    │   │   │   │   ├── index.ts                    # Database init & connection
    │   │   │   │   └── crudOperations.ts           # MongoDB CRUD helpers
    │   │   │   └── endpoints.ts                    # API endpoint path constants
    │   │   ├── utils/
    │   │   │   ├── openRouterClient.ts             # OpenRouter AI API wrapper
    │   │   │   ├── webUrlFetcher.ts                # HTTP content fetcher with timeout
    │   │   │   ├── cryptoUtils.ts                  # Encryption utilities
    │   │   │   ├── generateApiKey.ts               # API key generation
    │   │   │   ├── fileSystem.ts                   # File system helpers
    │   │   │   ├── getUserType.ts                  # User type/tier resolution
    │   │   │   ├── languages.ts                    # Language utilities
    │   │   │   └── stringUtils.ts                  # String helpers
    │   │   ├── config.ts                           # Environment config, subscription tiers, project limits
    │   │   ├── cors-config.ts                      # CORS configuration
    │   │   └── server.ts                           # Express app entry point (port 16002 default)
    │   ├── python/                                 # Python DWG/DXF parser
    │   │   ├── dwg_parser/
    │   │   │   ├── __init__.py
    │   │   │   ├── main.py                         # CLI entry point
    │   │   │   ├── dwg_parser.py                   # Core extraction logic (ezdxf)
    │   │   │   ├── dwg_utils.py                    # Helper utilities
    │   │   │   ├── config.py                       # Configuration, layer keywords, thresholds
    │   │   │   └── utils/
    │   │   │       ├── logger.py                   # Logging
    │   │   │       └── validators.py               # Input validation
    │   │   ├── pdf_takeoff/
    │   │   │   ├── pdf_extractor.py                # Vector PDF → polygons, text, scale, labelled sheet images (PyMuPDF)
    │   │   │   └── tests/make_fixture.py           # Synthetic slab plan with known quantities
    │   │   ├── requirements.txt                    # Python dependencies (ezdxf, pymupdf)
    │   │   └── docs/
    │   │       ├── README.md                       # QTO module features & setup
    │   │       ├── PDF_TAKEOFF.md                  # PDF + AI takeoff pipeline, API, config
    │   │       ├── DEVELOPMENT.md                  # Extension & customization guide
    │   │       ├── DWG_CONVERSION_SETUP.md         # LibreDWG installation
    │   │       └── RAILWAY_DEPLOYMENT.md           # Railway deployment guide
    │   ├── .env.example                            # Server env template
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── Dockerfile                              # Multi-stage: LibreDWG builder + Node+Python runtime
    │   ├── docker-compose.yml
    │   ├── .dockerignore
    │   └── yarn.lock
    ├── .gitignore
    ├── README.md                                   # Quick start & features overview
    ├── STRUCTURE.md                                # This file
    ├── BOQ_WORKFLOW.md                             # Automated BOQ logic and user journey
    ├── CLAUDE.md                                   # Claude Code project knowledge
    └── yarn.lock
