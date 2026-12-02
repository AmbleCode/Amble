import { describe, expect, it, vi } from "vitest";
import type {
  AgentEngineeringRuntimeResult,
  RunEvidenceScope,
} from "@getpaseo/protocol/agent-engineering-runtime";
import {
  openAgentEngineeringRuntimeModel,
  type EngineeringRuntimeClient,
  type RuntimeViewContext,
} from "./model";

const scope: RunEvidenceScope = {
  computerId: "actual-computer",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  runId: "request1",
};
const source = { revision: "source", policyRevision: "policy" },
  at = "2026-10-24T12:00:00Z";
export function runtimeReply(action: string, target = scope): AgentEngineeringRuntimeResult {
  if (action === "run.inspect")
    return {
      action,
      record: {
        version: 1,
        scope: target,
        currentSource: source,
        observedAt: at,
        run: null,
        checks: [],
        reviews: [],
        usage: null,
        coverage: { run: "missing", checks: "missing", review: "missing", usage: "missing" },
        blockers: [],
      },
    };
  if (action === "progress.inspect")
    return {
      action,
      snapshot: {
        scope: target,
        source,
        historySize: 0,
        historyLimit: 64,
        coverage: "unknown",
        waiting: "permission",
        ended: false,
        advisories: [],
      },
    };
  if (action === "provider.inspect" || action === "provider.diagnose")
    return {
      action,
      report: {
        version: 1,
        scope: target,
        source,
        runtime: {
          provider: "codex",
          runtimeId: "codex",
          version: "0.159.2",
          sessionId: "native-session",
          configurationRevision: "config",
        },
        observedAt: at,
        diagnostic: null,
        capabilities: (
          [
            "instructions",
            "instruction-consumption",
            "tools",
            "permissions",
            "review",
            "goals",
            "context-usage",
            "compaction",
          ] as const
        ).map((capability) => ({
          capability,
          configured: "unknown",
          delivered: "unknown",
          observed: "unknown",
          freshness: "missing",
          evidence: [],
          diagnosticAvailable: capability === "tools",
          blocker: null,
        })),
      },
    };
  throw new Error("unexpected test action");
}
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
function fixture() {
  let current = true;
  const request = vi.fn<EngineeringRuntimeClient["agentEngineering"]>(async ({ input }) =>
    runtimeReply(input.action),
  );
  const client = { agentEngineering: request };
  const context: RuntimeViewContext = {
    scope: { ...scope, cwd: "/project" },
    client,
    active: true,
    connected: true,
    supported: true,
    canRead: true,
    current: () => current,
  };
  const model = openAgentEngineeringRuntimeModel();
  return {
    model,
    context,
    request,
    retire: () => {
      current = false;
    },
  };
}
describe("connected runtime read model", () => {
  it("uses three current typed reads once and explicit refreshes without hidden diagnosis", async () => {
    const f = fixture();
    f.model.setContext(f.context);
    await settle();
    f.model.setContext({ ...f.context });
    expect(f.request.mock.calls.map(([request]) => request.input.action)).toEqual([
      "run.inspect",
      "provider.inspect",
      "progress.inspect",
    ]);
    expect(f.model.getState()).toMatchObject({
      status: "ready",
      busy: false,
      record: { scope },
      snapshot: { waiting: "permission" },
    });
    await f.model.refreshRun();
    expect(f.request).toHaveBeenCalledTimes(4);
    f.model.close();
  });
  it("diagnoses only an explicitly advertised capability with the displayed runtime identity", async () => {
    const f = fixture();
    f.model.setContext(f.context);
    await settle();
    const expected = f.model.getState().report!.runtime!;
    await f.model.diagnose("instructions", expected);
    expect(f.request).toHaveBeenCalledTimes(3);
    await f.model.diagnose("tools", { ...expected, version: "old" });
    expect(f.request).toHaveBeenCalledTimes(3);
    await f.model.diagnose("tools", expected);
    expect(f.request.mock.calls[3]?.[0].input).toEqual({
      action: "provider.diagnose",
      capability: "tools",
      expected,
    });
    f.model.close();
  });
  it.each(["active", "connected", "supported", "canRead"] as const)(
    "clears evidence and avoids requests when %s is false",
    async (field) => {
      const f = fixture();
      f.model.setContext({ ...f.context, [field]: false });
      await settle();
      expect(f.request).not.toHaveBeenCalled();
      expect(f.model.getState().record).toBeNull();
      f.model.close();
    },
  );
  it("rejects a late response after selection or live permission/client retirement", async () => {
    const f = fixture();
    let release!: (value: AgentEngineeringRuntimeResult) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          release = done;
        }),
    );
    f.model.setContext(f.context);
    await settle();
    f.retire();
    release(runtimeReply("run.inspect"));
    await settle();
    expect(f.model.getState()).toMatchObject({
      status: "unavailable",
      busy: false,
      record: null,
      report: null,
      snapshot: null,
    });
    f.model.close();
  });
  it("does not attach wrong-computer or mixed-run replies to the selected task", async () => {
    const f = fixture();
    f.request.mockImplementation(async ({ input }) =>
      runtimeReply(input.action, { ...scope, computerId: "wrong-computer" }),
    );
    f.model.setContext(f.context);
    await settle();
    expect(f.model.getState().status).toBe("failed");
    expect(f.model.getState().record).toBeNull();
    f.model.close();
    const mixed = fixture();
    mixed.request.mockImplementation(async ({ input }) =>
      runtimeReply(input.action, {
        ...scope,
        runId: input.action === "provider.inspect" ? "other-run" : scope.runId,
      }),
    );
    mixed.model.setContext(mixed.context);
    await settle();
    expect(mixed.model.getState().errors.run).toContain("task changed");
    expect(mixed.model.getState().snapshot).toBeNull();
    mixed.model.close();
  });
  it("retires prior run sections when an explicit read observes new intent", async () => {
    const f = fixture();
    f.model.setContext(f.context);
    await settle();
    f.request.mockImplementation(async ({ input }) =>
      runtimeReply(input.action, { ...scope, runId: "new-run" }),
    );
    await f.model.refreshRun();
    expect(f.model.getState().record?.scope.runId).toBe("new-run");
    expect(f.model.getState().report).toBeNull();
    expect(f.model.getState().snapshot).toBeNull();
    f.model.close();
  });
  it("rejects malformed replies and raw service errors, and coalesces double refreshes", async () => {
    const f = fixture();
    f.request.mockRejectedValue(new Error("private source and credentials"));
    f.model.setContext(f.context);
    void f.model.refresh();
    expect(f.request).toHaveBeenCalledTimes(3);
    await settle();
    expect(JSON.stringify(f.model.getState())).not.toContain("private source");
    f.model.close();
  });
});
