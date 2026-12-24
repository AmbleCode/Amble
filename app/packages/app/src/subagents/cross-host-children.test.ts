import { describe, expect, it } from "vitest";
import type { StreamItem } from "@/types/stream";
import { createdCrossHostAgents } from "./cross-host-children";

const request = {
  operation: "create",
  serverId: "remote",
  projectId: "project",
  workspaceId: "workspace",
  requestId: "request",
};
const receipt = { ...request, status: "ok", agentId: "child" };
function call(
  input: unknown = request,
  output: unknown = receipt,
  overrides: Record<string, unknown> = {},
): StreamItem {
  return {
    kind: "tool_call",
    id: "call",
    timestamp: new Date(),
    payload: {
      source: "agent",
      data: {
        provider: "codex",
        callId: "call",
        name: "mcp__amble__cross_host_agent",
        status: "completed",
        error: null,
        detail: { type: "unknown", input, output },
        ...overrides,
      },
    },
  } as StreamItem;
}

describe("remote children created by the current conversation", () => {
  it("retains host-recorded creations without loading their old timeline pages", () => {
    expect([
      ...createdCrossHostAgents([], {
        "amble.cross-host.child.request": JSON.stringify({ serverId: "remote", agentId: "child" }),
        other: JSON.stringify({ serverId: "remote", agentId: "unrelated" }),
        "amble.cross-host.child.bad": "broken",
      }).get("remote")!,
    ]).toEqual(["child"]);
  });
  it("uses successful create receipts, supports MCP serialization and deduplicates history", () => {
    const calls = [
      call(),
      call(JSON.stringify(request), JSON.stringify(receipt)),
      call(request, { structuredContent: receipt }),
      call(request, { content: [{ type: "text", text: JSON.stringify(receipt) }] }),
    ];
    expect([...createdCrossHostAgents(calls).get("remote")!]).toEqual(["child"]);
  });
  it.each(["discover", "inspect", "send", "wait", "cancel", "create_workspace"])(
    "does not turn %s into a child relationship",
    (operation) => {
      expect(createdCrossHostAgents([call({ ...request, operation })]).size).toBe(0);
    },
  );
  it.each(["running", "failed", "canceled"])("ignores %s calls", (status) => {
    expect(createdCrossHostAgents([call(request, receipt, { status })]).size).toBe(0);
  });
  it.each(["denied", "unavailable", "unknown_outcome"])(
    "ignores %s creation outcomes",
    (status) => {
      expect(createdCrossHostAgents([call(request, { ...receipt, status })]).size).toBe(0);
    },
  );
  it.each(["serverId", "projectId", "workspaceId", "requestId"])(
    "rejects a mismatched %s",
    (field) => {
      expect(createdCrossHostAgents([call(request, { ...receipt, [field]: "other" })]).size).toBe(
        0,
      );
    },
  );
  it("rejects malformed and external tool output without guessing from prose", () => {
    for (const output of [
      null,
      "Agent child on remote",
      "{broken",
      { ...receipt, agentId: "" },
      { isError: true, structuredContent: receipt },
    ])
      expect(createdCrossHostAgents([call(request, output)]).size).toBe(0);
    expect(
      createdCrossHostAgents([call(request, receipt, { name: "mcp__other__cross_host_agent" })])
        .size,
    ).toBe(0);
    expect(createdCrossHostAgents([]).size).toBe(0);
  });
  it("keeps identical agent IDs on different computers separate", () => {
    const other = { ...request, serverId: "other" };
    const selected = createdCrossHostAgents([
      call(),
      call(other, { ...receipt, serverId: "other" }),
    ]);
    expect([...selected.keys()]).toEqual(["remote", "other"]);
  });
});
