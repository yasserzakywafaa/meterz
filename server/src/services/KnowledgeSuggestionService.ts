import KnowledgeBaseService from "./KnowledgeBaseService";
import ProjectServices from "./projectService";
import { Project } from "../models/types/project";
import { BoqItem } from "../models/types/boq";
import {
  KnowledgeEntry,
  ResourcePriceEntry,
  BoqPatternEntry,
  ProjectConfigEntry,
  KBResourceSuggestion,
  KBRateSuggestion,
  KBSettingsSuggestion,
} from "../models/types/knowledgeBase";

// ── Resource Suggestions ───────────────────────────────────────────

/**
 * Suggest resources for a project based on knowledge base entries.
 * Groups resource prices by name+unit, averages prices, ranks by occurrence count.
 */
export async function suggestResources(
  workspaceId: string,
  projectId: string,
): Promise<KBResourceSuggestion[]> {
  const entries = await KnowledgeBaseService.getEntriesByWorkspace(
    workspaceId,
    "resource_price",
  );
  if (entries.length === 0) return [];

  // Group by resourceName + unit (case-insensitive)
  const grouped = new Map<
    string,
    {
      prices: number[];
      type: "material" | "labor" | "plant";
      unit: string;
      name: string;
      currency?: string;
      sources: Set<string>;
      totalConfidence: number;
    }
  >();

  for (const entry of entries) {
    const data = entry.data as ResourcePriceEntry;
    if (!data.resourceName || !data.price) continue;

    const key = `${data.resourceName.toLowerCase()}|${(data.unit || "").toLowerCase()}`;
    const existing = grouped.get(key);
    const source = data.source || "Unknown";

    if (existing) {
      existing.prices.push(data.price);
      existing.sources.add(source);
      existing.totalConfidence += entry.confidence;
    } else {
      grouped.set(key, {
        prices: [data.price],
        type: data.resourceType || "material",
        unit: data.unit || "unit",
        name: data.resourceName,
        currency: data.currency,
        sources: new Set([source]),
        totalConfidence: entry.confidence,
      });
    }
  }

  // Build suggestions sorted by occurrence count (most common first)
  const suggestions: KBResourceSuggestion[] = [];
  for (const [, group] of grouped) {
    const avgPrice =
      Math.round(
        (group.prices.reduce((a, b) => a + b, 0) / group.prices.length) * 100,
      ) / 100;
    const avgConfidence = group.totalConfidence / group.prices.length;

    suggestions.push({
      resourceName: group.name,
      resourceType: group.type,
      unit: group.unit,
      suggestedRate: avgPrice,
      currency: group.currency,
      occurrences: group.prices.length,
      confidence: Math.round(avgConfidence * 100) / 100,
      sources: Array.from(group.sources),
    });
  }

  return suggestions.sort((a, b) => b.occurrences - a.occurrences);
}

// ── Rate Suggestions for BOQ Items ─────────────────────────────────

/**
 * Suggest rates for unpriced BOQ items based on KB knowledge.
 */
export async function suggestRatesForBoq(
  workspaceId: string,
  projectId: string,
): Promise<KBRateSuggestion[]> {
  const project = (await ProjectServices.getProjectById(projectId)) as Project | null;
  if (!project?.boq?.items?.length) return [];

  const entries = await KnowledgeBaseService.getEntriesByWorkspace(
    workspaceId,
    "resource_price",
  );
  if (entries.length === 0) return [];

  // Build a lookup: lowercase name fragments -> prices
  const priceIndex = new Map<string, { prices: number[]; source: string; currency?: string }[]>();
  for (const entry of entries) {
    const data = entry.data as ResourcePriceEntry;
    if (!data.resourceName || !data.price) continue;

    const key = data.resourceName.toLowerCase();
    const existing = priceIndex.get(key) || [];
    existing.push({
      prices: [data.price],
      source: data.source || "Knowledge Base",
      currency: data.currency,
    });
    priceIndex.set(key, existing);
  }

  const suggestions: KBRateSuggestion[] = [];

  for (const item of project.boq.items) {
    // Skip items that already have a rate
    if (item.rate != null && item.rate > 0) continue;

    const descLower = (item.description || "").toLowerCase();

    // Find matching resources by fuzzy name matching
    let bestMatch: { avgPrice: number; source: string; currency?: string; score: number } | null = null;

    for (const [name, entries] of priceIndex) {
      // Check if the item description contains the resource name or vice versa
      if (descLower.includes(name) || name.includes(descLower)) {
        const allPrices = entries.flatMap((e) => e.prices);
        const avgPrice =
          Math.round(
            (allPrices.reduce((a, b) => a + b, 0) / allPrices.length) * 100,
          ) / 100;
        const score = descLower === name ? 1.0 : 0.6;

        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            avgPrice,
            source: entries[0].source,
            currency: entries[0].currency,
            score,
          };
        }
      }
    }

    if (bestMatch) {
      suggestions.push({
        item_no: item.item_no,
        description: item.description,
        suggestedRate: bestMatch.avgPrice,
        currency: bestMatch.currency,
        confidence: bestMatch.score,
        source: bestMatch.source,
      });
    }
  }

  return suggestions;
}

// ── Settings Suggestions ───────────────────────────────────────────

/**
 * Suggest project settings based on the most common configurations in the KB.
 */
export async function suggestProjectSettings(
  workspaceId: string,
): Promise<KBSettingsSuggestion | null> {
  const entries = await KnowledgeBaseService.getEntriesByWorkspace(
    workspaceId,
    "project_config",
  );
  if (entries.length === 0) return null;

  // Collect all config values and pick the most common
  const types: string[] = [];
  const countries: string[] = [];
  const regions: string[] = [];
  const smms: string[] = [];
  const currencies: string[] = [];
  const risks: string[] = [];
  const contingencies: number[] = [];

  for (const entry of entries) {
    const data = entry.data as ProjectConfigEntry;
    if (data.projectType) types.push(data.projectType);
    if (data.location?.country) countries.push(data.location.country);
    if (data.location?.region) regions.push(data.location.region);
    if (data.smm) smms.push(data.smm);
    if (data.currency) currencies.push(data.currency);
    if (data.riskProfile) risks.push(data.riskProfile);
    if (data.contingencyPercent != null) contingencies.push(data.contingencyPercent);
  }

  return {
    projectType: mostCommon(types),
    location: {
      country: mostCommon(countries),
      region: mostCommon(regions),
    },
    smm: mostCommon(smms),
    riskProfile: mostCommon(risks),
    contingencyPercent:
      contingencies.length > 0
        ? Math.round(
            (contingencies.reduce((a, b) => a + b, 0) / contingencies.length) * 100,
          ) / 100
        : undefined,
    currency: mostCommon(currencies),
    confidence: Math.min(entries.length / 5, 1), // higher confidence with more data points
  };
}

// ── BOQ Context for AI ─────────────────────────────────────────────

/**
 * Get relevant BOQ patterns from KB to inject into AI prompts.
 */
export async function getBoqPatternsForContext(
  workspaceId: string,
  items: Pick<BoqItem, "description" | "unit">[],
): Promise<string> {
  const entries = await KnowledgeBaseService.getEntriesByWorkspace(
    workspaceId,
    "boq_pattern",
  );
  if (entries.length === 0) return "";

  // Find entries whose descriptions are similar to the provided items
  const relevant: string[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const itemDescLower = (item.description || "").toLowerCase();
    for (const entry of entries) {
      const data = entry.data as BoqPatternEntry;
      const entryDescLower = (data.description || "").toLowerCase();

      if (
        (itemDescLower.includes(entryDescLower) ||
          entryDescLower.includes(itemDescLower)) &&
        !seen.has(data.description)
      ) {
        seen.add(data.description);
        relevant.push(`- "${data.description}" (${data.unit})`);
        if (relevant.length >= 15) break; // cap context length
      }
    }
    if (relevant.length >= 15) break;
  }

  if (relevant.length === 0) return "";

  return `\n\nFor reference, similar items in past workspace projects were described as:\n${relevant.join("\n")}`;
}

/**
 * Get KB resource price for a resource name + unit (for pricing fallback).
 */
export async function getKBPriceForResource(
  workspaceId: string,
  resourceName: string,
  resourceUnit: string,
): Promise<{ averagePrice: number; currency?: string } | null> {
  const entries = await KnowledgeBaseService.getEntriesByWorkspace(
    workspaceId,
    "resource_price",
  );
  if (entries.length === 0) return null;

  const nameLower = resourceName.toLowerCase();
  const unitLower = resourceUnit.toLowerCase();
  const matchingPrices: number[] = [];
  let currency: string | undefined;

  for (const entry of entries) {
    const data = entry.data as ResourcePriceEntry;
    const entryName = (data.resourceName || "").toLowerCase();
    const entryUnit = (data.unit || "").toLowerCase();

    if (
      (entryName.includes(nameLower) || nameLower.includes(entryName)) &&
      entryUnit === unitLower &&
      data.price > 0
    ) {
      matchingPrices.push(data.price);
      if (!currency && data.currency) currency = data.currency;
    }
  }

  if (matchingPrices.length === 0) return null;

  const averagePrice =
    Math.round(
      (matchingPrices.reduce((a, b) => a + b, 0) / matchingPrices.length) * 100,
    ) / 100;

  return { averagePrice, currency };
}

// ── Helpers ────────────────────────────────────────────────────────

function mostCommon(arr: string[]): string | undefined {
  if (arr.length === 0) return undefined;
  const counts = new Map<string, number>();
  for (const v of arr) {
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [v, count] of counts) {
    if (count > bestCount) {
      best = v;
      bestCount = count;
    }
  }
  return best;
}

const KnowledgeSuggestionService = {
  suggestResources,
  suggestRatesForBoq,
  suggestProjectSettings,
  getBoqPatternsForContext,
  getKBPriceForResource,
};

export default KnowledgeSuggestionService;
