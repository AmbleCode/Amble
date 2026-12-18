// Adapted from https://github.com/get-bb/bb plugins/prompt-library/ranking.ts (MIT).
const WORD = /[\p{L}\p{N}]+/gu;
const OPENING_LENGTH = 200;
const TYPO_MIN_LENGTH = 4;
const BM25_K1 = 1.2;
const BM25_B = 0.75;
const RECENCY_HALF_LIFE_MS = 7 * 86_400_000;

type MatchKind = "exact" | "prefix" | "typo" | "substring" | "abbreviation";

const MATCH_WEIGHTS: Record<MatchKind, number> = {
  exact: 1,
  prefix: 0.7,
  typo: 0.5,
  substring: 0.4,
  abbreviation: 0.3,
};

function foldCase(text: string): string {
  const folded = text.toLowerCase();
  if (folded.length === text.length) return folded;
  return Array.from(text, (char) => {
    const lower = char.toLowerCase();
    return lower.length === char.length ? lower : char;
  }).join("");
}

function normalizeOpening(text: string): string {
  return foldCase(text.trimStart().slice(0, OPENING_LENGTH)).replace(/\s+/gu, " ");
}

function isSpace(char: string): boolean {
  return /\s/u.test(char);
}

function startsWithOpening(text: string, opening: string): boolean {
  let position = 0;
  while (position < text.length && isSpace(text[position]!)) position += 1;
  for (let index = 0; index < opening.length; index += 1) {
    const char = text[position];
    if (char === undefined) return false;
    if (isSpace(char)) {
      if (opening[index] !== " ") return false;
      while (position < text.length && isSpace(text[position]!)) position += 1;
      continue;
    }
    const lower = char.toLowerCase();
    if ((lower.length === 1 ? lower : char) !== opening[index]) return false;
    position += 1;
  }
  return true;
}

export function queryTerms(query: string): string[] {
  return [...new Set(foldCase(query).match(WORD) ?? [])];
}

function withinOneTypo(left: string, right: string): boolean {
  if (Math.abs(left.length - right.length) > 1) return false;
  let prefix = 0;
  while (prefix < left.length && prefix < right.length && left[prefix] === right[prefix]) {
    prefix += 1;
  }
  let leftEnd = left.length - 1;
  let rightEnd = right.length - 1;
  while (leftEnd >= prefix && rightEnd >= prefix && left[leftEnd] === right[rightEnd]) {
    leftEnd -= 1;
    rightEnd -= 1;
  }
  const leftSpan = leftEnd - prefix + 1;
  const rightSpan = rightEnd - prefix + 1;
  if (leftSpan <= 1 && rightSpan <= 1) return true;
  return (
    leftSpan === 2 &&
    rightSpan === 2 &&
    left[prefix] === right[prefix + 1] &&
    left[prefix + 1] === right[prefix]
  );
}

function matchesAbbreviation(word: string, query: string): boolean {
  if (query.length < 2 || word.length <= query.length) return false;
  if (word[0] !== query[0]) return false;
  let queryIndex = 1;
  for (let wordIndex = 1; wordIndex < word.length && queryIndex < query.length; wordIndex += 1) {
    if (word[wordIndex] === query[queryIndex]) queryIndex += 1;
  }
  return queryIndex === query.length;
}

function matchKind(word: string, term: string): MatchKind | null {
  if (word === term) return "exact";
  if (word.startsWith(term)) return "prefix";
  if (
    term.length >= TYPO_MIN_LENGTH &&
    word.length >= TYPO_MIN_LENGTH &&
    withinOneTypo(word, term)
  ) {
    return "typo";
  }
  if (term.length >= 2 && word.includes(term)) return "substring";
  if (matchesAbbreviation(word, term)) return "abbreviation";
  return null;
}

function analyze(text: string): { length: number; counts: Map<string, number> } {
  const counts = new Map<string, number>();
  let length = 0;
  for (const [word] of foldCase(text).matchAll(WORD)) {
    length += 1;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return { length, counts };
}

export interface SearchablePromptDoc<T> {
  item: T;
  text: string;
  time: number;
  exactTitleMatch?: boolean;
}

export function rankPromptMatches<T>(
  query: string,
  docs: readonly SearchablePromptDoc<T>[],
  now: number,
): T[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return docs.map((doc) => doc.item);
  const opening = normalizeOpening(query);

  const analyzedDocs = docs.map((doc) => ({
    ...doc,
    ...analyze(doc.text),
  }));
  const totalLength = analyzedDocs.reduce((sum, doc) => sum + doc.length, 0);
  const avgLength = analyzedDocs.length === 0 ? 1 : Math.max(1, totalLength / analyzedDocs.length);

  const matchedDocs: Array<{
    item: T;
    exactTitleMatch: boolean;
    prefix: boolean;
    quality: number;
    score: number;
    time: number;
  }> = [];

  for (const doc of analyzedDocs) {
    let quality = 0;
    let tfScore = 0;
    let allMatched = true;
    for (const term of terms) {
      let bestWeight = 0;
      let weightedTf = 0;
      for (const [word, count] of doc.counts) {
        const kind = matchKind(word, term);
        if (!kind) continue;
        const weight = MATCH_WEIGHTS[kind];
        if (weight > bestWeight) bestWeight = weight;
        weightedTf += count * weight;
      }
      if (bestWeight === 0) {
        allMatched = false;
        break;
      }
      quality += bestWeight;
      const norm = 1 - BM25_B + BM25_B * (doc.length / avgLength);
      tfScore += (weightedTf * (BM25_K1 + 1)) / (weightedTf + BM25_K1 * norm);
    }
    if (!allMatched) continue;
    const prefix = opening.length > 0 && startsWithOpening(doc.text, opening);
    const recency = Math.exp(-Math.max(0, now - doc.time) / RECENCY_HALF_LIFE_MS);
    const score = (prefix ? 2 : 0) + tfScore + recency * 0.5;
    matchedDocs.push({
      item: doc.item,
      exactTitleMatch: doc.exactTitleMatch === true,
      prefix,
      quality,
      score,
      time: doc.time,
    });
  }

  matchedDocs.sort(
    (left, right) =>
      Number(right.exactTitleMatch) - Number(left.exactTitleMatch) ||
      Number(right.prefix) - Number(left.prefix) ||
      right.quality - left.quality ||
      right.score - left.score ||
      right.time - left.time,
  );

  return matchedDocs.map((entry) => entry.item);
}
