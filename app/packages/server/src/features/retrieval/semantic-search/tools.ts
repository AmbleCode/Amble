import { z } from "zod";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { SemanticSearchError, type SemanticSearchAccess } from "./contracts.js";
import type { SemanticSearchService } from "./service.js";

const ToolInput = z.strictObject({
  action: z.enum(["status", "search"]),
  query: z.string().trim().min(1).max(1000).optional(),
  limit: z.number().int().min(1).max(20).optional(),
  mode: z.enum(["hybrid", "semantic", "exact"]).optional(),
});

export interface SemanticSearchToolPort {
  service: SemanticSearchService;
  resolveAccess(callerAgentId: string | undefined): Promise<SemanticSearchAccess | null>;
}
export function registerSemanticSearchToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port: SemanticSearchToolPort | undefined,
  registerTool: (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => void,
) {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !port) return;
  registerTool(
    "semantic_project_search",
    {
      title: "Semantic project search",
      description:
        "Search an explicitly enabled local project index. Optional mode hybrid combines exact identifiers, paths/text and semantic vectors; exact makes no query embedding request; absent mode preserves semantic-only retrieval. Returns current authorized source with path, lines and revision. Disabled/setup/partial/provider failures are explicit; never configures or indexes. Setup and indexing need the user's explicit action; this app version shows no screen for them, so say so. Scores rank results, not confidence or proof of completeness.",
      inputSchema: ToolInput,
    },
    async (input, context) => {
      try {
        if (!scope.callerAgentId) throw new SemanticSearchError("SEMANTIC_SEARCH_DENIED");
        const parsed = ToolInput.safeParse(input);
        if (!parsed.success) throw new SemanticSearchError("SEMANTIC_SEARCH_INVALID");
        const structuredContent = await port.service.execute(
          await port.resolveAccess(scope.callerAgentId),
          parsed.data,
          context.signal,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent: { ...structuredContent },
          ...(structuredContent.code ? { isError: true } : {}),
        };
      } catch (error) {
        const code =
          error instanceof SemanticSearchError ? error.code : "SEMANTIC_SEARCH_UNAVAILABLE";
        return {
          content: [{ type: "text", text: code }],
          structuredContent: { code },
          isError: true,
        };
      }
    },
  );
}
