/**
 * Fields a signed-in user may change on their own profile. Everything else
 * (role, status, subscription, stripeCustomerId, passwordHash, ids, ...) is
 * server-owned: letting the profile update write it would let any user make
 * themselves admin or claim another customer's subscription.
 */
export const USER_EDITABLE_PROFILE_FIELDS = ["name", "picture", "preferences", "location", "timezone"] as const;

/** Deeper than any real profile value; anything past it is rejected. */
const MAX_DEPTH = 20;

/**
 * True when any key at any depth is a Mongo operator (`$...`) or dotted path,
 * or the value nests deeper than MAX_DEPTH. Iterative, so deeply nested JSON
 * can't overflow the stack.
 */
const hasOperatorKey = (value: unknown): boolean => {
  const stack: Array<[unknown, number]> = [[value, 0]];
  while (stack.length) {
    const [current, depth] = stack.pop()!;
    if (!current || typeof current !== "object") continue;
    if (depth > MAX_DEPTH) return true;
    for (const [key, nested] of Object.entries(current as Record<string, unknown>)) {
      if (key.startsWith("$") || key.includes(".")) return true;
      stack.push([nested, depth + 1]);
    }
  }
  return false;
};

/** The allowed subset of `input`; `undefined` when it holds nothing allowed or contains Mongo operator keys. */
export const pickProfileUpdate = (
  input: unknown,
  allowed: readonly string[] = USER_EDITABLE_PROFILE_FIELDS,
): Record<string, unknown> | undefined => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  if (hasOperatorKey(input)) return undefined;
  const picked: Record<string, unknown> = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(input, key)) picked[key] = (input as Record<string, unknown>)[key];
  }
  return Object.keys(picked).length ? picked : undefined;
};
