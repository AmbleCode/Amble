import { describe, expect, it } from "vitest";
import { SemanticSearchInputSchema, SemanticSearchRequestSchema } from "./semantic-search.js";
import { PromptRefinementInputSchema } from "./prompt-refinement.js";
describe("agent assistance wire bounds", () => {
  it("requires explicit scope and rejects caller-provided roots in semantic actions", () => {
    expect(
      SemanticSearchInputSchema.safeParse({
        action: "search",
        query: "revocation",
        root: "C:/foreign",
      }).success,
    ).toBe(false);
    expect(
      SemanticSearchRequestSchema.safeParse({
        type: "workspace.semantic_search.request",
        requestId: "request",
        input: { action: "index" },
      }).success,
    ).toBe(false);
  });
  it("bounds search and selected-source restoration", () => {
    expect(
      SemanticSearchInputSchema.safeParse({ action: "search", query: "x".repeat(2001) }).success,
    ).toBe(false);
    expect(SemanticSearchInputSchema.safeParse({ action: "resolve", results: [] }).success).toBe(
      false,
    );
  });
  it("refinement accepts only bounded draft text and scope", () => {
    const input = {
      workspaceId: "workspace",
      cwd: "C:/approved",
      selection: { provider: "codex", model: "gpt-6.1-sol" },
      text: "Improve search",
    };
    expect(PromptRefinementInputSchema.safeParse(input).success).toBe(true);
    expect(
      PromptRefinementInputSchema.safeParse({ ...input, text: "x".repeat(16001) }).success,
    ).toBe(false);
    expect(PromptRefinementInputSchema.safeParse({ ...input, command: "execute" }).success).toBe(
      false,
    );
    expect(PromptRefinementInputSchema.safeParse({ ...input, selection: undefined }).success).toBe(
      false,
    );
  });
});
