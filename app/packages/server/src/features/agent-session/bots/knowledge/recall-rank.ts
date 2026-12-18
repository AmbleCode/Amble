/**
 * Keyword recall over a Bot's own memories: keyword matching and nothing more: no embeddings,
 * no model, no service. Pure and deterministic.
 */
export interface RankableMemory {
  id: string;
  title: string;
  text: string;
  updatedAt: number;
}

const TITLE_WEIGHT = 3;
const TEXT_WEIGHT = 1;
/** A token that only starts the same way (plural, tense) counts for less than the exact word. */
const PREFIX_FACTOR = 0.5;
const MIN_PREFIX = 3;

export function tokenize(text: string): string[] {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(tokens.filter((token) => token.length > 1 || /\p{N}/u.test(token)))];
}

function weight(queryToken: string, words: Set<string>): number {
  if (words.has(queryToken)) return 1;
  if (queryToken.length < MIN_PREFIX) return 0;
  for (const word of words)
    if (word.startsWith(queryToken) || (word.length >= MIN_PREFIX && queryToken.startsWith(word)))
      return PREFIX_FACTOR;
  return 0;
}

/**
 * Best match first. Score ties go to a pinned memory, then to the most recently updated one, then to
 * the id.
 */
export function rankMemories<T extends RankableMemory>(
  memories: readonly T[],
  query: string,
  limit: number,
  pinned: ReadonlySet<string> = new Set(),
): T[] {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return [];
  return memories
    .map((memory) => {
      const title = new Set(tokenize(memory.title));
      const text = new Set(tokenize(memory.text));
      let score = 0;
      for (const token of queryTokens)
        score += TITLE_WEIGHT * weight(token, title) + TEXT_WEIGHT * weight(token, text);
      return { memory, score };
    })
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(pinned.has(b.memory.id)) - Number(pinned.has(a.memory.id)) ||
        b.memory.updatedAt - a.memory.updatedAt ||
        a.memory.id.localeCompare(b.memory.id),
    )
    .slice(0, limit)
    .map((row) => row.memory);
}
