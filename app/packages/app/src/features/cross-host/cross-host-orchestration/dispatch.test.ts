import { describe, expect, it, vi } from "vitest";
import {
  buildCrossHostDispatchRequests,
  MAX_CROSS_HOST_WORKERS,
  frameDelegationPrompt,
  runCrossHostDispatch,
  type CrossHostDelegationContext,
  type CrossHostDispatchClient,
  type CrossHostWorkspaceRef,
} from "./dispatch";
import type { CrossHostDeviceContext } from "./plan";

const mainContext: CrossHostDeviceContext = {
  serverId: "mac-1",
  displayName: "Mac",
  platform: "macos",
  project: "amble",
  workspace: "main",
  branch: "main",
};
const windowsContext: CrossHostDeviceContext = {
  serverId: "windows-1",
  displayName: "Windows",
  platform: "windows",
  project: "amble",
  workspace: "main",
  branch: "main",
};

const macWorkspace: CrossHostWorkspaceRef = { id: "ws-mac", cwd: "/Users/me/repo" };
const windowsWorkspace: CrossHostWorkspaceRef = { id: "ws-win", cwd: "C:\\repo" };

describe("buildCrossHostDispatchRequests", () => {
  it("caps a multi-device run before creating more workers", () => {
    const ids = Array.from({ length: 5 }, (_, index) => `host-${index}`);
    const models = [0, 1, 2, 3].map((index) => ({ provider: "codex", model: `model-${index}` }));
    const plan = buildCrossHostDispatchRequests({
      assignments: ids.map((serverId) => ({ serverId, prompt: "review" })),
      targets: ids.map((serverId) => ({ serverId, models })),
      connectedServerIds: new Set(ids),
      workspaceByServer: new Map(
        ids.map((serverId) => [serverId, { id: `ws-${serverId}`, cwd: "/repo" }]),
      ),
    });
    expect(plan.requests).toHaveLength(MAX_CROSS_HOST_WORKERS);
    expect(plan.problems.filter((problem) => problem.kind === "worker-limit")).toEqual([
      { kind: "worker-limit", serverId: "host-4" },
    ]);
  });
  it("creates one bounded request for each selected model on a device", () => {
    const plan = buildCrossHostDispatchRequests({
      assignments: [{ serverId: "mac-1", prompt: "review" }],
      targets: [
        {
          serverId: "mac-1",
          models: [
            { provider: "claude", model: "opus" },
            { provider: "codex", model: "gpt-5" },
          ],
        },
      ],
      connectedServerIds: new Set(["mac-1"]),
      workspaceByServer: new Map([["mac-1", macWorkspace]]),
    });
    expect(plan.requests.map(({ slot, provider, model }) => ({ slot, provider, model }))).toEqual([
      { slot: 0, provider: "claude", model: "opus" },
      { slot: 1, provider: "codex", model: "gpt-5" },
    ]);
  });
  it("binds each assignment to a provider, model, and workspace", () => {
    const plan = buildCrossHostDispatchRequests({
      assignments: [
        { serverId: "mac-1", prompt: "build on mac" },
        { serverId: "windows-1", prompt: "build on windows" },
      ],
      targets: [
        { serverId: "mac-1", models: [{ provider: "claude", model: "opus" }] },
        { serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] },
      ],
      connectedServerIds: new Set(["mac-1", "windows-1"]),
      workspaceByServer: new Map<string, CrossHostWorkspaceRef | undefined>([
        ["mac-1", macWorkspace],
        ["windows-1", windowsWorkspace],
      ]),
    });

    expect(plan.requests).toEqual([
      {
        serverId: "mac-1",
        slot: 0,
        provider: "claude",
        model: "opus",
        prompt: "build on mac",
        cwd: "/Users/me/repo",
        workspaceId: "ws-mac",
      },
      {
        serverId: "windows-1",
        slot: 0,
        provider: "codex",
        model: "gpt-5",
        prompt: "build on windows",
        cwd: "C:\\repo",
        workspaceId: "ws-win",
      },
    ]);
    expect(plan.problems).toEqual([]);
  });

  it("reports missing models and workspaces instead of dispatching them", () => {
    const plan = buildCrossHostDispatchRequests({
      assignments: [
        { serverId: "mac-1", prompt: "build" },
        { serverId: "windows-1", prompt: "build" },
        { serverId: "offline-1", prompt: "build" },
      ],
      targets: [
        { serverId: "mac-1", models: [] },
        { serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] },
        { serverId: "offline-1", models: [{ provider: "codex", model: "gpt-5" }] },
      ],
      connectedServerIds: new Set(["mac-1", "windows-1"]),
      workspaceByServer: new Map<string, CrossHostWorkspaceRef | undefined>([
        ["windows-1", undefined],
      ]),
    });

    expect(plan.requests).toEqual([]);
    expect(plan.problems).toEqual([
      { kind: "host-disconnected", serverId: "offline-1" },
      { kind: "missing-model", serverId: "mac-1" },
      { kind: "missing-workspace", serverId: "windows-1" },
    ]);
  });

  it("frames each worker prompt with its device and main context", () => {
    const contextByServer = new Map<string, CrossHostDelegationContext>([
      ["windows-1", { main: mainContext, device: windowsContext }],
    ]);
    const plan = buildCrossHostDispatchRequests({
      assignments: [{ serverId: "windows-1", prompt: "build the installer" }],
      targets: [{ serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] }],
      connectedServerIds: new Set(["windows-1"]),
      workspaceByServer: new Map<string, CrossHostWorkspaceRef | undefined>([
        ["windows-1", windowsWorkspace],
      ]),
      contextByServer,
    });

    expect(plan.requests[0]?.prompt).toBe(
      frameDelegationPrompt("build the installer", { main: mainContext, device: windowsContext }),
    );
    expect(plan.requests[0]?.prompt).toContain(
      'You are the windows computer "Windows" in project amble, workspace main@main.',
    );
    expect(plan.requests[0]?.prompt).toContain(
      'Main computer "Mac" is coordinating in project amble, workspace main@main.',
    );
    expect(plan.requests[0]?.prompt).toContain("Do not delegate further.");
  });

  it("leaves the prompt untouched when no context is provided", () => {
    const plan = buildCrossHostDispatchRequests({
      assignments: [{ serverId: "windows-1", prompt: "build the installer" }],
      targets: [{ serverId: "windows-1", models: [{ provider: "codex", model: "gpt-5" }] }],
      connectedServerIds: new Set(["windows-1"]),
      workspaceByServer: new Map<string, CrossHostWorkspaceRef | undefined>([
        ["windows-1", windowsWorkspace],
      ]),
    });
    expect(plan.requests[0]?.prompt).toBe("build the installer");
  });
});

describe("runCrossHostDispatch", () => {
  it("keeps same-host worker identities distinct across a partial provider failure", async () => {
    const createAgent = vi.fn(
      async ({ model }: { model: string; clientMessageId: string; idempotencyKey: string }) => {
        if (model === "gpt-5") throw new Error("model unavailable");
        return { id: "agent-opus" };
      },
    );
    const requests = [
      {
        serverId: "mac-1",
        slot: 0,
        provider: "claude",
        model: "opus",
        prompt: "review",
        cwd: "/repo",
        workspaceId: "ws",
      },
      {
        serverId: "mac-1",
        slot: 1,
        provider: "codex",
        model: "gpt-5",
        prompt: "review",
        cwd: "/repo",
        workspaceId: "ws",
      },
    ];
    const results = await runCrossHostDispatch({
      requests,
      resolveClient: () => ({ createAgent }),
      clientMessageIdFor: (serverId, slot) => `task:${serverId}:${slot}`,
    });
    expect(results).toEqual([
      {
        status: "dispatched",
        serverId: "mac-1",
        slot: 0,
        provider: "claude",
        model: "opus",
        agentId: "agent-opus",
      },
      {
        status: "failed",
        serverId: "mac-1",
        slot: 1,
        provider: "codex",
        model: "gpt-5",
        message: "model unavailable",
      },
    ]);
    expect(createAgent.mock.calls.map(([options]) => options.clientMessageId)).toEqual([
      "task:mac-1:0",
      "task:mac-1:1",
    ]);
    expect(createAgent.mock.calls.map(([options]) => options.idempotencyKey)).toEqual([
      "task:mac-1:0",
      "task:mac-1:1",
    ]);
  });
  it("isolates a per-host creation failure and reports one result per request", async () => {
    const macClient: CrossHostDispatchClient = {
      createAgent: vi.fn(async () => ({ id: "agent-mac" })),
    };
    const windowsClient: CrossHostDispatchClient = {
      createAgent: vi.fn(async () => {
        throw new Error("provider sign-in required");
      }),
    };

    const resolveClient = (serverId: string): CrossHostDispatchClient | null => {
      if (serverId === "mac-1") return macClient;
      if (serverId === "windows-1") return windowsClient;
      return null;
    };

    const results = await runCrossHostDispatch({
      requests: [
        {
          serverId: "mac-1",
          slot: 0,
          provider: "claude",
          model: "opus",
          prompt: "build",
          cwd: "/Users/me/repo",
          workspaceId: "ws-mac",
        },
        {
          serverId: "windows-1",
          slot: 0,
          provider: "codex",
          model: "gpt-5",
          prompt: "build",
          cwd: "C:\\repo",
          workspaceId: "ws-win",
        },
      ],
      resolveClient,
      clientMessageIdFor: (serverId, slot) => `task-1:${serverId}:${slot}`,
    });

    expect(results).toEqual([
      {
        status: "dispatched",
        serverId: "mac-1",
        slot: 0,
        provider: "claude",
        model: "opus",
        agentId: "agent-mac",
      },
      {
        status: "failed",
        serverId: "windows-1",
        slot: 0,
        provider: "codex",
        model: "gpt-5",
        message: "provider sign-in required",
      },
    ]);
    expect(macClient.createAgent).toHaveBeenCalledWith({
      provider: "claude",
      cwd: "/Users/me/repo",
      model: "opus",
      workspaceId: "ws-mac",
      initialPrompt: "build",
      clientMessageId: "task-1:mac-1:0",
      idempotencyKey: "task-1:mac-1:0",
      confirmRemoteAgent: true,
    });
  });

  it("fails a request whose host has no live client", async () => {
    const results = await runCrossHostDispatch({
      requests: [
        {
          serverId: "mac-1",
          slot: 0,
          provider: "claude",
          model: "opus",
          prompt: "build",
          cwd: "/Users/me/repo",
          workspaceId: "ws-mac",
        },
      ],
      resolveClient: () => null,
      clientMessageIdFor: () => "task-1:mac-1",
    });

    expect(results).toEqual([
      {
        status: "failed",
        serverId: "mac-1",
        slot: 0,
        provider: "claude",
        model: "opus",
        message: "Host client unavailable",
      },
    ]);
  });

  it("marks orchestration only when the target advertises host policy support", async () => {
    const createAgent = vi.fn(async () => ({ id: "agent-new" }));
    await runCrossHostDispatch({
      requests: [
        {
          serverId: "new",
          slot: 0,
          provider: "claude",
          model: "opus",
          prompt: "build",
          cwd: "/repo",
          workspaceId: "ws",
        },
      ],
      resolveClient: () => ({ supportsHostRemoteAccessPolicy: true, createAgent }),
      clientMessageIdFor: () => "task:new",
    });
    expect(createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ crossHostOrchestration: true }),
    );
  });
});
