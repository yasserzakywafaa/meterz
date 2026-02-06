# Project Folder Structure

    metriz
    │── client
    │   ├── build/
    │   ├── node_modules/
    │   ├── public/
    │   │   ├── icons/
    │   │   ├── sitemaps/
    │   │   ├── app.webmanifest.json
    │   │   ├── generate-nonce.js
    │   │   ├── index.html
    │   │   ├── robots.txt
    │   │   ├── serviceworker.js
    │   │   └── sw-register.js
    │   ├── src/
    │   │   ├── application/
    │   │   │   ├── layouts/
    │   │   │   ├── shared/          # endpoints, axios, app_constants, themes
    │   │   │   ├── store/
    │   │   │   ├── App.scss
    │   │   │   ├── App.tsx
    │   │   │   ├── AppContent.tsx
    │   │   │   ├── AppContextProviders.ts
    │   │   │   ├── routes.ts
    │   │   ├── Pages/
    │   │   │   ├── Dashboard/
    │   │   │   │   ├── DashboardProject/
    │   │   │   │   │   ├── DashboardProject.tsx   # tabs: Quantity Takeoff, BOQ, Settings
    │   │   │   │   │   ├── features/
    │   │   │   │   │   │   ├── ProjectSettingsForm.tsx    # location, budget, risk, SMM, price URLs
    │   │   │   │   │   │   ├── ProjectResourcesForm.tsx   # resource library (material/labor/plant)
    │   │   │   │   │   │   ├── ProjectBoqView.tsx          # BOQ table, generate descriptions, pricing, financial summary, export
    │   │   │   │   │   │   ├── BulkUpload/                 # QTO upload
    │   │   │   │   │   │   └── shared/                     # BoqTableEditable, BoqTable
    │   │   │   │   │   └── store/
    │   │   │   │   ├── DashboardProjects/
    │   │   │   │   ├── DashboardOverview/
    │   │   │   │   └── ...
    │   │   │   └── ...
    │   │   ├── components/
    │   │   ├── shared/
    │   │   │   ├── types/           # project, resource, boq (mirror server)
    │   │   │   ├── hooks/
    │   │   │   ├── utils/
    │   │   │   └── ...
    │   │   ├── assets/
    │   │   └── index.tsx
    │   ├── .env
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── yarn.lock
    │── server
    │   ├── node_modules/
    │   ├── src/
    │   │   ├── controllers/        # DashboardController (BOQ suggest-descriptions, price, financial-summary, value-engineering, export/xlsx?template=)
    │   │   ├── middleware/
    │   │   ├── models/
    │   │   │   ├── types/          # project (settings), resource, boq
    │   │   │   └── endpoints.ts
    │   │   ├── routes/
    │   │   ├── services/
    │   │   │   ├── projectService.ts
    │   │   │   ├── BoqDescriptionService.ts   # AI SMM descriptions
    │   │   │   ├── PriceFetchService.ts       # URL fetch + AI price extraction
    │   │   │   ├── BoqPricingService.ts       # rate buildup, update BOQ
    │   │   │   ├── FinancialAdvisorService.ts # budget vs total, Pareto, value-engineering AI
    │   │   │   ├── BoqExportService.ts        # XLSX (default + detailed tender pack), PDF
    │   │   │   ├── QtoService.ts
    │   │   │   └── ...
    │   │   ├── utils/
    │   │   │   ├── openRouterClient.ts
    │   │   │   └── webUrlFetcher.ts
    │   │   ├── config.ts
    │   │   ├── cors-config.ts
    │   │   └── server.ts
    │   ├── .env
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── yarn.lock
    ├── .gitignore
    ├── README.md
    ├── STRUCTURE.md
    ├── BOQ_WORKFLOW.md             # Automated BOQ logic and user journey
    └── yarn.lock
