# Workspace Knowledge Base

## Overview

The Workspace Knowledge Base (KB) turns every Meterz workspace into a **learning organization**. Members upload files from past projects -- BOQ spreadsheets, tender PDFs, pricing schedules, specification documents -- and the system extracts structured knowledge: resource prices, BOQ patterns, and project configurations. This knowledge is then used to **pre-fill, suggest, and validate** data across all future projects in the workspace.

The KB acts as the workspace's institutional memory, making each new project benefit from the collective experience of all previous ones.

---

## How It Works

### 1. Upload Documents

Workspace members upload previous project files through the Knowledge Base section on the Workspace page. Supported formats:

| Format | Library Used | What Gets Extracted |
|--------|-------------|-------------------|
| **XLSX / XLS** | exceljs | BOQ tables (item numbers, descriptions, quantities, units, rates, amounts), pricing schedules, resource lists |
| **PDF** | pdf-parse | Full text content from tender documents, specifications, pricing schedules |
| **CSV** | csv-parser | Tabular data with same column detection as XLSX |
| **DOCX** | mammoth | Text from Word documents -- specs, scope documents, reports |

Files are stored in **AWS S3** under `workspaces/{workspaceId}/knowledge-base/{documentId}/{fileName}`. Metadata is stored in the `knowledgeDocuments` MongoDB collection.

**Size limit:** 25 MB per file.

### 2. AI Processing Pipeline

After upload, documents are processed through an extraction pipeline that converts raw file content into structured knowledge entries:

```
File (S3)
    │
    ▼
Content Extraction          ← Deterministic parsing (pdf-parse, exceljs, csv-parser, mammoth)
    │
    ▼
Structured Data Detection   ← For XLSX/CSV: detect BOQ column patterns (item_no, description,
    │                          quantity, unit, rate, amount) and extract directly (confidence: 0.9)
    ▼
AI Extraction               ← For unstructured text (PDF/DOCX): OpenRouter AI extracts
    │                          resource prices, BOQ patterns, and project config (confidence: 0.7)
    ▼
Knowledge Entries            ← Stored in MongoDB `knowledgeEntries` collection
```

**Smart XLSX parsing:** When an XLSX file follows a recognizable BOQ structure (standard column headers like "Description", "Quantity", "Unit", "Rate", "Amount"), the system extracts data deterministically without AI, achieving higher confidence scores (0.9). AI is only invoked for ambiguous or unstructured content.

### 3. Knowledge Entry Types

Each extracted piece of knowledge is stored as a typed entry:

| Entry Type | What It Contains | Used For |
|-----------|-----------------|---------|
| **resource_price** | Resource name, type (material/labor/plant), unit, price, currency, location | Suggesting resources, rate fallback |
| **boq_pattern** | Description, unit, typical rate, SMM style, project type | Enriching AI description suggestions |
| **project_config** | Project type, location, SMM standard, risk profile, contingency, currency | Pre-filling new project settings |
| **general** | Summary text and category | Contextual reference |

Each entry includes a **confidence score** (0-1) reflecting extraction reliability, and links back to its source document.

### 4. Suggestions Across the Platform

Knowledge entries power suggestions at key points in the project workflow:

| Workflow Step | What the KB Suggests |
|--------------|---------------------|
| **Add resources** | "KB Suggestions" button on the Resources form shows resources found in past projects. Users can import individually or all at once. |
| **AI descriptions** | KB BOQ patterns are injected into the AI prompt so descriptions benefit from past project terminology and SMM conventions. |
| **Pricing (Fill Rates)** | When a resource has no Price URL and no Default Rate, the system falls back to the average KB price for that resource name and unit. |
| **Learn from project** | "Learn from this project" option in the BOQ view captures the current project's BOQ, resources, and settings as new knowledge entries -- no file upload needed. |

### 5. Learn from Completed Projects

Users can contribute to the knowledge base without uploading files. From the BOQ tab's menu, selecting **"Learn from this project"** extracts:

- All BOQ items with their final rates and amounts → `boq_pattern` entries
- All resources with their rates → `resource_price` entries
- Project settings (location, type, SMM, contingency) → `project_config` entries

This creates a feedback loop where each completed project makes the KB smarter for future ones.

---

## Architecture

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
│  │ KnowledgeBase   │  │ KnowledgeProcess  │  │ KnowledgeSug-  │ │
│  │ Service         │  │ ingService        │  │ gestionService │ │
│  │                 │  │                   │  │                │ │
│  │ • S3 upload     │  │ • PDF → text      │  │ • Resources    │ │
│  │ • Metadata CRUD │  │ • XLSX → JSON     │  │ • Rates        │ │
│  │ • Learn from    │  │ • AI extraction   │  │ • Settings     │ │
│  │   project       │  │ • Entry storage   │  │ • BOQ patterns │ │
│  └────────┬────────┘  └────────┬──────────┘  └───────┬────────┘ │
│           │                    │                      │          │
│           ▼                    ▼                      ▼          │
│  ┌─────────────┐  ┌────────────────────┐  ┌──────────────────┐  │
│  │  AWS S3     │  │  MongoDB           │  │  OpenRouter AI   │  │
│  │  (files)    │  │  (documents +      │  │  (extraction +   │  │
│  │             │  │   entries)         │  │   suggestions)   │  │
│  └─────────────┘  └────────────────────┘  └──────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

---

## Data Model

### knowledgeDocuments Collection

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | Document ID |
| `workspaceId` | string | Owning workspace |
| `uploadedBy` | string | User ID of uploader |
| `fileName` | string | Original file name |
| `fileType` | string | pdf, xlsx, xls, csv, docx |
| `fileSize` | number | Size in bytes |
| `s3Key` | string | S3 object key |
| `s3Url` | string | Full S3 URL |
| `status` | string | uploaded, processing, processed, error |
| `processingError` | string? | Error message if processing failed |
| `entriesCount` | number? | Count of extracted entries |
| `createdAt` | Date | Upload timestamp |
| `updatedAt` | Date | Last modification |

### knowledgeEntries Collection

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | Entry ID |
| `workspaceId` | string | Owning workspace |
| `sourceDocumentId` | string | Source document reference |
| `entryType` | string | resource_price, boq_pattern, project_config, general |
| `data` | object | Typed data payload (varies by entryType) |
| `confidence` | number | 0-1 extraction confidence score |
| `createdAt` | Date | Extraction timestamp |

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/v1/workspace/knowledge-base/upload` | Upload a document to S3 + create metadata |
| GET | `/api/v1/workspace/knowledge-base/documents` | List all documents in workspace |
| GET | `/api/v1/workspace/knowledge-base/documents/:docId` | Get single document details |
| PUT | `/api/v1/workspace/knowledge-base/documents/:docId` | Update document metadata |
| DELETE | `/api/v1/workspace/knowledge-base/documents/:docId` | Delete document + S3 file + entries |
| POST | `/api/v1/workspace/knowledge-base/documents/:docId/process` | Trigger AI extraction pipeline |
| GET | `/api/v1/workspace/knowledge-base/entries` | List all knowledge entries |
| GET | `/api/v1/workspace/knowledge-base/suggest/resources/:projectId` | Get resource suggestions for a project |
| GET | `/api/v1/workspace/knowledge-base/suggest/rates/:projectId` | Get rate suggestions for BOQ items |
| GET | `/api/v1/workspace/knowledge-base/suggest/settings` | Get suggested project settings |
| POST | `/api/v1/workspace/knowledge-base/learn/:projectId` | Extract knowledge from completed project |

---

## Integration Points with Existing Services

### BoqDescriptionService
When generating AI-powered SMM-compliant BOQ descriptions, the service fetches relevant BOQ patterns from the KB and injects them into the AI prompt. This gives the AI real examples from the workspace's past projects, improving description quality and consistency.

### BoqPricingService
During the "Fill Rates" operation, the pricing waterfall is:
1. **Price URL** -- AI extracts live price from the resource's configured webpage
2. **Default Rate** -- Falls back to the manually-set default rate on the resource
3. **KB Historical Price** -- Falls back to the average price from knowledge base entries matching the resource name and unit

The KB fallback is wrapped in a try/catch so it never blocks the pricing pipeline.

### ProjectResourcesForm
A "KB Suggestions" button fetches resource suggestions and displays them in a collapsible panel. Users can:
- Import individual resources with one click
- Import all new resources at once
- See which resources are already in their library (marked with a check)

### ProjectBoqView
A "Learn from this project" menu item lets users feed their completed project data back into the knowledge base, creating a continuous improvement loop.

---

## S3 Storage Structure

```
workspaces/
  {workspaceId}/
    knowledge-base/
      {documentId}/
        {originalFileName}
```

---

## Confidence Scoring

| Source | Confidence | Rationale |
|--------|-----------|-----------|
| Deterministic XLSX BOQ parsing | 0.9 | Structured data with recognized column headers |
| AI extraction from unstructured text | 0.7 | AI-inferred, may have interpretation errors |
| Learn from project (direct data) | 0.95 | Comes directly from user-validated project data |

Higher-confidence entries are weighted more heavily when calculating suggestion averages and rankings.
