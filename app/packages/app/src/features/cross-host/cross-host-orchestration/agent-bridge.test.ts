import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { CrossHostAgentResultSchema } from "@getpaseo/protocol/cross-host-agent-bridge";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { getDesktopHost } from "@/desktop/host";
vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: vi.fn() }));
vi.mock("../../diagnostics/error-history", () => ({
  stripSecretsFromText: (text: string) => text.replace(/token=[^\s]+/g, "token=[redacted]"),
}));
import { executeCrossHostAgentRequest, startDesktopCrossHostAgentBridge } from "./agent-bridge";

const input = (workspaceId = "mac-project") => ({
  requestId: randomUUID(),
  operation: "inspect",
  serverId: "mac",
  projectId: "project",
  workspaceId,
  agentId: "agent-1",
});

describe("desktop cross-host responder lifecycle", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(getDesktopHost).mockReset();
  });

  it("registers after daemon readiness and re-registers after Main loses its responder", async () => {
    vi.useFakeTimers();
    let ready = false;
    let registered = false;
    const invoke = vi.fn(async (command: string) => {
      if (command === "cross_host_agent_bridge_start") {
        if (!ready) throw new Error("PREVIEW_LOCAL_OWNER_REQUIRED");
        registered = true;
      }
    });
    const unsubscribe = vi.fn();
    vi.mocked(getDesktopHost).mockReturnValue({
      invoke,
      events: { on: async () => unsubscribe },
    } as never);
    const stop = await startDesktopCrossHostAgentBridge();
    await vi.advanceTimersByTimeAsync(0);
    expect(invoke).toHaveBeenCalledWith("cross_host_agent_bridge_start");
    expect(registered).toBe(false);
    ready = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(registered).toBe(true);
    registered = false; // Main lost registration when the daemon restarted.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(registered).toBe(true);
    expect(
      invoke.mock.calls.filter(([command]) => command === "cross_host_agent_bridge_start"),
    ).toHaveLength(3);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(
      invoke.mock.calls.filter(([command]) => command === "cross_host_agent_bridge_start"),
    ).toHaveLength(3);
  });

  it("stops a late registration when its renderer is disposed", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const deferred = new Promise<void>((resolve) => {
      release = resolve;
    });
    const invoke = vi.fn((command: string) =>
      command === "cross_host_agent_bridge_start" ? deferred : Promise.resolve(),
    );
    vi.mocked(getDesktopHost).mockReturnValue({
      invoke,
      events: { on: async () => vi.fn() },
    } as never);
    const stop = await startDesktopCrossHostAgentBridge();
    stop();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(
      invoke.mock.calls.filter(([command]) => command === "cross_host_agent_bridge_stop"),
    ).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(
      invoke.mock.calls.filter(([command]) => command === "cross_host_agent_bridge_start"),
    ).toHaveLength(1);
  });
});

function client(workspaceId = "mac-project") {
  return {
    getConnectionState: vi.fn(() => ({ status: "connected" })),
    getLastServerInfoMessage: vi.fn(() => ({ serverId: "mac" })),
    fetchAgent: vi.fn(async () => ({ agent: { id: "agent-1", workspaceId, status: "idle" } })),
    fetchWorkspaces: vi.fn(
      async (): Promise<{
        entries: Array<{
          id: string;
          projectId: string;
          workspaceDirectory?: string;
          projectRootPath?: string;
          workspaceKind?: string;
        }>;
        pageInfo: { hasMore: boolean; nextCursor: string | null };
      }> => ({
        entries: [
          { id: "mac-project", projectId: "project", workspaceDirectory: "/Users/me/repo" },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    ),
    fetchAgentTimeline: vi.fn(async () => ({
      entries: [
        { item: { type: "assistant_message", text: "Inventory ready. token=private-value" } },
      ],
    })),
    sendAgentMessage: vi.fn(),
    createAgent: vi.fn(createAgentFromRequiredConfig),
    waitForFinish: vi.fn(),
    cancelAgent: vi.fn(),
    respondToPermissionAndWait: vi.fn(
      async (agentId: string, requestId: string, response: unknown) => ({
        agentId,
        requestId,
        resolution: response,
      }),
    ),
  };
}

/**
 * Bounded stub, not a real client. It copies the required-field precondition
 * that `DaemonClient.createAgent` applies in `resolveAgentConfig`
 * (packages/client/src/daemon-client.ts) so a create that omits a required field
 * fails here rather than passing through a mock that ignores required config.
 * The accompanying payload assertion is what proves the bridge sends the field;
 * this stub does not exercise the real client.
 */
function createAgentFromRequiredConfig(options: {
  provider?: string;
  cwd?: string;
  workspaceId?: string;
}) {
  if (!options.provider || !options.cwd) {
    throw new Error("createAgent requires provider and cwd");
  }
  return Promise.resolve({
    id: "created-agent",
    workspaceId: options.workspaceId,
    status: "running",
  });
}

const stableIdentity = () => ({ clientGeneration: 1, activeConnectionId: "connection-1" });
function execute(
  request: unknown,
  getClient: (serverId: string) => DaemonClient | null,
  guards: {
    getIdentity: typeof stableIdentity;
    authorizeWrite(requestId: string): Promise<boolean>;
    authorizeRequest?(requestId: string): Promise<"owner" | "developer" | "granted" | null>;
  } = {
    getIdentity: stableIdentity,
    authorizeWrite: async () => true,
  },
) {
  return executeCrossHostAgentRequest(request, getClient, guards);
}

describe("cross-host exact pending request responses", () => {
  const pending: AgentPermissionRequest = {
    id: "permission-async",
    provider: "codex",
    kind: "question",
    name: "request_user_input_async",
    input: { questions: [{ header: "Question 1", question: "Continue?", options: [] }] },
  };
  const response = {
    behavior: "allow",
    updatedInput: { answers: { "Question 1": "Continue" } },
  } as const;
  const request = () => ({
    ...input(),
    operation: "respond",
    permissionRequestId: pending.id,
    response,
  });
  function respondingTarget(permission: AgentPermissionRequest = pending) {
    const target = client();
    target.fetchAgent.mockResolvedValue({
      agent: {
        id: "agent-1",
        workspaceId: "mac-project",
        status: "idle",
        pendingPermissions: [permission],
      },
    } as never);
    return target;
  }
  it("forwards one explicit idle async answer through the awaited native owner without sending or cancelling", async () => {
    const target = respondingTarget();
    const result = await execute(request(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({
      status: "ok",
      permissionRequestId: pending.id,
      agentId: "agent-1",
    });
    expect(target.respondToPermissionAndWait).toHaveBeenCalledExactlyOnceWith(
      "agent-1",
      pending.id,
      response,
    );
    expect(target.sendAgentMessage).not.toHaveBeenCalled();
    expect(target.cancelAgent).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("response");
    expect(CrossHostAgentResultSchema.safeParse(result).success).toBe(true);
  });
  it.each(["plan", "mode"] as const)(
    "forwards exact native %s approval and denial actions, retaining its continuation owner",
    async (kind) => {
      const target = respondingTarget({
        ...pending,
        kind,
        input: undefined,
        actions: [
          { id: "implement", label: "Implement", behavior: "allow" },
          { id: "reject", label: "Reject", behavior: "deny" },
        ],
      });
      for (const decision of [
        { behavior: "allow", selectedActionId: "implement" },
        { behavior: "deny", selectedActionId: "reject" },
      ] as const) {
        expect(
          await execute(
            { ...request(), response: decision },
            () => target as unknown as DaemonClient,
          ),
        ).toMatchObject({ status: "ok" });
        expect(target.respondToPermissionAndWait).toHaveBeenLastCalledWith(
          "agent-1",
          pending.id,
          decision,
        );
      }
      expect(target.sendAgentMessage).not.toHaveBeenCalled();
      expect(target.cancelAgent).not.toHaveBeenCalled();
    },
  );
  it("never lets an agent answer a shared chat's change request", async () => {
    for (const behavior of ["allow", "deny"] as const) {
      const target = respondingTarget({
        id: pending.id,
        provider: "claude",
        kind: "tool",
        name: "Write",
        metadata: { workspaceShare: true },
      });
      expect(
        await execute(
          { ...request(), response: { behavior } },
          () => target as unknown as DaemonClient,
        ),
      ).toMatchObject({ status: "denied" });
      expect(target.respondToPermissionAndWait).not.toHaveBeenCalled();
    }
  });
  it("refuses stale requests and incomplete answers before any write", async () => {
    for (const change of [
      { permissionRequestId: "not-current" },
      { response: { behavior: "allow" } },
      { response: { behavior: "allow", updatedInput: { answers: { "Old header": "Continue" } } } },
    ]) {
      const target = respondingTarget();
      expect(
        (await execute({ ...request(), ...change }, () => target as unknown as DaemonClient))
          .status,
      ).not.toBe("ok");
      expect(target.respondToPermissionAndWait).not.toHaveBeenCalled();
      expect(target.cancelAgent).not.toHaveBeenCalled();
    }
  });
  it("keeps scope and role denials ahead of responding", async () => {
    for (const cause of [
      "viewer",
      "read-only",
      "wrong-project",
      "wrong-workspace",
      "wrong-agent",
      "borrow-owner",
    ] as const) {
      const target = respondingTarget();
      if (cause === "viewer")
        target.getLastServerInfoMessage.mockReturnValue({
          serverId: "mac",
          permissions: [],
        } as never);
      if (cause === "read-only")
        target.getLastServerInfoMessage.mockReturnValue({
          serverId: "mac",
          permissions: ["workspace.read"],
        } as never);
      if (cause === "borrow-owner")
        target.getLastServerInfoMessage.mockReturnValue({
          serverId: "mac",
          permissions: DAEMON_PERMISSIONS,
        } as never);
      if (cause === "wrong-project")
        target.fetchWorkspaces.mockResolvedValue({
          entries: [],
          pageInfo: { hasMore: false, nextCursor: null },
        });
      if (cause === "wrong-workspace" || cause === "wrong-agent")
        target.fetchAgent.mockResolvedValue({
          agent: {
            id: cause === "wrong-agent" ? "other" : "agent-1",
            workspaceId: cause === "wrong-workspace" ? "other" : "mac-project",
            status: "idle",
            pendingPermissions: [pending],
          },
        } as never);
      const result = await execute(request(), () => target as unknown as DaemonClient, {
        getIdentity: stableIdentity,
        authorizeWrite: async () => true,
        authorizeRequest: async () => (cause === "borrow-owner" ? "developer" : "owner"),
      });
      expect(result.status, cause).toBe("denied");
      expect(target.respondToPermissionAndWait, cause).not.toHaveBeenCalled();
    }
  });
  it("separates revocation before dispatch from uncertain revocation after a response was applied", async () => {
    for (const afterDispatch of [false, true]) {
      const target = respondingTarget();
      let allowed = true;
      let authorizations = 0;
      target.respondToPermissionAndWait.mockImplementation(
        async (agentId, requestId, resolution) => {
          allowed = false;
          return { agentId, requestId, resolution };
        },
      );
      const result = await execute(request(), () => target as unknown as DaemonClient, {
        getIdentity: stableIdentity,
        authorizeWrite: async () => {
          authorizations++;
          return allowed && (afterDispatch || authorizations === 1);
        },
      });
      expect(result).toMatchObject({
        status: afterDispatch ? "unknown_outcome" : "denied",
        code: "CROSS_HOST_GRANT_REVOKED",
        permissionRequestId: pending.id,
      });
      expect(target.respondToPermissionAndWait).toHaveBeenCalledTimes(afterDispatch ? 1 : 0);
    }
  });
  it("does not claim success for a different decision/action/answer, timeout or replacement connection", async () => {
    for (const cause of ["decision", "request", "agent", "timeout", "reconnect"] as const) {
      const target = respondingTarget();
      let generation = 1;
      target.respondToPermissionAndWait.mockImplementation(
        async (agentId, requestId, resolution) => {
          if (cause === "timeout") throw new Error("Timeout waiting for permission response");
          if (cause === "reconnect") generation++;
          return {
            agentId: cause === "agent" ? "another-agent" : agentId,
            requestId: cause === "request" ? "another-permission" : requestId,
            resolution: cause === "decision" ? { behavior: "deny" } : resolution,
          };
        },
      );
      const result = await execute(request(), () => target as unknown as DaemonClient, {
        getIdentity: () => ({ ...stableIdentity(), clientGeneration: generation }),
        authorizeWrite: async () => true,
      });
      expect(result.status, cause).toBe("unknown_outcome");
      expect(target.respondToPermissionAndWait).toHaveBeenCalledOnce();
      expect(target.sendAgentMessage).not.toHaveBeenCalled();
      expect(target.cancelAgent).not.toHaveBeenCalled();
    }
  });
  it.each(["mac", "windows"])(
    "routes safe collaboration and exact responses toward %s through that target client",
    async (serverId) => {
      const target = respondingTarget();
      target.getLastServerInfoMessage.mockReturnValue({
        serverId,
        permissions: [...DEVELOPER_PERMISSIONS],
        features: { crossHostAgentSafeSend: true },
      } as never);
      const lookup = (id: string) => (id === serverId ? (target as unknown as DaemonClient) : null);
      expect(await execute({ ...request(), serverId }, lookup)).toMatchObject({
        status: "ok",
        serverId,
      });
      expect(
        await execute(
          {
            ...input(),
            serverId,
            operation: "send",
            prompt: "Continue the approved work",
            activeTurnBehavior: "steer",
          },
          lookup,
        ),
      ).toMatchObject({ status: "ok", serverId });
      expect(target.sendAgentMessage).toHaveBeenCalledWith(
        "agent-1",
        "Continue the approved work",
        expect.objectContaining({ safeFollowup: true, activeTurnBehavior: "steer" }),
      );
      expect(target.respondToPermissionAndWait).toHaveBeenCalledExactlyOnceWith(
        "agent-1",
        pending.id,
        response,
      );
    },
  );
});

describe("connected-runtime cross-host agent readback", () => {
  const pendingQuestion: AgentPermissionRequest = {
    id: "permission-call_async",
    provider: "codex",
    name: "request_user_input_async",
    kind: "question",
    title: "Question",
    input: {
      questions: [
        {
          id: "0",
          header: "Question 1",
          question: "Switch this same agent to xhigh?",
          options: [],
          isOther: true,
        },
      ],
    },
  };
  function withPermissions(target: ReturnType<typeof client>, requests: AgentPermissionRequest[]) {
    target.fetchAgent.mockResolvedValue({
      agent: {
        id: "agent-1",
        workspaceId: "mac-project",
        status: "idle",
        pendingPermissions: requests,
      },
    } as never);
  }
  it("reads the actual idle asynchronous question and tool approval from the normalized snapshot", async () => {
    const target = client();
    const approval: AgentPermissionRequest = {
      id: "approval",
      provider: "codex",
      name: "CodexBash",
      kind: "tool",
      description: "Review command token=secret",
      input: { command: "git status", env: { OPENAI_API_KEY: "private-value" } },
      detail: { type: "shell", command: "git status" },
      actions: [{ id: "approve", label: "Allow once", behavior: "allow" }],
      metadata: { privateProviderData: "omit-me" },
      suggestions: [
        { permissions: [{ tool: "shell", scope: "project" }], api_key: "private-value" },
      ],
    };
    withPermissions(target, [pendingQuestion, approval]);
    expect(await execute(input(), () => target as unknown as DaemonClient)).not.toHaveProperty(
      "pendingRequests",
    );
    const result = await execute(
      { ...input(), includePendingRequests: true },
      () => target as unknown as DaemonClient,
    );
    expect(result).toMatchObject({
      status: "ok",
      agentStatus: "idle",
      pendingRequestCount: 2,
      pendingRequestsTruncated: false,
      pendingRequests: [
        { request: pendingQuestion, truncated: false },
        {
          request: {
            id: approval.id,
            name: approval.name,
            detail: approval.detail,
            actions: approval.actions,
            suggestions: [
              { permissions: [{ tool: "shell", scope: "project" }], api_key: "[redacted]" },
            ],
            description: "Review command token=[redacted]",
            input: { command: "git status", env: { OPENAI_API_KEY: "[redacted]" } },
          },
          truncated: false,
        },
      ],
    });
    expect(CrossHostAgentResultSchema.safeParse(result).success).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/private-value|omit-me|token=secret/);
    expect(target.sendAgentMessage).not.toHaveBeenCalled();
    expect(target.cancelAgent).not.toHaveBeenCalled();
  });
  it("distinguishes no pending requests from a snapshot that cannot expose them", async () => {
    const target = client();
    const request = { ...input(), includePendingRequests: true };
    expect(await execute(request, () => target as unknown as DaemonClient)).toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE",
    });
    withPermissions(target, []);
    expect(await execute(request, () => target as unknown as DaemonClient)).toMatchObject({
      status: "ok",
      pendingRequests: [],
      pendingRequestCount: 0,
      pendingRequestsTruncated: false,
    });
  });
  it("bounds escaped and deeply nested request payloads with truthful truncation and context", async () => {
    const target = client();
    const deep: Record<string, unknown> = {};
    deep.nested = {
      nested: {
        nested: { nested: { nested: { nested: { nested: { nested: { nested: deep } } } } } },
      },
    };
    withPermissions(
      target,
      Array.from({ length: 30 }, (_, index) => ({
        ...pendingQuestion,
        id: `question-${index}`,
        input: { questions: [{ question: '"\\\n'.repeat(8_000) }], deep },
      })),
    );
    target.fetchAgentTimeline.mockResolvedValue({
      entries: Array.from({ length: 6 }, () => ({
        item: { type: "assistant_message", text: '"\\\n'.repeat(4000) },
      })),
    });
    const result = await execute(
      { ...input(), includePendingRequests: true, includeContext: true },
      () => target as unknown as DaemonClient,
    );
    expect(result).toMatchObject({
      status: "ok",
      pendingRequestCount: 30,
      pendingRequestsTruncated: true,
    });
    expect(result.pendingRequests!.length).toBeGreaterThan(0);
    expect(result.pendingRequests!.length).toBeLessThanOrEqual(16);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(12_000);
    expect(CrossHostAgentResultSchema.safeParse(result).success).toBe(true);
  });
  it("discards pending requests after revocation, reconnect or target scope mismatch", async () => {
    for (const cause of [
      "revoked",
      "reconnected",
      "wrong-workspace",
      "wrong-project",
      "viewer",
      "developer-borrowing-owner",
    ] as const) {
      const target = client();
      withPermissions(target, [pendingQuestion]);
      let generation = 1;
      let reads = 0;
      if (cause === "wrong-workspace")
        target.fetchAgent.mockResolvedValue({
          agent: {
            id: "agent-1",
            workspaceId: "other",
            status: "idle",
            pendingPermissions: [pendingQuestion],
          },
        } as never);
      if (cause === "wrong-project")
        target.fetchWorkspaces.mockResolvedValue({
          entries: [],
          pageInfo: { hasMore: false, nextCursor: null },
        });
      if (cause === "viewer")
        target.getLastServerInfoMessage.mockReturnValue({
          serverId: "mac",
          permissions: ["preview.view"],
        } as never);
      if (cause === "developer-borrowing-owner")
        target.getLastServerInfoMessage.mockReturnValue({
          serverId: "mac",
          permissions: DAEMON_PERMISSIONS,
        } as never);
      target.fetchAgentTimeline.mockImplementation(async () => {
        if (cause === "reconnected") generation++;
        return { entries: [] };
      });
      const result = await execute(
        { ...input(), includePendingRequests: true },
        () => target as unknown as DaemonClient,
        {
          getIdentity: () => ({ clientGeneration: generation, activeConnectionId: "connection-1" }),
          authorizeWrite: async () => true,
          authorizeRequest: async () => {
            if (cause === "revoked" && reads++ > 0) return null;
            return cause === "developer-borrowing-owner" ? "developer" : "owner";
          },
        },
      );
      expect(result.status, cause).not.toBe("ok");
      expect(result, cause).not.toHaveProperty("pendingRequests");
    }
  });
  it("inspects a running candidate's bounded, redacted task context only when requested", async () => {
    const target = client();
    target.fetchAgent.mockResolvedValue({
      agent: { id: "agent-1", workspaceId: "mac-project", status: "running" },
    });
    target.fetchAgentTimeline.mockResolvedValue({
      entries: [
        { item: { type: "user_message", text: "Fix native input token=secret" } },
        { item: { type: "assistant_message", text: "Working on the native driver." } },
      ],
    } as never);
    const legacy = await execute(input(), () => target as unknown as DaemonClient);
    expect(legacy.recentMessages).toBeUndefined();
    expect(target.fetchAgentTimeline).not.toHaveBeenCalled();
    const result = await execute(
      { ...input(), includeContext: true },
      () => target as unknown as DaemonClient,
    );
    expect(result).toMatchObject({
      agentStatus: "running",
      recentMessages: [
        { role: "user", text: "Fix native input token=[redacted]" },
        { role: "assistant", text: "Working on the native driver." },
      ],
    });
    expect(result.finalText).toBeUndefined();
  });
  it("preserves the existing 8192-character final answer limit", async () => {
    const target = client();
    target.fetchAgentTimeline.mockResolvedValue({
      entries: [{ item: { type: "assistant_message", text: "x".repeat(9000) } }],
    });
    expect(
      (await execute(input(), () => target as unknown as DaemonClient)).finalText,
    ).toHaveLength(8192);
  });
  it("keeps opt-in idle context within serialized response bounds including escaped text", async () => {
    const target = client();
    target.fetchAgentTimeline.mockResolvedValue({
      entries: Array.from({ length: 6 }, (_, index) => ({
        item: {
          type: index % 2 === 0 ? "user_message" : "assistant_message",
          text: "Task token=secret " + '"\\\n'.repeat(4000),
        },
      })),
    } as never);
    const legacy = await execute(input(), () => target as unknown as DaemonClient);
    expect(legacy.finalText).toHaveLength(8192);
    expect(legacy.recentMessages).toBeUndefined();
    const result = await execute(
      { ...input(), includeContext: true },
      () => target as unknown as DaemonClient,
    );
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(12_000);
    expect(result.recentMessages).toHaveLength(6);
    expect(result.recentMessages?.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(
      result.recentMessages?.every(
        (message) => message.text.length > 0 && message.text.length <= 2000,
      ),
    ).toBe(true);
    expect(JSON.stringify(result)).not.toContain("token=secret");
    expect(JSON.stringify(result)).toContain("token=[redacted]");
  });
  it("creates a remote agent with the requested model, reasoning and access settings", async () => {
    const target = client();
    const settings = { model: "gpt-6.1-sol", modeId: "full-access", thinkingOptionId: "xhigh" };
    expect(
      await execute(
        {
          ...input(),
          operation: "create",
          provider: "codex",
          prompt: "Fix native input",
          title: "Native input",
          settings,
        },
        () => target as unknown as DaemonClient,
      ),
    ).toMatchObject({ status: "ok", agentId: "created-agent" });
    expect(target.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        ...settings,
        title: "Native input",
        cwd: "/Users/me/repo",
        workspaceId: "mac-project",
      }),
    );
    expect(target.fetchAgent).not.toHaveBeenCalled();
  });
  it("says why a remote create was refused instead of a bare target error", async () => {
    const cases: Array<[string, string | undefined, string, string]> = [
      // Only the target's structured code makes the refusal definite.
      [
        "Unknown provider 'claude'. Configured providers: codex",
        "provider_unavailable",
        "unavailable",
        "CROSS_HOST_PROVIDER_UNAVAILABLE",
      ],
      [
        "PROVIDER_SETUP_TIMEOUT: setup took C:/secret/path",
        undefined,
        "unknown_outcome",
        "CROSS_HOST_TARGET_ERROR:PROVIDER_SETUP_TIMEOUT",
      ],
      [
        "something odd happened in /private/path",
        undefined,
        "unknown_outcome",
        "CROSS_HOST_TARGET_ERROR",
      ],
      // Adversarial text: an older target, a post-create failure or a hostile peer can phrase
      // a message like a refusal. Without the structured code it stays an unknown outcome so a
      // retry cannot duplicate the agent.
      [
        "Unknown provider 'claude'. Configured providers: codex",
        undefined,
        "unknown_outcome",
        "CROSS_HOST_TARGET_ERROR",
      ],
      [
        "agent created but provider session not found for model listing",
        "unknown",
        "unknown_outcome",
        "CROSS_HOST_TARGET_ERROR",
      ],
    ];
    for (const [message, errorCode, status, code] of cases) {
      const target = client();
      target.createAgent.mockRejectedValue(Object.assign(new Error(message), { code: errorCode }));
      const result = await execute(
        { ...input(), operation: "create", provider: "claude", prompt: "Go" },
        () => target as unknown as DaemonClient,
      );
      expect(result).toMatchObject({ status, code });
      expect(JSON.stringify(result)).not.toMatch(/secret|private/);
    }
  });
  it("tells the sender why the receiving computer refused a file", async () => {
    const cases: Array<[string | undefined, string]> = [
      ["RECEIVER_FILES_OFF", "CROSS_HOST_FILE_TRANSFER_DENIED:RECEIVER_FILES_OFF"],
      ["RECEIVER_ROLE_NOT_ALLOWED", "CROSS_HOST_FILE_TRANSFER_DENIED:RECEIVER_ROLE_NOT_ALLOWED"],
      // An older receiver sends no reason; the code is the one older senders already saw.
      [undefined, "CROSS_HOST_FILE_TRANSFER_DENIED"],
      ["secret: /etc/receiver.json", "CROSS_HOST_FILE_TRANSFER_DENIED"],
    ];
    for (const [reason, code] of cases) {
      vi.mocked(getDesktopHost).mockReturnValue({
        invoke: vi.fn(async (command: string) =>
          command === "copy_attachment_file" ? { path: "/managed/file", byteSize: 5 } : undefined,
        ),
      } as never);
      const target = client() as ReturnType<typeof client> & {
        supportsFileTransfer: () => boolean;
        uploadFile: ReturnType<typeof vi.fn>;
      };
      target.supportsFileTransfer = () => true;
      target.uploadFile = vi.fn(async () => ({
        requestId: "r",
        file: null,
        error: "FILE_TRANSFER_DENIED",
        ...(reason ? { reason } : {}),
      }));
      const result = await execute(
        {
          requestId: randomUUID(),
          serverId: "mac",
          projectId: "project",
          workspaceId: "mac-project",
          operation: "send_file",
          sourcePath: "/Users/me/notes.txt",
          fileName: "notes.txt",
          size: 5,
        },
        () => target as unknown as DaemonClient,
      );
      expect(result).toMatchObject({ status: "denied", code });
      expect(JSON.stringify(result)).not.toContain("receiver.json");
    }
  });
  it("collaborates through safe native steering on an advertised host", async () => {
    const target = client();
    target.fetchAgent.mockResolvedValue({
      agent: { id: "agent-1", workspaceId: "mac-project", status: "running" },
    });
    target.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      features: { crossHostAgentSafeSend: true },
    } as never);
    const result = await execute(
      {
        ...input(),
        operation: "send",
        prompt: "Include reconnect recovery",
        activeTurnBehavior: "steer",
      },
      () => target as unknown as DaemonClient,
    );
    expect(result.status).toBe("ok");
    expect(target.sendAgentMessage).toHaveBeenCalledWith(
      "agent-1",
      "Include reconnect recovery",
      expect.objectContaining({
        activeTurnBehavior: "steer",
        safeFollowup: true,
        confirmRemoteAgent: true,
      }),
    );
    expect(target.cancelAgent).not.toHaveBeenCalled();
  });
  it("refuses unsupported safe sends before writing and preserves legacy send requests", async () => {
    const target = client();
    const base = { ...input(), operation: "send", prompt: "Include reconnect recovery" };
    expect(
      await execute(
        { ...base, activeTurnBehavior: "steer" },
        () => target as unknown as DaemonClient,
      ),
    ).toMatchObject({ status: "unavailable", code: "CROSS_HOST_SAFE_SEND_UNSUPPORTED" });
    expect(target.sendAgentMessage).not.toHaveBeenCalled();
    expect((await execute(base, () => target as unknown as DaemonClient)).status).toBe("ok");
    expect(target.sendAgentMessage).toHaveBeenCalledWith("agent-1", base.prompt, {
      messageId: base.requestId,
      confirmRemoteAgent: true,
    });
  });
  it.each(["AGENT_MULTITASK_STEER_UNAVAILABLE", "AGENT_MULTITASK_INPUT_PENDING"])(
    "reports a definite safe-send refusal as %s without treating it as an unknown write",
    async (code) => {
      const target = client();
      target.getLastServerInfoMessage.mockReturnValue({
        serverId: "mac",
        features: { crossHostAgentSafeSend: true },
      } as never);
      target.sendAgentMessage.mockRejectedValue(new Error(code + ": Task was not changed."));
      expect(
        await execute(
          { ...input(), operation: "send", prompt: "Follow up", activeTurnBehavior: "steer" },
          () => target as unknown as DaemonClient,
        ),
      ).toMatchObject({ status: "unavailable", code });
      expect(target.cancelAgent).not.toHaveBeenCalled();
    },
  );
  it("denies a retired Developer role with Developer-preset permissions (Viewer, never widened)", async () => {
    const target = client();
    target.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: [...DEVELOPER_PERMISSIONS],
    } as never);
    for (const operation of ["inspect", "send", "create", "cancel"] as const) {
      const result = await execute(
        { ...input(), operation, prompt: "Continue", provider: "codex" },
        () => target as unknown as DaemonClient,
        {
          getIdentity: stableIdentity,
          authorizeWrite: async () => false,
          authorizeRequest: async () => "developer",
        },
      );
      expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_TARGET_DENIED" });
    }
    expect(target.createAgent).not.toHaveBeenCalled();
    expect(target.fetchAgentTimeline).not.toHaveBeenCalled();
  });

  it.each(["owner"] as const)(
    "uses existing %s connection authority without a host grant",
    async (role) => {
      const target = client();
      target.getLastServerInfoMessage.mockReturnValue({
        serverId: "mac",
        permissions: role === "owner" ? [...DAEMON_PERMISSIONS] : [...DEVELOPER_PERMISSIONS],
      } as never);
      const result = await execute(input(), () => target as unknown as DaemonClient, {
        getIdentity: stableIdentity,
        authorizeWrite: async () => false,
        authorizeRequest: async () => role,
      });
      expect(result.status).toBe("ok");
      expect(target.fetchAgentTimeline).toHaveBeenCalledOnce();
    },
  );

  it.each(["owner"] as const)(
    "creates, sends and cancels using %s authority without a host grant",
    async (role) => {
      const target = client();
      target.getLastServerInfoMessage.mockReturnValue({
        serverId: "mac",
        permissions: role === "owner" ? [...DAEMON_PERMISSIONS] : [...DEVELOPER_PERMISSIONS],
      } as never);
      for (const operation of ["create", "send", "cancel"] as const) {
        const result = await execute(
          { ...input(), operation, prompt: "Continue", provider: "codex" },
          () => target as unknown as DaemonClient,
          {
            getIdentity: stableIdentity,
            authorizeWrite: async () => false,
            authorizeRequest: async () => role,
          },
        );
        expect(result.status).toBe("ok");
      }
      expect(target.createAgent).toHaveBeenCalledOnce();
      expect(target.sendAgentMessage).toHaveBeenCalledOnce();
      expect(target.cancelAgent).toHaveBeenCalledOnce();
    },
  );

  it("denies a source Developer borrowing the desktop's Owner connection", async () => {
    const target = client();
    target.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: [...DAEMON_PERMISSIONS],
    } as never);
    const result = await execute(input(), () => target as unknown as DaemonClient, {
      getIdentity: stableIdentity,
      authorizeWrite: async () => true,
      authorizeRequest: async () => "developer",
    });
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_TARGET_DENIED" });
    expect(target.fetchWorkspaces).not.toHaveBeenCalled();
    expect(target.fetchAgent).not.toHaveBeenCalled();
  });

  it("denies a source Developer borrowing an unscoped access manager", async () => {
    const target = client();
    target.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: [...DEVELOPER_PERMISSIONS, "access.manage"],
    } as never);
    const result = await execute(input(), () => target as unknown as DaemonClient, {
      getIdentity: stableIdentity,
      authorizeWrite: async () => true,
      authorizeRequest: async () => "developer",
    });
    expect(result.status).toBe("denied");
    expect(target.fetchWorkspaces).not.toHaveBeenCalled();
  });

  it("denies app-only target authority before reads and writes", async () => {
    const target = client();
    target.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: ["desktop.use"],
    } as never);
    for (const operation of ["inspect", "send", "create", "cancel"] as const) {
      const result = await execute(
        { ...input(), operation, prompt: "Continue", provider: "codex" },
        () => target as unknown as DaemonClient,
        {
          getIdentity: stableIdentity,
          authorizeWrite: async () => true,
          authorizeRequest: async () => "owner",
        },
      );
      expect(result.status).toBe("denied");
    }
    expect(target.fetchWorkspaces).not.toHaveBeenCalled();
    expect(target.createAgent).not.toHaveBeenCalled();
    expect(target.sendAgentMessage).not.toHaveBeenCalled();
    expect(target.cancelAgent).not.toHaveBeenCalled();
  });

  it("drops a read result when current source authority is revoked", async () => {
    const target = client();
    let active = true;
    target.fetchAgentTimeline.mockImplementation(async () => {
      active = false;
      return { entries: [{ item: { type: "assistant_message", text: "private" } }] };
    });
    const result = await execute(input(), () => target as unknown as DaemonClient, {
      getIdentity: stableIdentity,
      authorizeWrite: async () => active,
      authorizeRequest: async () => (active ? "owner" : null),
    });
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(result.finalText).toBeUndefined();
  });

  it("returns status and a bounded redacted final answer from the exact host/workspace", async () => {
    const target = client();
    const result = await execute(input(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({
      status: "ok",
      serverId: "mac",
      projectId: "project",
      workspaceId: "mac-project",
      agentId: "agent-1",
      agentStatus: "idle",
      finalText: "Inventory ready. token=[redacted]",
    });
    expect(target.fetchAgent).toHaveBeenCalledOnce();
  });

  it("denies a fetched agent from another workspace before reading its timeline", async () => {
    const target = client("another-project");
    const result = await execute(input(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_WORKSPACE_MISMATCH" });
    expect(target.fetchAgentTimeline).not.toHaveBeenCalled();
  });

  it("drops stale results when the connected client changes during readback", async () => {
    const target = client();
    let current: DaemonClient | null = target as unknown as DaemonClient;
    target.fetchAgent.mockImplementation(async () => {
      current = null;
      return { agent: { id: "agent-1", workspaceId: "mac-project", status: "idle" } };
    });
    const result = await execute(input(), () => current);
    expect(result).toMatchObject({ status: "unavailable", code: "CROSS_HOST_TARGET_CHANGED" });
  });

  it("does not use another host when the selected host is disconnected", async () => {
    const target = client();
    target.getLastServerInfoMessage.mockReturnValue({ serverId: "other" });
    const result = await execute(input(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "unavailable", code: "CROSS_HOST_TARGET_DISCONNECTED" });
    expect(target.fetchAgent).not.toHaveBeenCalled();
  });

  it("denies an unapproved project before looking up the agent", async () => {
    const target = client();
    target.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const result = await execute(input(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_PROJECT_MISMATCH" });
    expect(target.fetchAgent).not.toHaveBeenCalled();
  });

  it("reports no app client and preserves a target-host denial", async () => {
    await expect(execute(input(), () => null)).resolves.toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_TARGET_DISCONNECTED",
    });
    const target = client();
    target.fetchAgent.mockRejectedValue(new Error("This developer request is not authorized."));
    await expect(execute(input(), () => target as unknown as DaemonClient)).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_TARGET_DENIED",
    });
  });

  it("rejects a mismatched agent ID before timeline or control", async () => {
    const target = client();
    target.fetchAgent.mockResolvedValue({
      agent: { id: "other", workspaceId: "mac-project", status: "idle" },
    });
    const result = await execute(input(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_AGENT_MISMATCH" });
    expect(target.fetchAgentTimeline).not.toHaveBeenCalled();
  });

  it("drops a same-object result after reconnect generation changes", async () => {
    const target = client();
    let generation = 1;
    target.fetchAgent.mockImplementation(async () => {
      generation = 2;
      return { agent: { id: "agent-1", workspaceId: "mac-project", status: "idle" } };
    });
    const result = await execute(input(), () => target as unknown as DaemonClient, {
      getIdentity: () => ({ clientGeneration: generation, activeConnectionId: "connection-1" }),
      authorizeWrite: async () => true,
    });
    expect(result).toMatchObject({ status: "unavailable", code: "CROSS_HOST_TARGET_CHANGED" });
  });

  it("checks local authorization immediately before a remote send", async () => {
    const target = client();
    const result = await execute(
      { ...input(), operation: "send", prompt: "Follow up" },
      () => target as unknown as DaemonClient,
      {
        getIdentity: stableIdentity,
        authorizeWrite: async () => false,
      },
    );
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(target.sendAgentMessage).not.toHaveBeenCalled();
  });
});

describe("cross-host wait deadline", () => {
  afterEach(() => vi.useRealTimers());

  it("bounds a stalled workspace lookup before fetching the agent", async () => {
    vi.useFakeTimers();
    const target = client();
    target.fetchWorkspaces.mockImplementation(() => new Promise(() => {}));
    const result = execute(
      { ...input(), operation: "wait" },
      () => target as unknown as DaemonClient,
    );
    await vi.advanceTimersByTimeAsync(50_000);
    await expect(result).resolves.toMatchObject({
      status: "timeout",
      code: "CROSS_HOST_WAIT_TIMEOUT",
    });
    expect(target.fetchAgent).not.toHaveBeenCalled();
  });

  it("bounds a stalled agent fetch and never starts a late wait", async () => {
    vi.useFakeTimers();
    const target = client();
    target.fetchAgent.mockImplementation(() => new Promise(() => {}));
    const result = execute(
      { ...input(), operation: "wait" },
      () => target as unknown as DaemonClient,
    );
    await vi.advanceTimersByTimeAsync(50_000);
    await expect(result).resolves.toMatchObject({
      status: "timeout",
      code: "CROSS_HOST_WAIT_TIMEOUT",
    });
    expect(target.fetchAgent).toHaveBeenCalledWith({ agentId: "agent-1", timeout: 15_000 });
    expect(target.waitForFinish).not.toHaveBeenCalled();
  });

  it("reduces the requested wait after a slow fetch and preserves timeout meaning", async () => {
    vi.useFakeTimers();
    const target = client();
    target.fetchAgent.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 16_000));
      return { agent: { id: "agent-1", workspaceId: "mac-project", status: "running" } };
    });
    target.waitForFinish.mockImplementation(async (_agentId: string, timeout: number) => {
      await new Promise((resolve) => setTimeout(resolve, timeout));
      return { status: "timeout" };
    });
    const result = execute(
      { ...input(), operation: "wait", timeoutMs: 30_000 },
      () => target as unknown as DaemonClient,
    );
    await vi.advanceTimersByTimeAsync(16_000);
    expect(target.waitForFinish).toHaveBeenCalledWith("agent-1", 29_000);
    await vi.advanceTimersByTimeAsync(29_000);
    await expect(result).resolves.toMatchObject({
      status: "timeout",
      code: "CROSS_HOST_WAIT_TIMEOUT",
    });
    expect(target.fetchAgentTimeline).not.toHaveBeenCalled();
  });

  it("does not start a wait when an authorized workspace lookup leaves no response allowance", async () => {
    vi.useFakeTimers();
    const target = client();
    target.fetchWorkspaces.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 46_000));
      return {
        entries: [{ id: "mac-project", projectId: "project" }],
        pageInfo: { hasMore: false, nextCursor: null },
      };
    });
    const result = execute(
      { ...input(), operation: "wait" },
      () => target as unknown as DaemonClient,
    );
    await vi.advanceTimersByTimeAsync(46_000);
    await expect(result).resolves.toMatchObject({
      status: "timeout",
      code: "CROSS_HOST_WAIT_TIMEOUT",
    });
    expect(target.waitForFinish).not.toHaveBeenCalled();
  });

  it("returns a finished agent without optional final text when timeline exhausts the budget", async () => {
    vi.useFakeTimers();
    const target = client();
    target.fetchAgent.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 14_000));
      return { agent: { id: "agent-1", workspaceId: "mac-project", status: "running" } };
    });
    target.waitForFinish.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      return {
        status: "idle",
        final: { id: "agent-1", workspaceId: "mac-project", status: "idle" },
      };
    });
    target.fetchAgentTimeline.mockImplementation(() => new Promise(() => {}));
    const result = execute(
      { ...input(), operation: "wait" },
      () => target as unknown as DaemonClient,
    );
    await vi.advanceTimersByTimeAsync(44_000);
    expect(target.fetchAgentTimeline).toHaveBeenCalledWith(
      "agent-1",
      expect.objectContaining({ timeout: 6_000 }),
    );
    await vi.advanceTimersByTimeAsync(6_000);
    await expect(result).resolves.toMatchObject({ status: "ok", agentStatus: "idle" });
    expect(await result).not.toHaveProperty("finalText");
  });

  it("returns final text for a fast successful wait", async () => {
    const target = client();
    target.waitForFinish.mockResolvedValue({
      status: "idle",
      final: { id: "agent-1", workspaceId: "mac-project", status: "idle" },
    });
    await expect(
      execute({ ...input(), operation: "wait" }, () => target as unknown as DaemonClient),
    ).resolves.toMatchObject({
      status: "ok",
      agentStatus: "idle",
      finalText: "Inventory ready. token=[redacted]",
    });
    expect(target.waitForFinish).toHaveBeenCalledWith("agent-1", 30_000);
  });
});

const createInput = (workspaceId = "mac-project") => ({
  ...input(workspaceId),
  operation: "create",
  agentId: undefined,
  provider: "opencode",
  prompt: "Summarize the repository",
});

describe("cross-host create resolves its root from the authorized target workspace", () => {
  it("creates with the target workspace directory and the orchestration flag", async () => {
    const target = client();
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "ok", agentId: "created-agent" });
    expect(target.createAgent).toHaveBeenCalledWith({
      provider: "opencode",
      cwd: "/Users/me/repo",
      workspaceId: "mac-project",
      initialPrompt: "Summarize the repository",
      confirmRemoteAgent: true,
      crossHostOrchestration: true,
      idempotencyKey: expect.any(String),
      clientMessageId: expect.any(String),
    });
  });

  it("labels the new chat with its creator, and with nothing when no creator is named", async () => {
    const target = client();
    await execute(
      { ...createInput(), parent: { serverId: "srv_source", agentId: "parent-agent" } },
      () => target as unknown as DaemonClient,
    );
    expect(target.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { "paseo.parent-agent-id": "parent-agent", "paseo.parent-server-id": "srv_source" },
      }),
    );
    const bare = client();
    await execute(createInput(), () => bare as unknown as DaemonClient);
    expect(bare.createAgent.mock.calls[0][0]).not.toHaveProperty("labels");
  });

  it("takes the root from the matching page when the workspace is not on the first page", async () => {
    const target = client();
    target.fetchWorkspaces
      .mockResolvedValueOnce({
        entries: [{ id: "other", projectId: "project", workspaceDirectory: "/Users/me/other" }],
        pageInfo: { hasMore: true, nextCursor: "page-2" },
      })
      .mockResolvedValueOnce({
        entries: [
          { id: "mac-project", projectId: "project", workspaceDirectory: "/Users/me/repo" },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      });
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "ok", agentId: "created-agent" });
    expect(target.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: "/Users/me/repo" }),
    );
  });

  it("never takes the root from a workspace outside the approved project", async () => {
    const target = client();
    target.fetchWorkspaces.mockResolvedValue({
      entries: [
        {
          id: "mac-project",
          projectId: "other-project",
          workspaceDirectory: "/Users/me/elsewhere",
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_PROJECT_MISMATCH" });
    expect(target.createAgent).not.toHaveBeenCalled();
  });

  it("refuses to create when the authorized workspace has no usable root", async () => {
    const target = client();
    target.fetchWorkspaces.mockResolvedValue({
      entries: [{ id: "mac-project", projectId: "project", workspaceDirectory: "  " }],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_WORKSPACE_ROOT_UNAVAILABLE",
    });
    expect(target.createAgent).not.toHaveBeenCalled();
  });

  it("does not substitute the project root for a workspace missing its own root", async () => {
    const target = client();
    // A worktree or checkout workspace reports the parent project in
    // `projectRootPath`. Creating there would run the agent outside the approved
    // workspace, so a descriptor without its own directory must fail closed.
    target.fetchWorkspaces.mockResolvedValue({
      entries: [
        {
          id: "mac-project",
          projectId: "project",
          workspaceKind: "worktree",
          projectRootPath: "/Users/me/repo",
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({
      status: "unavailable",
      code: "CROSS_HOST_WORKSPACE_ROOT_UNAVAILABLE",
    });
    expect(target.createAgent).not.toHaveBeenCalled();
  });

  it("drops a create whose target connection changed before the root was known", async () => {
    const target = client();
    let current: DaemonClient | null = target as unknown as DaemonClient;
    target.fetchWorkspaces.mockImplementation(async () => {
      current = null;
      return {
        entries: [
          { id: "mac-project", projectId: "project", workspaceDirectory: "/Users/me/repo" },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      };
    });
    const result = await execute(createInput(), () => current);
    expect(result).toMatchObject({ status: "unavailable", code: "CROSS_HOST_TARGET_CHANGED" });
    expect(target.createAgent).not.toHaveBeenCalled();
  });

  it("checks local authorization immediately before a remote create", async () => {
    const target = client();
    const result = await execute(createInput(), () => target as unknown as DaemonClient, {
      getIdentity: stableIdentity,
      authorizeWrite: async () => false,
    });
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect(target.createAgent).not.toHaveBeenCalled();
  });

  it("denies a created agent that lands in another workspace", async () => {
    const target = client();
    target.createAgent.mockResolvedValue({
      id: "created-agent",
      workspaceId: "other-workspace",
      status: "running",
    } as never);
    const result = await execute(createInput(), () => target as unknown as DaemonClient);
    expect(result).toMatchObject({ status: "denied", code: "CROSS_HOST_WORKSPACE_MISMATCH" });
  });
});
