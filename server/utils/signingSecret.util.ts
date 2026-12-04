/** Missing signing configuration must never downgrade to a public, predictable key. */
export function signingSecret(): string {
  const value = process.env.MY_SECERT_KEY;
  if (!value || value.length < 32) throw new Error("MY_SECERT_KEY must contain at least 32 characters.");
  return value;
}
