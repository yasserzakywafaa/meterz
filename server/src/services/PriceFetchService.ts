import { handleFetchUrlData } from "../utils/webUrlFetcher";
import { handleOpenRouterAIRequest } from "../utils/openRouterClient";
import CONFIG from "../config";
import { Resource } from "../models/types/resource";

/**
 * Use AI to extract a single numeric price from webpage text for a given resource.
 */
export async function extractPriceFromText(
  pageText: string,
  resourceName: string,
  unit: string,
): Promise<{ price: number; currency?: string } | null> {
  const systemContent =
    "You extract pricing information from text. Respond only with valid JSON: { \"price\": number, \"currency\": \"string or null\" }. If no clear price found, return { \"price\": null }.";
  const userContent = `From the following webpage text, extract the current price for: "${resourceName}" in unit "${unit}".
Return a single number (price per unit). If multiple prices appear, use the most relevant or average.
Webpage text (excerpt):
---
${pageText.slice(0, 6000)}
---
JSON only:`;

  try {
    const response = await handleOpenRouterAIRequest(
      CONFIG.OPENROUTER_DEFAULT_MODEL_NAME,
      [
        { role: "system", content: systemContent },
        { role: "user", content: userContent },
      ],
      { max_tokens: 200, response_format: { type: "json_object" } },
    );
    const text = response?.choices?.[0]?.message?.content;
    if (!text) return null;
    const parsed = JSON.parse(text) as { price?: number | null; currency?: string };
    if (parsed.price != null && Number.isFinite(parsed.price)) {
      return { price: Number(parsed.price), currency: parsed.currency ?? undefined };
    }
  } catch {
    // ignore parse or API errors
  }
  return null;
}

/**
 * Fetch URLs and extract prices for resources that have defaultPriceUrl.
 * Returns map of resourceId -> price per unit (from URL or null if not found).
 */
export async function getPricesForResources(
  resources: Resource[],
  projectPriceUrls: string[] = [],
): Promise<Map<string, number>> {
  const urlSet = new Set<string>(projectPriceUrls.filter(Boolean));
  resources.forEach((r) => {
    if (r.defaultPriceUrl?.trim()) urlSet.add(r.defaultPriceUrl.trim());
  });
  const urls = Array.from(urlSet);
  if (urls.length === 0) {
    return new Map();
  }

  const urlToText = await handleFetchUrlData(urls);
  const result = new Map<string, number>();

  await Promise.all(
    resources.map(async (r) => {
      if (!r.defaultPriceUrl?.trim()) {
        if (r.defaultRate != null && Number.isFinite(r.defaultRate)) {
          result.set(r._id, r.defaultRate);
        }
        return;
      }
      const text = urlToText.get(r.defaultPriceUrl.trim());
      if (text) {
        const extracted = await extractPriceFromText(text, r.name, r.unit);
        if (extracted?.price != null) {
          result.set(r._id, extracted.price);
          return;
        }
      }
      if (r.defaultRate != null && Number.isFinite(r.defaultRate)) {
        result.set(r._id, r.defaultRate);
      }
    }),
  );

  return result;
}
