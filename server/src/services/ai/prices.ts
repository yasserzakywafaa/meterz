/**
 * List prices of the models a takeoff may use, in USD per million tokens (OpenRouter, January 2027). Only for an
 * answer that came without its bill: OpenRouter normally says what a call cost, and that figure is used.
 */
const PRICES: Record<string, { in: number; out: number }> = {
  "anthropic/claude-opus-5.6": { in: 4, out: 20 },
  "anthropic/claude-opus-5.5": { in: 4, out: 20 },
  "anthropic/claude-sonnet-5.6": { in: 2, out: 10 },
  "anthropic/claude-sonnet-5.5": { in: 2, out: 10 },
  "anthropic/claude-haiku-5.5": { in: 0.1, out: 0.5 },
};

/** undefined: this model is not in the list. */
export const listPrice = (model: string, tokensIn = 0, tokensOut = 0): number | undefined => {
  const price = PRICES[model.replace(/:online$/, "")];
  return price && (tokensIn * price.in + tokensOut * price.out) / 1e6;
};
