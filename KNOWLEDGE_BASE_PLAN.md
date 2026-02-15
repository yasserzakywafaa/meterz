# Workspace Knowledge Base - Implementation Plan

## Vision

Turn every Metriz workspace into a **learning organization**. Members upload files from past projects (BOQ spreadsheets, tender PDFs, pricing schedules, specs). The system extracts structured knowledge -- resource prices, BOQ patterns, project configurations -- and uses it to **pre-fill, suggest, and validate** data across all future projects in that workspace. The AI becomes the workspace's institutional memory.

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                        CLIENT (React)                            │
│  DashboardWorkspace/KnowledgeBase  │  Project Editor (existing)  │
│  ┌─────────┐ ┌──────────┐         │  ┌──────────────────────┐   │
│  │ Upload  │ │ Document │         │  │ Smart Suggestions    │   │
│  │ Panel   │ │ Library  │         │  │ (resources, rates,   │   │
│  └────┬────┘ └────┬─────┘         │  │  descriptions, etc.) │   │
│       │           │                │  └──────────┬───────────┘   │
└───────┼───────────┼────────────────┼─────────────┼───────────────┘
        │           │                              │
        ▼           ▼                              ▼
┌──────────────────────────────────────────────────────────────────┐
│                       SERVER (Express)                            │
│                                                                   │
│  KnowledgeBaseController                                          │
│  ┌─────────────────┐  ┌───────────────────┐  ┌────────────────┐ │
│  │ Upload &        │  │ Processing        │  │ Suggestion     │ │
│  │ Storage         │  │ Pipeline          │  │ Engine         │ │
│  │                 │  │                   │  │                │ │
│  │ • S3 upload     │  │ • PDF → text      │  │ • Resources    │ │
│  │ • Metadata      │  │ • XLSX → JSON     │  │ • Rates        │ │
│  │ • CRUD          │  │ • AI extraction   │  │ • Descriptions │ │
│  │                 │  │ • Knowledge store  │  │ • Settings     │ │
│  └────────┬────────┘  └────────┬──────────┘  └───────┬────────┘ │
│           │                    │                      │          │
│           ▼                    ▼                      ▼          │
│  ┌─────────────┐  ┌────────────────────┐  ┌──────────────────┐  │
│  │  AWS S3     │  │  MongoDB           │  │  OpenRouter AI   │  │
│  │  (files)    │  │  (metadata +       │  │  (extraction +   │  │
│  │             │  │   knowledge)       │  │   suggestions)   │  │
│  └─────────────┘  └────────────────────┘  └──────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

---

## Phase 1: Foundation -- Storage, Upload & Document Library

### Goal
Members can upload files to their workspace's knowledge base. Files are stored on S3, metadata in MongoDB. Basic library UI to browse, view, and delete documents.

### 1.1 Data Model

**New collection: `knowledgeDocuments`**

```typescript
// server/src/models/types/knowledgeBase.ts

export type KBDocumentStatus = "uploaded" | "processing" | "processed" | "failed";
export type KBDocumentType = "pdf" | "xlsx" | "csv" | "docx" | "image" | "other";

export interface KnowledgeDocument {
  _id?: ObjectId;
  workspaceId: string;
  uploadedBy: string;            // userId
  fileName: string;              // original file name
  fileType: KBDocumentType;
  fileSize: number;              // bytes
  s3Key: string;                 // S3 object key
  s3Url: string;                 // full S3 URL
  status: KBDocumentStatus;
  tags?: string[];               // user or AI-assigned tags (e.g. "pricing", "boq", "tender")
  projectName?: string;          // user-provided context: "Al Maadi Tower" etc.
  notes?: string;                // user-provided context
  extractedText?: string;        // raw text extracted from file (truncated if huge)
  createdAt: Date;
  updatedAt: Date;
}
```

**New collection: `knowledgeEntries`** (Phase 2 -- extracted knowledge)

```typescript
export type KnowledgeEntryType = "resource_price" | "boq_pattern" | "project_config" | "general";

export interface KnowledgeEntry {
  _id?: ObjectId;
  workspaceId: string;
  sourceDocumentId: string;      // links back to KnowledgeDocument
  entryType: KnowledgeEntryType;
  data: ResourcePriceEntry | BoqPatternEntry | ProjectConfigEntry | GeneralEntry;
  confidence: number;            // 0-1, AI extraction confidence
  createdAt: Date;
}

// Structured extracted knowledge types
export interface ResourcePriceEntry {
  resourceName: string;
  resourceType: "material" | "labor" | "plant";
  unit: string;
  price: number;
  currency?: string;
  location?: string;             // where this price applies
  date?: string;                 // when this price was valid
  source?: string;               // "BOQ Export - Al Maadi Tower"
}

export interface BoqPatternEntry {
  description: string;
  unit: string;
  typicalQuantityRange?: { min: number; max: number };
  typicalRate?: number;
  smmStyle?: string;             // NRM2, CESMM4, etc.
  projectType?: string;          // high-rise, villa, etc.
}

export interface ProjectConfigEntry {
  projectType?: string;
  location?: { country?: string; region?: string };
  smm?: string;
  riskProfile?: string;
  contingencyPercent?: number;
  currency?: string;
}

export interface GeneralEntry {
  summary: string;
  details?: string;
  category?: string;
}
```

### 1.2 MongoDB Changes

```typescript
// Add to DBCollectionsEnum
knowledgeDocuments = "knowledgeDocuments",
knowledgeEntries = "knowledgeEntries",
```

Indexes:
- `knowledgeDocuments`: `{ workspaceId: 1, createdAt: -1 }`, `{ workspaceId: 1, status: 1 }`
- `knowledgeEntries`: `{ workspaceId: 1, entryType: 1 }`, `{ sourceDocumentId: 1 }`

### 1.3 API Endpoints

```typescript
// Add to endpoints.ts → WORKSPACE section
KNOWLEDGE_BASE: {
  UPLOAD:           "/api/v1/workspace/knowledge-base/upload",
  LIST_DOCUMENTS:   "/api/v1/workspace/knowledge-base/documents",
  GET_DOCUMENT:     (docId: string) => `/api/v1/workspace/knowledge-base/documents/${docId}`,
  DELETE_DOCUMENT:  (docId: string) => `/api/v1/workspace/knowledge-base/documents/${docId}`,
  UPDATE_DOCUMENT:  (docId: string) => `/api/v1/workspace/knowledge-base/documents/${docId}`,
  PROCESS_DOCUMENT: (docId: string) => `/api/v1/workspace/knowledge-base/documents/${docId}/process`,
  LIST_ENTRIES:     "/api/v1/workspace/knowledge-base/entries",
  SUGGEST_RESOURCES: (projectId: string) => `/api/v1/workspace/knowledge-base/suggest/resources/${projectId}`,
  SUGGEST_RATES:     (projectId: string) => `/api/v1/workspace/knowledge-base/suggest/rates/${projectId}`,
}
```

### 1.4 Server Files to Create

| File | Purpose |
|------|---------|
| `server/src/models/types/knowledgeBase.ts` | All KB type interfaces |
| `server/src/services/KnowledgeBaseService.ts` | Document CRUD, S3 upload/delete |
| `server/src/services/KnowledgeProcessingService.ts` | File extraction + AI analysis pipeline |
| `server/src/services/KnowledgeSuggestionService.ts` | Query KB for suggestions |
| `server/src/controllers/KnowledgeBaseController.ts` | HTTP handlers |
| `server/src/routes/knowledgeBaseRoutes.ts` | Route definitions |

### 1.5 S3 Key Structure

```
workspaces/{workspaceId}/knowledge-base/{documentId}/{originalFileName}
```

### 1.6 Upload Flow (Server)

```
1. POST /api/v1/workspace/knowledge-base/upload
   - Multer middleware: memory storage, max 20MB, accepts pdf/xlsx/csv/docx/png/jpg
   - Validate user belongs to workspace
   - Upload buffer to S3 → get URL
   - Create KnowledgeDocument in MongoDB (status: "uploaded")
   - Return document metadata

2. (Optional immediate or manual trigger)
   POST /api/v1/workspace/knowledge-base/documents/:docId/process
   - Set status → "processing"
   - Run extraction pipeline (Phase 2)
   - Set status → "processed" or "failed"
```

### 1.7 Client Files to Create

| File | Purpose |
|------|---------|
| `client/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/` | Feature folder |
| `KnowledgeBase/KnowledgeBaseFeature.tsx` | Main knowledge base view |
| `KnowledgeBase/components/KBUploadPanel.tsx` | File drop zone + metadata form |
| `KnowledgeBase/components/KBDocumentList.tsx` | Document library table |
| `KnowledgeBase/components/KBDocumentDetail.tsx` | Single document view (metadata + entries) |
| `KnowledgeBase/store/` | Context provider, state, manager |

### 1.8 UI Integration

Add a "Knowledge Base" tab or section to the existing `DashboardWorkspace` page. Keep it alongside the existing workspace settings (name, members, resources, logo). The KB is a workspace-level feature, not project-level.

---

## Phase 2: AI Processing Pipeline -- Extract Knowledge from Files

### Goal
When a document is uploaded (or when the user triggers processing), the system extracts structured knowledge entries and stores them. This is the core intelligence layer.

### 2.1 Extraction Pipeline (KnowledgeProcessingService)

```
KnowledgeDocument (S3 file)
        │
        ▼
┌─────────────────────┐
│  1. Content Extract  │  ← pdf-parse (PDF), exceljs (XLSX), csv-parser (CSV)
│     File → raw text  │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│  2. AI Analysis      │  ← OpenRouter: structured extraction prompt
│     text → JSON      │     "Extract all resource prices, BOQ patterns,
│                      │      project config from this document"
└─────────┬───────────┘
          │
          ▼
┌─────────────────────┐
│  3. Store Entries    │  ← MongoDB knowledgeEntries collection
│     JSON → KB        │     Each entry: type, data, confidence, source
└─────────────────────┘
```

### 2.2 Content Extraction by File Type

| Type | Library | What We Extract |
|------|---------|----------------|
| **PDF** | `pdf-parse` (npm) | Full text content. Tender docs, specs, pricing schedules. |
| **XLSX** | `exceljs` (already in deps) | Sheet-by-sheet: detect BOQ tables (item_no, description, qty, unit, rate, amount columns), pricing schedules, resource lists. |
| **CSV** | `csv-parser` (npm) | Tabular data → same column detection as XLSX. |
| **DOCX** | `mammoth` (npm) | Text extraction from Word docs. Specs, scope docs. |

### 2.3 AI Extraction Prompt Strategy

For **XLSX/CSV** (structured BOQ data), we can do a lot without AI:
- Detect columns matching BOQ patterns (item_no, description, quantity, unit, rate, amount)
- Extract resource names + prices + units directly from the data
- Only call AI for ambiguous classification or when column headers are non-standard

For **PDF/DOCX** (unstructured text), we rely more on AI:
```
System: You are a quantity surveying data extractor. Given document text,
extract ALL of the following into JSON:
1. resource_prices: [{ name, type (material/labor/plant), unit, price, currency }]
2. boq_patterns: [{ description, unit, rate, projectType }]
3. project_config: { projectType, location, smm, currency }
4. general_insights: [{ summary, category }]

Return ONLY valid JSON. If a field is uncertain, set confidence to "low".
```

### 2.4 Smart XLSX Parsing (No AI Needed)

Since XLSX BOQ exports from Metriz itself follow a known structure (Item No., Description, Quantity, Unit, Rate, Amount, Notes), we can parse these deterministically:

```typescript
function parseBoqXlsx(workbook: ExcelJS.Workbook): ExtractedData {
  // 1. Find header row by matching column names
  // 2. Read data rows
  // 3. Extract: resource prices, BOQ items, totals
  // 4. Return structured data
}
```

For external XLSX files with unknown structure, fall back to AI column detection.

### 2.5 Processing Limits

- Max file size: 20MB
- Max text extracted per document: 50,000 characters (truncate for AI)
- AI call token limit: 4000 (existing CONFIG.AI_MAX_TOKENS.DEFAULT)
- For large documents: chunk into sections, process each, merge results
- Rate limit processing: max 5 documents queued at once per workspace

### 2.6 New Dependencies

```
pdf-parse        → PDF text extraction
csv-parser       → CSV parsing
mammoth          → DOCX text extraction
```

(`exceljs` already in `server/package.json`)

---

## Phase 3: Suggestion Engine -- Use Knowledge in Projects

### Goal
The extracted knowledge actively helps users in their project workflow. Suggestions appear at the right moments, are non-intrusive, and users can accept/dismiss them.

### 3.1 Integration Points in Existing Workflow

| Workflow Step | Where (existing code) | What KB Suggests |
|--------------|----------------------|-----------------|
| **1. Create project** | `DashboardController.createProject` | Pre-fill settings (location, type, SMM, contingency) based on most common values in KB |
| **2. Add resources** | `ProjectResourcesForm.tsx` | "KB has 12 resources from past projects. Import?" → pre-fill resource library with names, types, units, and average rates |
| **3. QTO upload** | `ProjectBoqView.tsx` (after BOQ populated) | After BOQ items appear, suggest matching resources from KB for each item (auto-link `resourceId`) |
| **4. AI descriptions** | `BoqDescriptionService.suggestBoqDescriptions` | Inject KB context into AI prompt: "In previous projects, similar items were described as..." |
| **5. Pricing** | `BoqPricingService.runBoqPricing` | When no resource URL or rate → suggest from KB: "Steel was $500/tonne in 3 recent projects" |
| **6. Financial advisor** | `FinancialAdvisorService` | Include KB benchmarks in AI prompt: "Historical budgets for similar projects..." |

### 3.2 Suggestion API Endpoints

**Resource Suggestions** (used in step 2 & 3):
```
GET /api/v1/workspace/knowledge-base/suggest/resources/:projectId
```
Returns suggested resources based on project settings (location, type) matched against KB entries.

**Rate Suggestions** (used in step 5):
```
GET /api/v1/workspace/knowledge-base/suggest/rates/:projectId
```
Returns suggested rates for BOQ items based on KB price history.

**Settings Suggestions** (used in step 1):
```
GET /api/v1/workspace/knowledge-base/suggest/settings
```
Returns most common project settings from KB (location, type, SMM, contingency).

### 3.3 KnowledgeSuggestionService Logic

```typescript
// server/src/services/KnowledgeSuggestionService.ts

export async function suggestResources(workspaceId: string, project: Project) {
  // 1. Query knowledgeEntries where workspaceId matches, entryType = "resource_price"
  // 2. Group by resourceName + unit → average price, count occurrences
  // 3. Filter/rank by relevance to project settings (location, type)
  // 4. Return top suggestions with confidence (based on count + recency)
}

export async function suggestRatesForBoq(workspaceId: string, project: Project) {
  // 1. For each unpriced BOQ item:
  //    a. Search KB entries for matching resource name / description
  //    b. Get average price, price range, most recent price
  // 2. Return suggestions per BOQ item
}

export async function suggestProjectSettings(workspaceId: string) {
  // 1. Query knowledgeEntries where entryType = "project_config"
  // 2. Find most common values (location, type, SMM, contingency)
  // 3. Return as defaults
}
```

### 3.4 AI-Enhanced Suggestions (Augmenting Existing Services)

**BoqDescriptionService** -- Add KB context to AI prompt:
```typescript
// Before calling AI, fetch relevant KB BOQ patterns
const kbPatterns = await getRelevantBoqPatterns(workspaceId, items);
const kbContext = kbPatterns.length > 0
  ? `\n\nFor reference, similar items in past projects were described as:\n${kbPatterns.map(p => `- "${p.description}" (${p.unit})`).join("\n")}`
  : "";

// Append kbContext to the existing userContent prompt
```

**BoqPricingService** -- KB as rate fallback:
```typescript
// In runBoqPricing, after resource matching:
// If no URL price and no defaultRate → check KB
if (unitPrice == null) {
  const kbPrice = await getKBPriceForResource(workspaceId, resource.name, resource.unit);
  if (kbPrice) unitPrice = kbPrice.averagePrice;
}
```

### 3.5 Client-Side Suggestion UI

**Pattern:** Non-intrusive suggestion banner/chip that appears contextually.

| Location | UI Element |
|----------|-----------|
| Project Settings form | Info banner: "Based on your workspace knowledge base: Location: Egypt, Type: High-rise, SMM: NRM2" with "Apply" button |
| Resources form | "Import from Knowledge Base" button → modal showing suggested resources with checkboxes |
| BOQ view (after QTO) | Per-row chip: "KB suggests rate: $500/tonne (from 3 projects)" → click to apply |
| Pricing results | Summary note: "5 rates were filled from workspace knowledge base" |

---

## Phase 4: Continuous Learning & Feedback Loop

### Goal
The knowledge base gets smarter over time. When users complete and export projects, the system can learn from the final BOQ. Users can rate suggestions to improve quality.

### 4.1 Auto-Learn from Completed Projects

When a user exports a BOQ (XLSX or PDF), offer to "Add this project to workspace knowledge base":
- Extract the final BOQ items, rates, amounts, resources, settings
- Create KnowledgeEntries automatically
- No file upload needed -- direct extraction from project data

```typescript
// New endpoint
POST /api/v1/workspace/knowledge-base/learn-from-project/:projectId
```

### 4.2 Suggestion Feedback

Track accept/dismiss on suggestions to weight future results:

```typescript
export interface SuggestionFeedback {
  _id?: ObjectId;
  workspaceId: string;
  entryId: string;         // which KB entry was suggested
  projectId: string;
  action: "accepted" | "dismissed" | "modified";
  userId: string;
  createdAt: Date;
}
```

This is a lighter-touch optimization and can be deferred to a later iteration.

---

## Implementation Order & File Summary

### Phase 1 (Foundation) -- Files to create/modify

| Action | File |
|--------|------|
| Create | `server/src/models/types/knowledgeBase.ts` |
| Create | `server/src/services/KnowledgeBaseService.ts` |
| Create | `server/src/controllers/KnowledgeBaseController.ts` |
| Create | `server/src/routes/knowledgeBaseRoutes.ts` |
| Modify | `server/src/models/mongoDb/index.ts` (add collection + indexes) |
| Modify | `server/src/models/endpoints.ts` (add KB endpoints) |
| Modify | `server/src/routes/index.ts` (register KB routes) |
| Create | `client/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/KnowledgeBaseFeature.tsx` |
| Create | `client/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/components/KBUploadPanel.tsx` |
| Create | `client/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/components/KBDocumentList.tsx` |
| Create | `client/src/Pages/Dashboard/DashboardWorkspace/features/KnowledgeBase/store/` |
| Modify | `client/src/Pages/Dashboard/DashboardWorkspace/` (add KB tab/section) |
| Modify | `client/src/application/shared/endpoints.ts` (add KB endpoint URLs) |

### Phase 2 (AI Processing) -- Files to create/modify

| Action | File |
|--------|------|
| Create | `server/src/services/KnowledgeProcessingService.ts` |
| Modify | `server/src/services/KnowledgeBaseService.ts` (trigger processing) |
| Modify | `server/package.json` (add pdf-parse, csv-parser, mammoth) |
| Create | `client/.../KnowledgeBase/components/KBDocumentDetail.tsx` (show extracted entries) |

### Phase 3 (Suggestions) -- Files to create/modify

| Action | File |
|--------|------|
| Create | `server/src/services/KnowledgeSuggestionService.ts` |
| Modify | `server/src/services/BoqDescriptionService.ts` (inject KB context into prompt) |
| Modify | `server/src/services/BoqPricingService.ts` (KB rate fallback) |
| Modify | `server/src/controllers/KnowledgeBaseController.ts` (suggestion endpoints) |
| Modify | `client/.../ProjectResourcesForm.tsx` (import from KB button) |
| Modify | `client/.../ProjectBoqView.tsx` (rate suggestion chips) |
| Modify | `client/.../ProjectSettingsForm.tsx` (settings suggestion banner) |

### Phase 4 (Continuous Learning) -- Files to create/modify

| Action | File |
|--------|------|
| Modify | `server/src/services/KnowledgeBaseService.ts` (learn-from-project) |
| Modify | `server/src/controllers/KnowledgeBaseController.ts` (learn endpoint) |
| Modify | `client/.../ProjectBoqView.tsx` (export → offer to learn) |

---

## Config & Environment Additions

```env
# New env vars (server/.env)
KB_MAX_FILE_SIZE_MB=20
KB_MAX_DOCUMENTS_PER_WORKSPACE=100     # tier-dependent, can scale
KB_AI_EXTRACTION_MAX_CHARS=50000
```

```typescript
// Add to server/src/config.ts
KNOWLEDGE_BASE: {
  MAX_FILE_SIZE_MB: Number(process.env.KB_MAX_FILE_SIZE_MB) || 20,
  MAX_DOCUMENTS_PER_WORKSPACE: Number(process.env.KB_MAX_DOCUMENTS_PER_WORKSPACE) || 100,
  AI_EXTRACTION_MAX_CHARS: Number(process.env.KB_AI_EXTRACTION_MAX_CHARS) || 50000,
  ALLOWED_FILE_TYPES: ["pdf", "xlsx", "xls", "csv", "docx"],
},
```

---

## Subscription Tier Considerations

| Feature | Free | Lite | Basic | Essential | Premium |
|---------|------|------|-------|-----------|---------|
| KB documents | 5 | 20 | 50 | 200 | Unlimited |
| AI processing | 3/month | 10/month | 30/month | 100/month | Unlimited |
| Auto-learn from projects | No | No | Yes | Yes | Yes |
| KB suggestions in BOQ | Basic | Full | Full | Full | Full |
