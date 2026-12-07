import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { EngineeringWorkbench } from "../../../server/session/engineering-workbench.js";

// Tool diagnostics are composed in `EngineeringWorkbench` (the session has no
// per-feature final-delivery hook), so the egress boundary is exercised on the real workbench.
const config = { type: "http" as const, url: "https://example.test/mcp" };
const request = {
  type: "tool.diagnostics.native.request" as const,
  requestId: "request",
  operationId: "operation",
  serverName: "tools",
  agentId: "agent",
  action: "status" as const,
};

function workbench(owner: () => boolean, emit: (message: SessionOutboundMessage) => void) {
  const launch = vi.fn(() => ({
    agentId: "agent",
    provider: "claude",
    active: true,
    known: true,
    config,
  }));
  const native = vi.fn(() => ({
    provider: "claude",
    current: owner,
    read: async () => ({ status: "connected", authentication: "unknown", reconnect: false }),
  }));
  const saved = vi.fn(() => ({ mcp: { servers: { tools: config } } }));
  const ctx = {
    agentManager: {
      getAgent: () => undefined,
      getToolConnectionLaunch: launch,
      getNativeMcpConnection: native,
    },
    daemonConfigStore: { get: saved },
    requestSignal: () => undefined,
    currentSource: () => undefined,
    isCleanedUp: () => false,
    allowsOwner: owner,
    emit,
  };
  return {
    bench: new EngineeringWorkbench(ctx as never),
    launch,
    native,
    saved,
  };
}

test("an Owner native MCP report is delivered once and only while authority holds", async () => {
  let current = true;
  const sent: SessionOutboundMessage[] = [];
  const { bench } = workbench(
    () => current,
    (message) => sent.push(message),
  );
  await bench.dispatch(request);
  expect(sent.map((message) => message.type)).toEqual(["tool.diagnostics.native.response"]);
  // Replies are one-shot: a replayed or cloned copy never reaches the client again.
  expect(await bench.consumeReply(sent[0])).toBe(false);
  expect(await bench.consumeReply(structuredClone(sent[0]))).toBe(false);

  sent.length = 0;
  current = false;
  await bench.dispatch({ ...request, requestId: "request-2", operationId: "operation-2" });
  expect(sent.map((message) => message.type)).not.toContain("tool.diagnostics.native.response");
  bench.invalidate();
  await bench.dispose();
});

test("a non-Owner session is denied native MCP before saved or native lookup", async () => {
  const sent: SessionOutboundMessage[] = [];
  const { bench, launch, native, saved } = workbench(
    () => false,
    (message) => sent.push(message),
  );
  await bench.dispatch(request);
  expect(saved).not.toHaveBeenCalled();
  expect(native).not.toHaveBeenCalled();
  expect(launch).not.toHaveBeenCalled();
  expect(sent).toEqual([
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "TOOL_DIAGNOSTICS_DENIED" }),
    }),
  ]);
  await bench.dispose();
});
