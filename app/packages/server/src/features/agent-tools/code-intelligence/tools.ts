import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import {
  CodeIntelligenceError,
  CodeIntelligenceInput,
  type CodeIntelligenceAccess,
} from "./contracts.js";
import type { CodeIntelligenceService } from "./service.js";

export interface CodeIntelligenceToolDependencies {
  service: CodeIntelligenceService;
  resolveAccess(): Promise<CodeIntelligenceAccess | null>;
  registerTool(
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ): void;
}

export function registerCodeIntelligenceToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port:
    | {
        service: CodeIntelligenceService;
        resolveAccess(callerAgentId: string | undefined): Promise<CodeIntelligenceAccess | null>;
      }
    | undefined,
  registerTool: CodeIntelligenceToolDependencies["registerTool"],
) {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !port) return;
  registerCodeIntelligenceTools({
    service: port.service,
    resolveAccess: () => {
      if (!scope.callerAgentId) throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
      return port.resolveAccess(scope.callerAgentId);
    },
    registerTool,
  });
}

export function registerCodeIntelligenceTools(deps: CodeIntelligenceToolDependencies) {
  deps.registerTool(
    "code_intelligence",
    {
      title: "Source symbols and syntax diagnostics",
      description:
        "Inspect up to eight explicit project-relative TypeScript/JavaScript source files (64 KiB each, 256 KiB total). symbols returns declaration locations with lexical scopes, optionally filtered by exact name; collisions remain separate candidates, not resolved reference definitions. diagnostics returns fresh syntax errors. Syntax-only partial coverage: no semantic typecheck, imported definitions, libraries, tsconfig or project plugin execution. Empty diagnostics never means typecheck passed. Existing provider/editor tools remain available.",
      inputSchema: CodeIntelligenceInput,
    },
    async (input, context) => {
      try {
        const structuredContent = await deps.service.inspect(
          await deps.resolveAccess(),
          input,
          context.signal,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent,
        };
      } catch (error) {
        const code =
          error instanceof CodeIntelligenceError ? error.code : "CODE_INTELLIGENCE_UNAVAILABLE";
        const structuredContent = { code };
        return { content: [{ type: "text", text: code }], structuredContent, isError: true };
      }
    },
  );
}
