import type { CodeIntelligenceAccess } from "../../agent-tools/code-intelligence/index.js";
import { SemanticSearchInputSchema } from "@getpaseo/protocol/semantic-search";
import type { SemanticSearchResult } from "@getpaseo/protocol/semantic-search";

export type SemanticSearchAccess = CodeIntelligenceAccess;
/** Session transport additionally retains a synchronous final-send authority fence. */
export interface SemanticSearchSessionAccess extends SemanticSearchAccess {
  current(): boolean;
}
export const SemanticSearchInput = SemanticSearchInputSchema;
export type SemanticSearchResponse = SemanticSearchResult;
export type SemanticPassage = NonNullable<SemanticSearchResult["results"]>[number];
export class SemanticSearchError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SemanticSearchError";
  }
}

/** No DNS aliases, credentials, redirects or arbitrary URL paths. */
export function localEmbeddingEndpoint(value: string): string {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !["/v1", "/v1/", "/v1/embeddings"].includes(url.pathname)
    )
      throw new Error();
    if (url.hostname === "localhost") url.hostname = "127.0.0.1";
    url.pathname = "/v1/embeddings";
    return url.toString();
  } catch {
    throw new SemanticSearchError("SEMANTIC_SEARCH_ENDPOINT_INVALID");
  }
}
