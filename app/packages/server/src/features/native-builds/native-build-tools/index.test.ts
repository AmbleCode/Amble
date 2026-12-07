import { expect, test, vi } from "vitest";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { registerNativeBuildStatusTool, type NativeBuildStatusToolPort } from "./index.js";

function harness() {
  let allowed = true;
  const access: AgentWorkflowAccess = {
    agentId: "agent-a",
    workspaceId: "workspace-a",
    projectId: "project-a",
    cwd: "/project",
    scopeId: "scope-a",
    current: () => allowed,
    authorize: vi.fn(async () => allowed),
  };
  const state = {
    projectId: "project-a",
    workspaceId: "workspace-a",
    targetId: "ios-app",
    revision: 3,
    phase: "failed" as const,
    code: "NATIVE_IOS_BUILD_FAILED" as const,
    buildDiagnostics: {
      stage: "compiling" as const,
      completedUnits: 2,
      sequence: 4,
      truncated: false,
      issues: [
        {
          severity: "error" as const,
          message: "The compiler reported an error." as const,
          location: { path: "App.swift", line: 7 },
        },
      ],
    },
  };
  const port: NativeBuildStatusToolPort = {
    resolveAccess: vi.fn(async () => access),
    read: vi.fn(async () => [state]),
  };
  const tools = new Map<string, PaseoToolDefinition>();
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => {
    tools.set(name, { name, ...config, handler });
  };
  registerNativeBuildStatusTool({ callerAgentId: "agent-a", agentSchemas: true }, port, register);
  const tool = tools.get("read_native_build_status")!;
  return {
    port,
    tools,
    tool,
    state,
    access,
    register,
    revoke: () => {
      allowed = false;
    },
  };
}

test("agent build status is a read of its exact live workspace and retains an output fence", async () => {
  const h = harness();
  const guards: Array<() => void> = [];
  const result = await h.tool.handler(
    {},
    { retainOutputGuard: (_result, guard) => guards.push(guard) },
  );
  expect(result.structuredContent).toEqual({ workspaceId: "workspace-a", states: [h.state] });
  expect(h.port.read).toHaveBeenCalledWith(
    expect.objectContaining({ workspaceId: "workspace-a", projectId: "project-a" }),
  );
  expect(h.access.authorize).toHaveBeenCalledWith("native-preview");
  expect(guards).toHaveLength(1);
  h.revoke();
  expect(() => guards[0]!()).toThrow("NATIVE_TARGET_DENIED");
});

test("build status does not admit top-level, voice or unavailable runtime callers", async () => {
  const h = harness();
  h.tools.clear();
  registerNativeBuildStatusTool({ agentSchemas: false }, h.port, h.register);
  registerNativeBuildStatusTool(
    { callerAgentId: "agent-a", agentSchemas: true, voiceOnly: true },
    h.port,
    h.register,
  );
  registerNativeBuildStatusTool(
    { callerAgentId: "agent-a", agentSchemas: true },
    undefined,
    h.register,
  );
  expect(h.tools.size).toBe(0);
  registerNativeBuildStatusTool({ agentSchemas: true }, h.port, h.register);
  const result = await h.tools.get("read_native_build_status")!.handler({}, {});
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { code: "NATIVE_TARGET_DENIED" },
  });
  expect(h.port.read).not.toHaveBeenCalled();
});

test("revoked or rebound access cannot deliver a late build snapshot", async () => {
  const h = harness();
  vi.mocked(h.port.read).mockImplementation(async () => {
    h.revoke();
    return [h.state];
  });
  const result = await h.tool.handler({}, {});
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { code: "NATIVE_TARGET_DENIED" },
  });
  expect(JSON.stringify(result)).not.toContain("App.swift");
});

test("an unrelated workspace snapshot and unsafe output never become an agent response", async () => {
  const h = harness();
  vi.mocked(h.port.read).mockResolvedValue([{ ...h.state, workspaceId: "workspace-b" }]);
  expect(await h.tool.handler({}, {})).toMatchObject({
    isError: true,
    structuredContent: { code: "NATIVE_TARGET_DENIED" },
  });
  vi.mocked(h.port.read).mockRejectedValue(new Error("private compiler source and credentials"));
  const result = await h.tool.handler({}, {});
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { code: "NATIVE_PREVIEW_UNAVAILABLE" },
  });
  expect(JSON.stringify(result)).not.toContain("private compiler");
});

test("optional observation requests preserve the legacy read and reject invalid input before access", async () => {
  const h = harness();
  for (const input of [
    { includeRuntimeConsole: "true" },
    { includeBuildTimeline: 1 },
    { workspaceId: "workspace-b", includeRuntimeConsole: true },
  ]) {
    expect(await h.tool.handler(input, {})).toMatchObject({ isError: true });
  }
  expect(h.port.resolveAccess).not.toHaveBeenCalled();
  expect(h.port.read).not.toHaveBeenCalled();
  const result = await h.tool.handler(
    { includeRuntimeConsole: true, includeBuildTimeline: true },
    {},
  );
  expect(result.structuredContent).toEqual({ workspaceId: "workspace-a", states: [h.state] });
  expect(h.port.read).toHaveBeenCalledTimes(1);
});

test("console and timeline require independent agent opt-ins and retain only canonical safe records", async () => {
  const h = harness();
  const runtimeConsole = {
    sequence: 2,
    state: "streaming" as const,
    truncated: false,
    suppressedCount: 0,
    records: [
      {
        sequence: 1,
        observedAt: 10,
        source: "flutter" as const,
        level: "error" as const,
        code: "APP_TYPE_ERROR" as const,
        occurrences: 1,
        location: { path: "lib/main.dart", line: 8 },
      },
    ],
  };
  const buildTimeline = {
    sequence: 1,
    truncated: false,
    current: {
      id: "launch-3",
      targetId: "ios-app",
      revision: 3,
      startedAt: 1,
      finishedAt: 3,
      outcome: "failed" as const,
      steps: [
        {
          sequence: 1,
          step: "build" as const,
          status: "failed" as const,
          observedAt: 3,
          startedAt: 1,
          finishedAt: 3,
          durationMs: 2,
        },
      ],
    },
  };
  vi.mocked(h.port.read).mockResolvedValue([{ ...h.state, runtimeConsole, buildTimeline }]);
  expect((await h.tool.handler({}, {})).structuredContent).toEqual({
    workspaceId: "workspace-a",
    states: [h.state],
  });
  expect((await h.tool.handler({ includeRuntimeConsole: true }, {})).structuredContent).toEqual({
    workspaceId: "workspace-a",
    states: [{ ...h.state, runtimeConsole }],
  });
  expect((await h.tool.handler({ includeBuildTimeline: true }, {})).structuredContent).toEqual({
    workspaceId: "workspace-a",
    states: [{ ...h.state, buildTimeline }],
  });
  vi.mocked(h.port.read).mockResolvedValue([
    {
      ...h.state,
      runtimeConsole: {
        ...runtimeConsole,
        records: [{ ...runtimeConsole.records[0], message: "private raw application text" }],
      },
    },
  ]);
  const rejected = await h.tool.handler({ includeRuntimeConsole: true }, {});
  expect(rejected.isError).toBe(true);
  expect(JSON.stringify(rejected)).not.toContain("private raw");
});
