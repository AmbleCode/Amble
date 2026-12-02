import { expect, test, vi } from "vitest";
import { registerSemanticSearchToolsInScope, type SemanticSearchToolPort } from "./tools.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";

const disabled = {
  status: "disabled" as const,
  enabled: false,
  indexedFiles: 0,
  chunks: 0,
  skipped: 0,
  limited: false,
};
test("catalog exposes only status/search to authorized retained callers, never configuration/indexing", async () => {
  let tool: PaseoToolDefinition | undefined;
  const execute = vi.fn(async () => disabled);
  const access = { root: "approved", projectId: "project", authorize: async () => true };
  const resolveAccess = vi.fn(async () => access);
  const port = { service: { execute }, resolveAccess } as unknown as SemanticSearchToolPort;
  registerSemanticSearchToolsInScope(
    { callerAgentId: "retained-agent" },
    port,
    (name, config, handler) => {
      tool = { name, ...config, handler };
    },
  );
  expect(tool!.name).toBe("semantic_project_search");
  const schema = tool!.inputSchema as { safeParse(input: unknown): { success: boolean } };
  for (const action of ["index", "configure", "disable", "cancel", "resolve"])
    expect(schema.safeParse({ action }).success).toBe(false);
  expect(schema.safeParse({ action: "search", query: "meaning" }).success).toBe(true);
  expect(schema.safeParse({ action: "search", query: "revokeAccess", mode: "exact" }).success).toBe(
    true,
  );
  expect(schema.safeParse({ action: "search", query: "meaning", mode: "fallback" }).success).toBe(
    false,
  );
  const signal = new AbortController().signal;
  await tool!.handler({ action: "status" }, { signal } as Parameters<
    PaseoToolDefinition["handler"]
  >[1]);
  expect(resolveAccess).toHaveBeenCalledWith("retained-agent");
  expect(execute).toHaveBeenCalledWith(access, { action: "status" }, signal);
  for (const input of [
    { action: "index" },
    { action: "configure", endpoint: "http://127.0.0.1:11434/v1/embeddings", model: "local-model" },
    { action: "disable" },
    { action: "cancel" },
    {
      action: "resolve",
      results: [{ path: "src/main.ts", revision: "revision", line: 1, endLine: 2 }],
    },
  ]) {
    expect(
      await tool!.handler(input, { signal } as Parameters<PaseoToolDefinition["handler"]>[1]),
    ).toMatchObject({ isError: true, structuredContent: { code: "SEMANTIC_SEARCH_INVALID" } });
  }
  expect(resolveAccess).toHaveBeenCalledTimes(1);
  expect(execute).toHaveBeenCalledTimes(1);
  await tool!.handler({ action: "search", query: "revokeAccess", mode: "hybrid" }, {
    signal,
  } as Parameters<PaseoToolDefinition["handler"]>[1]);
  expect(execute).toHaveBeenLastCalledWith(
    access,
    { action: "search", query: "revokeAccess", mode: "hybrid" },
    signal,
  );
});
test("missing port, voice scope and non-agent catalogs do not register; schema-only calls deny", async () => {
  const register = vi.fn();
  const port = {
    service: { execute: vi.fn() },
    resolveAccess: vi.fn(),
  } as unknown as SemanticSearchToolPort;
  registerSemanticSearchToolsInScope({}, port, register);
  registerSemanticSearchToolsInScope({ callerAgentId: "agent", voiceOnly: true }, port, register);
  registerSemanticSearchToolsInScope({ callerAgentId: "agent" }, undefined, register);
  expect(register).not.toHaveBeenCalled();
  let handler!: PaseoToolDefinition["handler"];
  registerSemanticSearchToolsInScope({ agentSchemas: true }, port, (_name, _config, fn) => {
    handler = fn;
  });
  expect(
    await handler({ action: "status" }, {} as Parameters<PaseoToolDefinition["handler"]>[1]),
  ).toMatchObject({ isError: true, structuredContent: { code: "SEMANTIC_SEARCH_DENIED" } });
  expect(port.resolveAccess).not.toHaveBeenCalled();
});
