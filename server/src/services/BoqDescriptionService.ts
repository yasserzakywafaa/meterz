import { BoqItem } from "../models/types/boq";
import { handleOpenRouterAIRequest } from "../utils/openRouterClient";
import CONFIG from "../config";
import KnowledgeSuggestionService from "./KnowledgeSuggestionService";

export interface SuggestDescriptionsInput {
  items: Array<Pick<BoqItem, "item_no" | "description" | "quantity" | "unit" | "notes">>;
  smm?: string;
  projectType?: string;
  location?: { country?: string; region?: string };
  workspaceId?: string;
}

export interface SuggestionItem {
  item_no: string;
  suggestedDescription: string;
  confidence?: string;
}

/**
 * Call AI to suggest SMM-compliant BOQ descriptions for raw QTO items.
 * Returns suggestions keyed by item_no; does not mutate project.
 */
export async function suggestBoqDescriptions(
  input: SuggestDescriptionsInput,
): Promise<SuggestionItem[]> {
  const { items, smm = "custom", projectType, location, workspaceId } = input;
  if (!items.length) {
    return [];
  }

  // Fetch KB context for richer AI suggestions
  let kbContext = "";
  if (workspaceId) {
    try {
      kbContext = await KnowledgeSuggestionService.getBoqPatternsForContext(
        workspaceId,
        items,
      );
    } catch {
      // KB context is optional; don't block descriptions if it fails
    }
  }

  const smmGuidance =
    smm === "NRM2"
      ? "Use NRM2 (New Rules of Measurement) style: clear, measurable, work-based descriptions."
      : smm === "CESMM4"
        ? "Use CESMM4 (Civil Engineering Standard Method of Measurement) style."
        : "Use standard construction BOQ wording: precise, measurable, and professional.";

  const locationContext =
    location?.country || location?.region
      ? ` Project location: ${[location.region, location.country].filter(Boolean).join(", ")}.`
      : "";
  const projectContext = projectType ? ` Project type: ${projectType}.` : "";

  const userContent = `Convert the following raw quantity takeoff items into professional, SMM-compliant BOQ descriptions.

${smmGuidance}${locationContext}${projectContext}${kbContext}

Items (JSON array):
${JSON.stringify(
  items.map((i) => ({
    item_no: i.item_no,
    description: i.description,
    quantity: i.quantity,
    unit: i.unit,
    notes: i.notes || "",
  })),
)}

Respond with a JSON object only, no markdown or explanation, in this exact shape:
{ "items": [ { "item_no": "1", "suggestedDescription": "...", "confidence": "high" | "medium" | "low" } ] }
Each item_no must appear exactly once. suggestedDescription must be a single line, suitable for a BOQ column.`;

  const systemContent = `You are a quantity surveyor expert. Output only valid JSON with the structure specified. No other text.`;

  const model = CONFIG.OPENROUTER_DEFAULT_MODEL_NAME;
  const response = await handleOpenRouterAIRequest(
    model,
    [
      { role: "system", content: systemContent },
      { role: "user", content: userContent },
    ],
    {
      max_tokens: CONFIG.AI_MAX_TOKENS.DEFAULT,
      response_format: { type: "json_object" },
    },
  );

  const text = response?.choices?.[0]?.message?.content;
  if (!text || typeof text !== "string") {
    throw new Error("AI did not return a valid response");
  }

  let parsed: { items?: SuggestionItem[] };
  try {
    parsed = JSON.parse(text) as { items?: SuggestionItem[] };
  } catch {
    throw new Error("AI response was not valid JSON");
  }

  const list = Array.isArray(parsed.items) ? parsed.items : [];
  return list.filter(
    (x): x is SuggestionItem =>
      typeof x?.item_no === "string" && typeof x?.suggestedDescription === "string",
  );
}
