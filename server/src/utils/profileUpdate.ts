/**
 * Fields a signed-in user may change on their own profile. Everything else
 * (role, status, subscription, stripeCustomerId, passwordHash, ids, ...) is
 * server-owned: letting the profile update write it would let any user make
 * themselves admin or claim another customer's subscription.
 */
export const USER_EDITABLE_PROFILE_FIELDS = ["name", "picture", "preferences", "location", "timezone"] as const;

const hasOperatorKey = (value: unknown): boolean => {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, nested]) => key.startsWith("$") || key.includes(".") || hasOperatorKey(nested),
  );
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
