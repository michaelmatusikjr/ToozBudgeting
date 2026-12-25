// One-time move of payee default categories to suggestions, so nothing is filed without the person confirming it.
// Remove once no budget, backup or older app can still hold `defaultCategoryId`.

/** The default wins over an older suggestion: it is the one that was being filled in. */
export function withoutDefaultCategory({ defaultCategoryId, ...p }) {
  return { ...p, suggestedCategoryId: defaultCategoryId || p.suggestedCategoryId || "" };
}
