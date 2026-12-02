import { cosine } from "./embeddings.js";
import type { SemanticPassage } from "./contracts.js";

export interface RankCandidate {
  path: string;
  revision: string;
  line: number;
  endLine: number;
  vector: number[];
  text: string;
}
interface LexicalEvidence {
  score: number;
  strong: boolean;
}
function terms(value: string) {
  return (
    value
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[a-z0-9_$]+/g) ?? []
  );
}
export function lexicalEvidence(path: string, text: string, query: string): LexicalEvidence {
  const needle = query.trim().replace(/^["'`]|["'`]$/g, "");
  const normalizedPath = path.toLowerCase();
  const pathNeedle = needle.replaceAll("\\", "/").toLowerCase();
  if (pathNeedle && (normalizedPath === pathNeedle || normalizedPath.endsWith(`/${pathNeedle}`)))
    return { score: 160, strong: true };
  const names = [
    ...text.matchAll(
      /\b(?:function|class|interface|enum|func|fun|const|let|var)\s+([A-Za-z_$][\w$]*)/g,
    ),
  ].map((match) => match[1]!);
  if (names.includes(needle)) return { score: 140, strong: true };
  if (names.some((name) => name.toLowerCase() === needle.toLowerCase()))
    return { score: 120, strong: true };
  const identifiers = new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? []);
  if (identifiers.has(needle)) return { score: 100, strong: true };
  const queryTerms = [...new Set(terms(needle))].slice(0, 24);
  const pathTerms = new Set(terms(path)),
    textTerms = new Set(terms(text));
  const score = queryTerms.reduce(
    (sum, term) => sum + (pathTerms.has(term) ? 12 : 0) + (textTerms.has(term) ? 3 : 0),
    0,
  );
  return { score, strong: false };
}
function sourceOrder(first: RankCandidate, second: RankCandidate) {
  if (first.path !== second.path) return first.path < second.path ? -1 : 1;
  return first.line - second.line || first.endLine - second.endLine;
}
function matchKind(evidence: LexicalEvidence): NonNullable<SemanticPassage["match"]> {
  if (evidence.strong) return "exact";
  if (evidence.score > 0) return "hybrid";
  return "semantic";
}
function matchesEveryTerm(candidate: RankCandidate, query: string) {
  const available = new Set([...terms(candidate.path), ...terms(candidate.text)]);
  return [...new Set(terms(query))].every((term) => available.has(term));
}
function rankedCandidate(
  candidate: RankCandidate,
  score: number,
  match: NonNullable<SemanticPassage["match"]>,
) {
  return { ...candidate, score, match };
}
/** Rank fusion uses positions, never adds incomparable lexical and cosine scores. */
export function rankCandidates(
  candidates: RankCandidate[],
  query: string,
  mode: "hybrid" | "exact",
  vector?: number[],
) {
  const evidence = new Map(
    candidates.map((candidate) => [
      candidate,
      lexicalEvidence(candidate.path, candidate.text, query),
    ]),
  );
  const lexical = candidates
    .filter((candidate) => evidence.get(candidate)!.score > 0)
    .sort(
      (first, second) =>
        evidence.get(second)!.score - evidence.get(first)!.score || sourceOrder(first, second),
    );
  const lexicalRanks = new Map(lexical.map((candidate, index) => [candidate, index + 1]));
  if (mode === "exact")
    return lexical
      .filter((candidate) => evidence.get(candidate)!.strong || matchesEveryTerm(candidate, query))
      .map((candidate) => {
        const match = evidence.get(candidate)!;
        return rankedCandidate(
          candidate,
          Number(match.strong) + match.score / (1 + match.score),
          "exact",
        );
      });
  const semantic = [...candidates].sort(
    (first, second) =>
      cosine(vector!, second.vector) - cosine(vector!, first.vector) || sourceOrder(first, second),
  );
  const semanticRanks = new Map(semantic.map((candidate, index) => [candidate, index + 1]));
  return candidates
    .map((candidate) => {
      const exact = evidence.get(candidate)!;
      const lexicalRank = lexicalRanks.get(candidate);
      const fusion =
        (61 *
          (1 / (60 + semanticRanks.get(candidate)!) + (lexicalRank ? 1 / (60 + lexicalRank) : 0))) /
        2;
      const match = matchKind(exact);
      return rankedCandidate(candidate, Number(exact.strong) + fusion, match);
    })
    .sort((first, second) => second.score - first.score || sourceOrder(first, second));
}
