// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import {
  MEMORY_MAX_ACTIVE_FACTS,
  MEMORY_FACT_MAX_LENGTH,
  type MemoryDoc,
  type MemoryFact,
} from "./contracts.js";

export interface MemoryAsker {
  botId: string;
  spaceId: string | null;
}

export interface RecallMemoryInput {
  doc: MemoryDoc;
  asker: MemoryAsker;
  query?: string;
  budgetChars: number;
  limit?: number;
}

export interface RecallMemoryFromDocsInput {
  docs: readonly MemoryDoc[];
  asker: MemoryAsker;
  query?: string;
  budgetChars: number;
  limit?: number;
}

export interface MemoryRecall {
  facts: MemoryFact[];
  text: string;
  usedChars: number;
  truncated: boolean;
}

function cleanFactLine(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, MEMORY_FACT_MAX_LENGTH);
}

/**
 * Read one fact per line. Bullet markers are optional, plain lines are accepted, and blank
 * lines are skipped. Each fact is single-line and bounded to the contract length.
 */
export function parseMemoryMarkdown(markdown: string): string[] {
  const facts: string[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    if (facts.length >= MEMORY_MAX_ACTIVE_FACTS) break;
    const line = rawLine.trim().replace(/^[-*+]\s+/, "");
    const cleaned = cleanFactLine(line);
    if (!cleaned) continue;
    facts.push(cleaned);
  }
  return facts;
}

/** Render facts as a Markdown bullet list with one fact per line. */
export function renderMemoryMarkdown(facts: readonly string[]): string {
  const lines: string[] = [];
  for (const fact of facts) {
    if (lines.length >= MEMORY_MAX_ACTIVE_FACTS) break;
    const cleaned = cleanFactLine(fact);
    if (!cleaned) continue;
    lines.push(`- ${cleaned}`);
  }
  return lines.join("\n");
}

function isDocVisibleTo(doc: MemoryDoc, asker: MemoryAsker): boolean {
  if (doc.scope === "isolated") return doc.botId === asker.botId;
  if (doc.scope === "shared") {
    return doc.spaceId !== null && asker.spaceId !== null && doc.spaceId === asker.spaceId;
  }
  return false;
}

function queryTokens(query: string | undefined): string[] {
  if (!query) return [];
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function matchesQuery(text: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const lowered = text.toLocaleLowerCase();
  return tokens.every((token) => lowered.includes(token));
}

function newestFirst(a: MemoryFact, b: MemoryFact): number {
  if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
  if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
  return 0;
}

function visibleActiveFacts(
  doc: MemoryDoc,
  asker: MemoryAsker,
  tokens: readonly string[],
): MemoryFact[] {
  if (!isDocVisibleTo(doc, asker)) return [];
  return doc.facts
    .filter((fact) => fact.archivedAt === undefined && matchesQuery(fact.text, tokens))
    .sort(newestFirst);
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return MEMORY_MAX_ACTIVE_FACTS;
  if (!Number.isFinite(limit)) return 0;
  return Math.max(0, Math.min(MEMORY_MAX_ACTIVE_FACTS, Math.floor(limit)));
}

function normalizeBudget(budgetChars: number): number {
  if (!Number.isFinite(budgetChars)) return 0;
  return Math.max(0, Math.floor(budgetChars));
}

function boundRecall(
  candidates: readonly MemoryFact[],
  budgetChars: number,
  limit: number | undefined,
): MemoryRecall {
  const maxFacts = normalizeLimit(limit);
  const budget = normalizeBudget(budgetChars);
  const facts: MemoryFact[] = [];
  let text = "";
  for (const fact of candidates) {
    if (facts.length >= maxFacts) break;
    const line = `- ${fact.text}`;
    const nextText = facts.length === 0 ? line : `${text}\n${line}`;
    if (nextText.length > budget) break;
    facts.push(fact);
    text = nextText;
  }
  return {
    facts,
    text,
    usedChars: text.length,
    truncated: facts.length < candidates.length,
  };
}

/** Recall from one doc after visibility, archive exclusion, query filter and ranking. */
export function recallMemory(input: RecallMemoryInput): MemoryRecall {
  const tokens = queryTokens(input.query);
  const candidates = visibleActiveFacts(input.doc, input.asker, tokens);
  return boundRecall(candidates, input.budgetChars, input.limit);
}

/** Merge docs by visibility, dedupe by exact trimmed fact text, then rank and bound. */
export function recallMemoryFromDocs(input: RecallMemoryFromDocsInput): MemoryRecall {
  const tokens = queryTokens(input.query);
  const merged: MemoryFact[] = [];
  for (const doc of input.docs) merged.push(...visibleActiveFacts(doc, input.asker, tokens));
  merged.sort(newestFirst);
  const seen = new Set<string>();
  const candidates: MemoryFact[] = [];
  for (const fact of merged) {
    const key = fact.text.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push(fact);
  }
  return boundRecall(candidates, input.budgetChars, input.limit);
}
