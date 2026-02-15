import ExcelJS from "exceljs";
import { jsonrepair } from "jsonrepair";
import { handleOpenRouterAIRequest } from "../utils/openRouterClient";
import CONFIG from "../config";
import KnowledgeBaseService from "./KnowledgeBaseService";
import {
  KnowledgeDocument,
  KnowledgeEntry,
  ResourcePriceEntry,
  BoqPatternEntry,
  ProjectConfigEntry,
  GeneralEntry,
} from "../models/types/knowledgeBase";

// ── Content Extraction ─────────────────────────────────────────────
type ExcelJsLoadBuffer = Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];

/**
 * Extract text content from an S3-hosted file based on its type.
 */
async function extractTextFromDocument(
  doc: KnowledgeDocument,
): Promise<string> {
  switch (doc.fileType) {
    case "xlsx":
      return extractTextFromXlsx(doc.s3Url);
    case "csv":
      return extractTextFromCsv(doc.s3Url);
    case "pdf":
      return extractTextFromPdf(doc.s3Url);
    case "docx":
      return extractTextFromDocx(doc.s3Url);
    default:
      throw new Error(`Unsupported file type for extraction: ${doc.fileType}`);
  }
}

async function fetchFileBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch file: ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(new Uint8Array(arrayBuffer));
}

async function extractTextFromXlsx(url: string): Promise<string> {
  const buffer = await fetchFileBuffer(url);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJsLoadBuffer);

  const lines: string[] = [];
  workbook.eachSheet((sheet) => {
    lines.push(`--- Sheet: ${sheet.name} ---`);
    sheet.eachRow((row, rowNumber) => {
      const cells = (row.values as any[])
        .slice(1) // ExcelJS row.values is 1-indexed
        .map((v) => (v != null ? String(v) : ""))
        .join("\t");
      lines.push(cells);
    });
  });

  return lines.join("\n");
}

async function extractTextFromCsv(url: string): Promise<string> {
  const buffer = await fetchFileBuffer(url);
  return buffer.toString("utf-8");
}

async function extractTextFromPdf(url: string): Promise<string> {
  try {
    const pdfParse = require("pdf-parse");
    const buffer = await fetchFileBuffer(url);
    const data = await pdfParse(buffer);
    return data.text || "";
  } catch {
    // pdf-parse may not be installed; return a note
    return "[PDF text extraction unavailable - install pdf-parse]";
  }
}

async function extractTextFromDocx(url: string): Promise<string> {
  try {
    const mammoth = require("mammoth");
    const buffer = await fetchFileBuffer(url);
    const result = await mammoth.extractRawText({ buffer });
    return result.value || "";
  } catch {
    return "[DOCX text extraction unavailable - install mammoth]";
  }
}

// ── Smart XLSX Parsing (deterministic, no AI) ──────────────────────

interface ParsedBoqRow {
  item_no?: string;
  description: string;
  quantity?: number;
  unit?: string;
  rate?: number;
  amount?: number;
  notes?: string;
}

/**
 * Try to parse an XLSX as a BOQ spreadsheet by detecting header columns.
 * Returns structured rows if BOQ-like headers are found, otherwise null.
 */
async function parseXlsxAsBoq(
  url: string,
): Promise<ParsedBoqRow[] | null> {
  const buffer = await fetchFileBuffer(url);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJsLoadBuffer);

  // Find a sheet with BOQ-like headers
  for (const sheet of workbook.worksheets) {
    const headerMap = findBoqHeaders(sheet);
    if (!headerMap) continue;

    const rows: ParsedBoqRow[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber <= headerMap.headerRow) return;
      const values = row.values as any[];
      const desc = values[headerMap.description];
      if (!desc || String(desc).trim() === "") return;

      rows.push({
        item_no: headerMap.item_no ? String(values[headerMap.item_no] || "") : undefined,
        description: String(desc).trim(),
        quantity: headerMap.quantity ? toNumber(values[headerMap.quantity]) : undefined,
        unit: headerMap.unit ? String(values[headerMap.unit] || "").trim() : undefined,
        rate: headerMap.rate ? toNumber(values[headerMap.rate]) : undefined,
        amount: headerMap.amount ? toNumber(values[headerMap.amount]) : undefined,
        notes: headerMap.notes ? String(values[headerMap.notes] || "").trim() : undefined,
      });
    });

    if (rows.length > 0) return rows;
  }

  return null;
}

interface HeaderMap {
  headerRow: number;
  item_no?: number;
  description: number;
  quantity?: number;
  unit?: number;
  rate?: number;
  amount?: number;
  notes?: number;
}

const HEADER_PATTERNS: Record<string, RegExp> = {
  item_no: /item.?no|item.?#|no\.?$/i,
  description: /desc|item.?description|particulars|work.?item/i,
  quantity: /qty|quantity|quant/i,
  unit: /^unit$|uom|measure/i,
  rate: /^rate$|unit.?rate|price|unit.?price|cost/i,
  amount: /amount|total|sum|value/i,
  notes: /note|remark|comment/i,
};

function findBoqHeaders(sheet: ExcelJS.Worksheet): HeaderMap | null {
  // Scan first 10 rows for a header row
  for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
    const row = sheet.getRow(r);
    const values = row.values as any[];
    const map: Partial<HeaderMap> = { headerRow: r };

    for (let c = 1; c < values.length; c++) {
      const cell = String(values[c] || "").trim();
      if (!cell) continue;
      for (const [key, pattern] of Object.entries(HEADER_PATTERNS)) {
        if (pattern.test(cell) && !(key in map)) {
          (map as any)[key] = c;
        }
      }
    }

    // Must at least have description to be a valid BOQ header
    if (map.description) {
      return map as HeaderMap;
    }
  }
  return null;
}

function toNumber(val: any): number | undefined {
  if (val == null) return undefined;
  const n = typeof val === "number" ? val : parseFloat(String(val).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

// ── AI-Based Extraction ────────────────────────────────────────────

interface AIExtractionResult {
  resource_prices: ResourcePriceEntry[];
  boq_patterns: BoqPatternEntry[];
  project_config: ProjectConfigEntry | null;
  general_insights: GeneralEntry[];
}

async function extractKnowledgeWithAI(
  text: string,
  fileName: string,
): Promise<AIExtractionResult> {
  const truncated = text.slice(0, CONFIG.KNOWLEDGE_BASE.AI_EXTRACTION_MAX_CHARS);

  const systemContent = `You are a quantity surveying data extractor. Given document text from a construction project file, extract structured data into JSON.

Return ONLY valid JSON with this exact shape:
{
  "resource_prices": [{ "resourceName": "string", "resourceType": "material"|"labor"|"plant", "unit": "string", "price": number, "currency": "string or null", "location": "string or null", "date": "string or null" }],
  "boq_patterns": [{ "description": "string", "unit": "string", "typicalRate": number_or_null, "projectType": "string or null" }],
  "project_config": { "projectType": "string or null", "location": { "country": "string or null", "region": "string or null" }, "smm": "string or null", "currency": "string or null" } or null,
  "general_insights": [{ "summary": "string", "category": "string or null" }]
}

Extract ALL resource prices you can find. For BOQ patterns, extract unique item descriptions with their units and typical rates. Be thorough.`;

  const userContent = `Extract knowledge from this construction/QS document.
File name: "${fileName}"

Document text:
---
${truncated}
---

JSON only:`;

  try {
    const response = await handleOpenRouterAIRequest(
      CONFIG.OPENROUTER_DEFAULT_MODEL_NAME,
      [
        { role: "system", content: systemContent },
        { role: "user", content: userContent },
      ],
      {
        max_tokens: CONFIG.AI_MAX_TOKENS.KB_EXTRACTION,
        response_format: { type: "json_object" },
      },
    );

    const content = response?.choices?.[0]?.message?.content;
    if (!content) return emptyResult();

    let parsed: Partial<AIExtractionResult>;
    try {
      parsed = JSON.parse(content) as Partial<AIExtractionResult>;
    } catch (parseErr) {
      // Model output may be truncated by max_tokens, producing invalid JSON (e.g. unterminated string).
      // Try to repair and parse so we still save whatever was extracted.
      try {
        const repaired = jsonrepair(content);
        parsed = JSON.parse(repaired) as Partial<AIExtractionResult>;
      } catch (repairErr) {
        console.error("❌ AI extraction failed (parse + repair):", parseErr);
        return emptyResult();
      }
    }
    return {
      resource_prices: Array.isArray(parsed.resource_prices) ? parsed.resource_prices : [],
      boq_patterns: Array.isArray(parsed.boq_patterns) ? parsed.boq_patterns : [],
      project_config: parsed.project_config ?? null,
      general_insights: Array.isArray(parsed.general_insights) ? parsed.general_insights : [],
    };
  } catch (err) {
    console.error("❌ AI extraction failed:", err);
    return emptyResult();
  }
}

function emptyResult(): AIExtractionResult {
  return {
    resource_prices: [],
    boq_patterns: [],
    project_config: null,
    general_insights: [],
  };
}

// ── Main Processing Pipeline ───────────────────────────────────────

/**
 * Process a knowledge base document: extract text, parse/analyze, store entries.
 */
async function processDocument(docId: string): Promise<number> {
  const doc = await KnowledgeBaseService.getDocument(docId);
  if (!doc) throw new Error("Knowledge base document not found");

  await KnowledgeBaseService.updateDocumentStatus(docId, "processing");

  try {
    // 1. Extract raw text
    const extractedText = await extractTextFromDocument(doc);
    if (!extractedText || extractedText.length < 10) {
      await KnowledgeBaseService.updateDocumentStatus(docId, "failed", {
        processingError: "Could not extract meaningful text from file",
      });
      return 0;
    }

    const workspaceId = doc.workspaceId;
    const now = new Date();
    const entries: KnowledgeEntry[] = [];

    // 2. For XLSX, try deterministic BOQ parsing first
    if (doc.fileType === "xlsx") {
      const boqRows = await parseXlsxAsBoq(doc.s3Url);
      if (boqRows && boqRows.length > 0) {
        for (const row of boqRows) {
          // Extract resource prices from rows that have rate
          if (row.rate && row.rate > 0 && row.description) {
            entries.push({
              workspaceId,
              sourceDocumentId: docId,
              entryType: "resource_price",
              data: {
                resourceName: row.description,
                resourceType: "material", // default, AI can refine later
                unit: row.unit || "unit",
                price: row.rate,
                source: doc.projectName || doc.fileName,
              } as ResourcePriceEntry,
              confidence: 0.9, // high confidence from structured data
              createdAt: now,
            });
          }

          // BOQ patterns from all rows
          if (row.description && row.unit) {
            entries.push({
              workspaceId,
              sourceDocumentId: docId,
              entryType: "boq_pattern",
              data: {
                description: row.description,
                unit: row.unit,
                typicalRate: row.rate,
              } as BoqPatternEntry,
              confidence: 0.9,
              createdAt: now,
            });
          }
        }
      }
    }

    // 3. Always run AI extraction for richer understanding
    const aiResult = await extractKnowledgeWithAI(extractedText, doc.fileName);

    for (const rp of aiResult.resource_prices) {
      if (!rp.resourceName || !rp.price) continue;
      entries.push({
        workspaceId,
        sourceDocumentId: docId,
        entryType: "resource_price",
        data: {
          ...rp,
          source: rp.source || doc.projectName || doc.fileName,
        },
        confidence: 0.7,
        createdAt: now,
      });
    }

    for (const bp of aiResult.boq_patterns) {
      if (!bp.description || !bp.unit) continue;
      entries.push({
        workspaceId,
        sourceDocumentId: docId,
        entryType: "boq_pattern",
        data: bp,
        confidence: 0.7,
        createdAt: now,
      });
    }

    if (aiResult.project_config) {
      entries.push({
        workspaceId,
        sourceDocumentId: docId,
        entryType: "project_config",
        data: aiResult.project_config,
        confidence: 0.6,
        createdAt: now,
      });
    }

    for (const gi of aiResult.general_insights) {
      if (!gi.summary) continue;
      entries.push({
        workspaceId,
        sourceDocumentId: docId,
        entryType: "general",
        data: gi,
        confidence: 0.5,
        createdAt: now,
      });
    }

    // 4. Save all entries
    const savedCount = await KnowledgeBaseService.saveEntries(entries);

    // 5. Update document status
    await KnowledgeBaseService.updateDocumentStatus(docId, "processed", {
      extractedText: extractedText.slice(0, 5000), // store a preview
      entriesCount: savedCount,
    });

    return savedCount;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown processing error";
    await KnowledgeBaseService.updateDocumentStatus(docId, "failed", {
      processingError: errorMsg,
    });
    throw err;
  }
}

const KnowledgeProcessingService = {
  processDocument,
  extractTextFromDocument,
  parseXlsxAsBoq,
  extractKnowledgeWithAI,
};

export default KnowledgeProcessingService;
