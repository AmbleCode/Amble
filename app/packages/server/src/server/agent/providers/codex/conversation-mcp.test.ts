import { expect, test } from "vitest";
import { mapCodexToolCallEnvelope, mapCodexToolCallFromThreadItem } from "./tool-call-mapper.js";
test("only native MCP thread items carry separate server/tool/call identity", () => {
  const result = {
    content: [{ type: "text", text: "Alpha: 1; Beta: 2" }],
    structuredContent: { Alpha: 1, Beta: 2 },
    _meta: { ui: { resourceUri: "ui://validation/totals" } },
  };
  const mapped = mapCodexToolCallFromThreadItem({
    type: "mcpToolCall",
    id: "actual-call",
    server: "research-validation",
    tool: "validation_totals",
    status: "completed",
    result,
  });
  expect(mapped?.metadata).toEqual({
    nativeMcp: {
      origin: "codex-mcpToolCall",
      server: "research-validation",
      tool: "validation_totals",
      callId: "actual-call",
    },
  });
  expect(mapped?.detail).toEqual({ type: "unknown", input: null, output: result });
  expect(
    mapCodexToolCallEnvelope({
      callId: "generic",
      name: "mcp__research-validation__validation_totals",
      output: result,
    })?.metadata,
  ).toBeUndefined();
});
