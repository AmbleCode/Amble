/**
 * Text people and their Bots wrote: names, instructions, messages, memories. The new layout draws
 * it with the same components as its own words, so the places that read it record it here and the
 * catalogue shows it as written, even when it reads the same as a listed phrase. A listed phrase
 * that matches recorded text stays in English where a component draws it; text the code asks for
 * by name (`t("Done")`) is not affected.
 */
const LIMIT = 20_000;
const words = new Set<string>();

export function keepAsWritten(...texts: readonly (string | null | undefined)[]): void {
  for (const text of texts) {
    const core = text?.trim();
    if (!core) continue;
    words.delete(core);
    words.add(core);
  }
  for (const oldest of words) {
    if (words.size <= LIMIT) break;
    words.delete(oldest);
  }
}

export function isOwnWords(text: string): boolean {
  return words.has(text.trim());
}

/** For tests. */
export function forgetOwnWords(): void {
  words.clear();
}
