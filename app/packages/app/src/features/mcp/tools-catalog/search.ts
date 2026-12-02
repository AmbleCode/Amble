/** Every whitespace-delimited query token must occur in the combined public text. */
export function matchesCatalogSearch(
  query: string,
  texts: readonly (string | null | undefined)[],
): boolean {
  const normalizedQuery = query.normalize("NFKC").toLowerCase().trim();
  if (!normalizedQuery) return true;
  const haystack = texts.join(" ").normalize("NFKC").toLowerCase();
  return normalizedQuery.split(/\s+/u).every((token) => haystack.includes(token));
}
