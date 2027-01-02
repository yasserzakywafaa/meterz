import { BoqItem } from "../models/types/boq";
import { Project } from "../models/types/project";
import { handleOpenRouterAIRequest } from "../utils/openRouterClient";
import CONFIG from "../config";
import { isAllowance } from "./boq/allowanceLine";

export interface FinancialSummary {
  total: number;
  budget: number | null;
  variance: number | null;
  variancePercent: number | null;
  withinBudget: boolean;
  /** lines of the work without a price: the total is then partial, and "within budget" says nothing */
  unpriced: number;
}

export interface ParetoItem {
  item_no: string;
  description: string;
  amount: number;
  cumulativeAmount: number;
  cumulativePercent: number;
}

export interface ValueEngineeringSuggestion {
  suggestion: string;
  estimatedSaving?: string;
}

function sumAmounts(items: BoqItem[]): number {
  return items.reduce((acc, i) => acc + (i.amount ?? 0), 0);
}

export function getFinancialSummary(project: Project): FinancialSummary {
  const items = project.boq?.items ?? [];
  const total = sumAmounts(items);
  const currency = project.settings?.location?.currency;
  // a budget in another currency than the BOQ cannot be compared with it
  const comparable = !currency || !project.boq?.currency || currency === project.boq.currency;
  const budget = comparable ? project.settings?.budget ?? null : null;
  let variance: number | null = null;
  let variancePercent: number | null = null;
  let withinBudget = true;
  if (budget != null && Number.isFinite(budget)) {
    variance = total - budget;
    variancePercent = budget > 0 ? (variance / budget) * 100 : null;
    withinBudget = total <= budget;
  }
  return {
    total,
    budget,
    variance,
    variancePercent,
    withinBudget,
    unpriced: items.filter((i) => !isAllowance(i) && i.amount == null).length,
  };
}

export function getParetoItems(
  project: Project,
  thresholdPercent = 80,
): ParetoItem[] {
  const items = project.boq?.items ?? [];
  const sorted = [...items].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
  const total = sumAmounts(items);
  if (total === 0) return [];
  const result: ParetoItem[] = [];
  let cumulative = 0;
  for (const i of sorted) {
    const amount = i.amount ?? 0;
    cumulative += amount;
    const cumulativePercent = (cumulative / total) * 100;
    result.push({
      item_no: i.item_no,
      description: i.description ?? "",
      amount,
      cumulativeAmount: cumulative,
      cumulativePercent,
    });
    if (cumulativePercent >= thresholdPercent) break;
  }
  return result;
}

export async function getValueEngineeringSuggestions(
  project: Project,
): Promise<ValueEngineeringSuggestion[]> {
  const items = project.boq?.items ?? [];
  const summary = getFinancialSummary(project);
  if (items.length === 0 || summary.budget == null) {
    return [];
  }
  const overBudget = summary.variance != null && summary.variance > 0;
  const systemContent =
    "You are a construction cost advisor. Respond only with valid JSON: { \"suggestions\": [ { \"suggestion\": \"string\", \"estimatedSaving\": \"string or null\" } ] }. Give 3-5 short, actionable suggestions.";
  const userContent = `Project BOQ total: ${summary.total}${summary.unpriced ? ` (partial: ${summary.unpriced} lines have no price)` : ""}. Budget: ${summary.budget}. ${
    overBudget
      ? `Over budget by ${summary.variance}. Suggest 3-5 ways to reduce cost (e.g. substitute materials, reduce scope, value engineering).`
      : "Within budget. Suggest 3-5 optional value engineering improvements."
  }

Top BOQ items (by cost):
${items
  .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
  .slice(0, 15)
  .map((i) => `- ${i.item_no}: ${i.description} = ${i.amount ?? 0}`)
  .join("\n")}

JSON only:`;

  try {
    const response = await handleOpenRouterAIRequest(
      CONFIG.OPENROUTER_DEFAULT_MODEL_NAME,
      [
        { role: "system", content: systemContent },
        { role: "user", content: userContent },
      ],
      { max_tokens: 1500, response_format: { type: "json_object" } },
    );
    const text = response?.choices?.[0]?.message?.content;
    if (!text) return [];
    const parsed = JSON.parse(text) as { suggestions?: ValueEngineeringSuggestion[] };
    return Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  } catch {
    return [];
  }
}
