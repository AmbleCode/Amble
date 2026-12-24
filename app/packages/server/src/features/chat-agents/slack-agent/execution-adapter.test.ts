import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSlackAgentExecutionAdapter,
  type SlackAgentAdapterDependencies,
} from "./execution-adapter.js";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { AgentStreamEvent } from "../../../server/agent/agent-sdk-types.js";
import type { SlackAgentConnectionConfig, SlackInboundJob } from "./types.js";
const connection: SlackAgentConnectionConfig = {
  connectionId: "connection-1",
  connectionToken: "a".repeat(40),
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "CHAN", projectId: "project-1" }],
  enabled: true,
};
const job: SlackInboundJob = {
  id: "job-1",
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  channelId: "CHAN",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "project",
  projectId: "project-1",
  text: "make a change",
  operation: "message",
  expiresAt: new Date(Date.now() + 60000).toISOString(),
};
const chat = { ...job, mode: "chat" as const, projectId: null };
function workspace(id: string, projectId: string, archivedAt: string | null = null) {
  return {
    workspaceId: id,
    projectId,
    cwd: `/fixture/${id}`,
    archivedAt,
    createdAt: "2026-10-07T00:00:00Z",
  };
}
describe("existing manager Slack execution adapter", () => {
  let deps: SlackAgentAdapterDependencies,
    adapter: ReturnType<typeof createSlackAgentExecutionAdapter>,
    agents: Map<string, ManagedAgent>;
  let projectArchived: boolean, workspaceArchived: boolean, events: AgentStreamEvent[];
  beforeEach(() => {
    projectArchived = false;
    workspaceArchived = false;
    agents = new Map();
    events = [
      {
        type: "timeline",
        provider: "claude",
        item: { type: "assistant_message", text: "Actual answer" },
      },
      { type: "turn_completed", provider: "claude" },
    ];
    deps = {
      agentManager: {
        getAgent: vi.fn((id) => agents.get(id) ?? null),
        loadStoredAgentHistory: vi.fn(async (id) => {
          const agent = agents.get(id);
          if (!agent) throw new Error("Agent not found");
          return agent;
        }),
        createAgent: vi.fn(async (config, id, options) => {
          const agent = {
            id: id!,
            provider: config.provider,
            config,
            owner: options.owner,
            workspaceId: options.workspaceId,
            labels: options.labels ?? {},
            pendingPermissions: new Map(),
            activeTurnId: null,
          } as ManagedAgent;
          agents.set(id!, agent);
          return agent;
        }),
        streamAgent: vi.fn(async function* () {
          for (const event of events) yield event;
        }),
        getTimeline: vi.fn(() => [
          { type: "user_message", text: job.text, clientMessageId: `slack-${job.id}` },
        ]),
        cancelAgentRun: vi.fn(async () => ({ status: "settled" as const })),
        respondToPermission: vi.fn(async () => {}),
        cancelAgentRunIfCurrent: vi.fn(async () => ({ status: "settled" as const })),
        steerOrReplaceActiveTurn: vi.fn(async () => ({ status: "steered" as const })),
        getCurrentForegroundRun: vi.fn(
          () => null as Readonly<{ clientMessageId: string; turnId: string | null }> | null,
        ),
      },
      projects: {
        get: vi.fn(async (id) =>
          id === "project-1" || id === "chat-project"
            ? { projectId: id, archivedAt: projectArchived ? "2026-10-07" : null }
            : null,
        ),
      } as unknown as SlackAgentAdapterDependencies["projects"],
      workspaces: {
        get: vi.fn(async (id) => {
          const archivedAt = workspaceArchived ? "2026-10-07" : null;
          if (id === "workspace-1") return workspace(id, "project-1", archivedAt);
          if (id === "chat-workspace") return workspace(id, "chat-project", archivedAt);
          return null;
        }),
        listAll: vi.fn(async () => [
          workspace("unrelated", "project-2"),
          workspace("workspace-1", "project-1", workspaceArchived ? "2026-10-07" : null),
        ]),
      } as unknown as SlackAgentAdapterDependencies["workspaces"],
      provisioning: {
        createChatWorkspace: vi.fn(async () => workspace("chat-workspace", "chat-project")),
      } as unknown as SlackAgentAdapterDependencies["provisioning"],
      ambleHome: "/fixture/private-home",
      // An API-key profile derived from Claude; a bare native provider would be a subscription login.
      providerDefinition: (provider) =>
        provider === "claude"
          ? { derivedFromProviderId: "claude", directKeySource: "anthropic" }
          : { directKeySource: "deepseek" },
    };
    adapter = createSlackAgentExecutionAdapter(deps);
  });
  async function create(mode = job, key = "stable-thread-key") {
    return adapter.create(connection, mode, key, new AbortController().signal);
  }
  it("uses a stable existing-manager creation ID and never sends during create", async () => {
    const first = await create();
    const again = await create();
    expect(again).toEqual(first);
    expect(deps.agentManager.createAgent).toHaveBeenCalledTimes(1);
    expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
    expect(first.agentId).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-a[\da-f]{3}-[\da-f]{12}$/);
    expect(vi.mocked(deps.agentManager.createAgent).mock.calls[0]![2]).toMatchObject({
      workspaceId: "workspace-1",
      owner: { kind: "device" },
      labels: { "amble.slack.mode": "project" },
    });
  });
  it("selects only an active workspace of the exact approved project", async () => {
    expect(await adapter.authorize(connection, job)).toBe(true);
    await expect(
      adapter.create(
        connection,
        { ...job, projectId: "project-2" },
        "denied",
        new AbortController().signal,
      ),
    ).rejects.toThrow("SLACK_PROJECT_DENIED");
    projectArchived = true;
    expect(await adapter.authorize(connection, job)).toBe(false);
    await expect(create()).rejects.toThrow("SLACK_PROJECT_DENIED");
  });
  it("rechecks project/workspace liveness and exact agent ownership", async () => {
    const conversation = await create();
    expect(await adapter.authorize(connection, job, conversation)).toBe(true);
    workspaceArchived = true;
    expect(await adapter.authorize(connection, job, conversation)).toBe(false);
    workspaceArchived = false;
    expect(await adapter.authorize({ ...connection, userId: "UOTHER" }, job, conversation)).toBe(
      false,
    );
    expect(
      await adapter.authorize(connection, job, { ...conversation, workspaceId: "unrelated" }),
    ).toBe(false);
    agents.get(conversation.agentId)!.labels["amble.slack.mode"] = "chat";
    expect(await adapter.authorize(connection, job, conversation)).toBe(false);
  });
  it("creates chat through existing provisioning with native remoteInference", async () => {
    const conversation = await create(chat);
    expect(deps.provisioning.createChatWorkspace).toHaveBeenCalledWith(deps.ambleHome, {
      expectsInitialAgent: true,
    });
    const config = vi.mocked(deps.agentManager.createAgent).mock.calls[0]![0];
    expect(config).toMatchObject({
      provider: "claude",
      remoteInference: true,
      cwd: "/fixture/chat-workspace",
    });
    expect(config.modeId).toBeUndefined();
    expect(await adapter.authorize(connection, chat, conversation)).toBe(true);
    expect(adapter.supportsChat("codex")).toBe(false);
    expect(adapter.supportsChat("opencode")).toBe(false);
    await expect(
      adapter.create(
        { ...connection, provider: "deepseek" },
        chat,
        "unsupported",
        new AbortController().signal,
      ),
    ).rejects.toThrow("SLACK_CHAT_PROFILE_UNSUPPORTED");
  });
  it("blocks mutated chat profiles and cross-person private conversations before send", async () => {
    const conversation = await create(chat);
    agents.get(conversation.agentId)!.config.remoteInference = false;
    expect(await adapter.authorize(connection, chat, conversation)).toBe(false);
    await expect(
      adapter.run(connection, chat, conversation, new AbortController().signal, () => {}),
    ).rejects.toThrow("SLACK_CONVERSATION_DENIED");
    agents.get(conversation.agentId)!.config.remoteInference = true;
    agents.get(conversation.agentId)!.config.provider = "codex";
    expect(await adapter.authorize(connection, chat, conversation)).toBe(false);
    expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
  });
  it("loads only stored history before authorizing a restarted conversation", async () => {
    const conversation = await create(chat);
    const stored = agents.get(conversation.agentId)!;
    agents.delete(conversation.agentId);
    vi.mocked(deps.agentManager.loadStoredAgentHistory).mockImplementation(async (id) => {
      expect(id).toBe(conversation.agentId);
      agents.set(id, stored);
      return stored;
    });
    expect(await adapter.authorize(connection, chat, conversation)).toBe(true);
    expect(deps.agentManager.loadStoredAgentHistory).toHaveBeenCalledOnce();
    expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
    expect(await adapter.authorize({ ...connection, userId: "OTHER" }, chat, conversation)).toBe(
      false,
    );
    stored.config.remoteInference = false;
    expect(await adapter.authorize(connection, chat, conversation)).toBe(false);
  });
  it("preserves every streamed answer chunk in the Slack reply", async () => {
    const conversation = await create(chat);
    events = [
      { type: "timeline", provider: "claude", item: { type: "assistant_message", text: "Amble" } },
      {
        type: "timeline",
        provider: "claude",
        item: { type: "assistant_message", text: " Slack verified." },
      },
      { type: "turn_completed", provider: "claude" },
    ];
    expect(
      await adapter.run(connection, chat, conversation, new AbortController().signal, () => {}),
    ).toMatchObject({
      status: "completed",
      text: "Amble Slack verified.",
    });
  });
  it("rejects a changed native profile after manager creation", async () => {
    const original = deps.agentManager.createAgent;
    vi.mocked(deps.agentManager.createAgent).mockImplementationOnce(async (...args) => {
      const agent = await original(...args);
      agent.config.remoteInference = false;
      return agent;
    });
    await expect(create(chat)).rejects.toThrow("SLACK_CONVERSATION_DENIED");
    expect(deps.agentManager.cancelAgentRun).toHaveBeenCalled();
    expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
  });
  it("preserves project provider defaults and never grants automatic approvals", async () => {
    const conversation = await create();
    const config = vi.mocked(deps.agentManager.createAgent).mock.calls[0]![0];
    expect(config.remoteInference).toBeUndefined();
    expect(config.modeId).toBeUndefined();
    expect(config.providerOptions).toBeUndefined();
    events = [
      {
        type: "permission_requested",
        provider: "claude",
        request: { id: "request-1", kind: "tool", name: "Bash", input: {} },
      } as AgentStreamEvent,
    ];
    const result = await adapter.run(
      connection,
      job,
      conversation,
      new AbortController().signal,
      () => {},
    );
    expect(result.status).toBe("needs_input");
    expect(result.text).toContain("approval");
    expect(deps.agentManager.cancelAgentRun).not.toHaveBeenCalled();
  });
  describe("approval cards in the thread", () => {
    const permission = {
      type: "permission_requested",
      provider: "claude",
      request: { id: "request-1", kind: "tool", name: "Bash", title: "Run tests", input: {} },
    } as AgentStreamEvent;
    async function run(
      status: "approved" | "denied" | "cancelled" | "expired" | "unavailable",
      options: { pending?: boolean; mode?: typeof job; request?: object } = {},
    ) {
      const event = options.request
        ? ({
            ...permission,
            request: { id: "request-1", kind: "tool", ...options.request },
          } as AgentStreamEvent)
        : permission;
      const mode = options.mode ?? job;
      const conversation = await create(mode);
      // The request becomes pending only once the provider asks, as in the real manager.
      if (options.pending !== false)
        vi.mocked(deps.agentManager.streamAgent).mockImplementationOnce(async function* () {
          agents.get(conversation.agentId)!.pendingPermissions.set("request-1", {} as never);
          for (const item of events) yield item;
        });
      events = [event, { type: "turn_completed", provider: "claude" }];
      const requestApproval = vi.fn(async () => status);
      const result = await adapter.run(
        connection,
        mode,
        conversation,
        new AbortController().signal,
        () => {},
        undefined,
        { requestApproval },
      );
      return { result, requestApproval };
    }
    it("allows a pending request the owner approved and continues the turn", async () => {
      const { result, requestApproval } = await run("approved");
      expect(requestApproval).toHaveBeenCalledWith({
        title: "Bash",
        detail: "Open Amble to see the full request.",
        scopes: ["once"],
        stillPending: expect.any(Function),
      });
      expect(deps.agentManager.respondToPermission).toHaveBeenCalledWith(
        expect.any(String),
        "request-1",
        { behavior: "allow" },
      );
      expect(result.status).toBe("completed");
    });
    const open = "Open Amble to see the full request.";
    const shell = (command: string) => ({
      name: "Bash",
      input: { command },
      detail: { type: "shell", command },
    });
    it.each([
      [
        "a shell command",
        shell("rm -rf dist && npm publish"),
        { title: "Bash", detail: "rm -rf dist && npm publish" },
      ],
      [
        "a command without the provider's title or reason",
        {
          name: "CodexBash",
          title: "Run command: deploy --token hunter2",
          description: "needs hunter2",
          input: { command: "deploy --token hunter2" },
          detail: { type: "shell", command: "deploy --token hunter2" },
        },
        { title: "CodexBash", detail: `deploy --token [redacted]\n\n${open}`, denyOnly: true },
      ],
      [
        "a heredoc without its body",
        shell("cat > .env <<EOF\nDB=hunter2\nEOF"),
        { title: "Bash", detail: `cat > .env\n\n${open}`, denyOnly: true },
      ],
      [
        "a Write as its path only",
        {
          name: "Write",
          title: "Write hunter2",
          description: "hunter2",
          input: { file_path: "config/app.json", content: '{"password": "hunter2"}' },
          detail: {
            type: "write",
            filePath: "config/app.json",
            content: '{"password": "hunter2"}',
          },
        },
        { title: "Write", detail: `config/app.json\n\n${open}` },
      ],
      [
        "an Edit as its path only",
        {
          name: "Edit",
          input: { file_path: "src/db.ts", old_string: "hunter2", new_string: "hunter3" },
          detail: {
            type: "edit",
            filePath: "src/db.ts",
            oldString: "hunter2",
            newString: "hunter3",
          },
        },
        { title: "Edit", detail: `src/db.ts\n\n${open}` },
      ],
      [
        "a file outside the workspace as its name only",
        {
          name: "Write",
          input: {},
          detail: { type: "write", filePath: "/srv/clients/acme/plan.md", content: "hunter2" },
        },
        { title: "Write", detail: `plan.md\n\n${open}` },
      ],
      [
        "any other tool as its name only",
        {
          name: "deploy",
          description: "hunter2",
          input: { target: "production", password: "hunter2" },
        },
        { title: "deploy", detail: open },
      ],
      [
        "a tool whose name is free text without that text",
        { name: "write hunter2 to disk", input: {} },
        { title: "Tool request", detail: open },
      ],
    ])("shows %s on the card being approved", async (_name, request, card) => {
      const { requestApproval } = await run("approved", { request });
      expect(requestApproval).toHaveBeenCalledWith({
        ...card,
        scopes: ["once"],
        stillPending: expect.any(Function),
      });
    });
    it.each([
      ['curl -d \'{"password": "hunter2"}\' https://example.com'],
      ['curl -d "{\\"password\\": \\"hunter2\\"}" https://example.com'],
      ['echo \'{"client_secret":"hunter2"}\''],
      ["AWS_SECRET_ACCESS_KEY=hunter2 aws s3 ls"],
      ["export DB_PASSWORD='hunter2 with spaces'"],
      ["psql postgres://admin:hunter2@db.internal/app"],
      ["curl -u admin:hunter2 https://example.com"],
      ["curl -H 'Authorization: Basic hunter2' https://example.com"],
      ["login --password hunter2"],
    ])("never posts the secret in %s", async (command) => {
      const { requestApproval } = await run("approved", { request: shell(command) });
      const posted = JSON.stringify(requestApproval.mock.calls);
      expect(posted).not.toContain("hunter2");
      expect(posted).toContain("redacted");
    });
    it("denies a request the owner declined", async () => {
      await run("denied");
      expect(deps.agentManager.respondToPermission).toHaveBeenCalledWith(
        expect.any(String),
        "request-1",
        { behavior: "deny", message: "Declined in chat." },
      );
    });
    it.each(["expired", "unavailable"] as const)(
      "leaves the request pending in Amble when the card is %s",
      async (status) => {
        const { result } = await run(status);
        expect(result.status).toBe("needs_input");
        expect(deps.agentManager.respondToPermission).not.toHaveBeenCalled();
      },
    );
    it("never answers a request already settled in Amble from a stale card", async () => {
      const { result } = await run("approved", { pending: false });
      expect(result.status).toBe("needs_input");
      expect(deps.agentManager.respondToPermission).not.toHaveBeenCalled();
    });
    it("does not offer cards for general chat or without an interaction", async () => {
      const { result, requestApproval } = await run("approved", { mode: chat });
      expect(requestApproval).not.toHaveBeenCalled();
      expect(result.status).toBe("needs_input");
    });
    it("does not answer when the author is no longer authorised", async () => {
      const conversation = await create();
      events = [permission];
      const disabled = { ...connection, enabled: false };
      const noop = () => {};
      const approve = async () => "approved" as const;
      await expect(
        adapter.run(disabled, job, conversation, new AbortController().signal, noop, undefined, {
          requestApproval: approve,
        }),
      ).rejects.toThrow("SLACK_CONVERSATION_DENIED");
      expect(deps.agentManager.respondToPermission).not.toHaveBeenCalled();
    });
  });
  it("returns the actual final chat answer from recognized events", async () => {
    const conversation = await create(chat);
    expect(
      await adapter.run(connection, chat, conversation, new AbortController().signal, () => {}),
    ).toEqual({ status: "completed", text: "Actual answer" });
    expect(vi.mocked(deps.agentManager.streamAgent).mock.calls[0]![2]).toMatchObject({
      clientMessageId: "slack-job-1",
      remoteExecutionActor: { kind: "owner" },
    });
  });
  it("returns a project summary without exposing its private transcript", async () => {
    const conversation = await create();
    const result = await adapter.run(
      connection,
      job,
      conversation,
      new AbortController().signal,
      () => {},
    );
    expect(result.status).toBe("completed");
    expect(result.text).not.toContain("Actual answer");
  });
  it("does not fabricate completion when no real terminal event exists", async () => {
    const conversation = await create(chat);
    events = [];
    await expect(
      adapter.run(connection, chat, conversation, new AbortController().signal, () => {}),
    ).rejects.toThrow("SLACK_TURN_OUTCOME_UNKNOWN");
    events = [{ type: "turn_completed", provider: "claude" }];
    expect(
      (await adapter.run(connection, chat, conversation, new AbortController().signal, () => {}))
        .status,
    ).toBe("needs_input");
  });
  it("handles canceled/failed events without returning raw provider errors", async () => {
    const conversation = await create();
    events = [{ type: "turn_canceled", provider: "claude", reason: "Stopped" }];
    expect(
      (await adapter.run(connection, job, conversation, new AbortController().signal, () => {}))
        .status,
    ).toBe("canceled");
    events = [
      { type: "turn_failed", provider: "claude", error: "secret /private/provider-detail" },
    ];
    await expect(
      adapter.run(connection, job, conversation, new AbortController().signal, () => {}),
    ).rejects.toThrow("SLACK_PROVIDER_FAILED");
  });
  it("rechecks live authority at the manager dispatch boundary", async () => {
    const conversation = await create();
    await adapter.run(connection, job, conversation, new AbortController().signal, () => {});
    const options = vi.mocked(deps.agentManager.streamAgent).mock.calls[0]![2]!;
    projectArchived = true;
    await expect(options.assertRemoteExecutionAuthority!()).rejects.toThrow(
      "SLACK_RESOURCE_DENIED",
    );
  });
  it("stops a waiting approval through the existing cancellation owner", async () => {
    const conversation = await create();
    agents.get(conversation.agentId)!.pendingPermissions.set("approval", {} as never);
    expect(
      (await adapter.run(connection, job, conversation, new AbortController().signal, () => {}))
        .status,
    ).toBe("needs_input");
    expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
    await adapter.cancel(conversation, job.id);
    expect(deps.agentManager.cancelAgentRunIfCurrent).toHaveBeenCalledWith(conversation.agentId, {
      clientMessageId: `slack-${job.id}`,
      includeAmended: true,
    });
    vi.mocked(deps.agentManager.cancelAgentRun).mockResolvedValueOnce({ status: "refused" });
    await expect(adapter.cancel(conversation)).rejects.toThrow("SLACK_CANCEL_NOT_ACKNOWLEDGED");
  });
  it("refuses Stop after a newer replacement message", async () => {
    const conversation = await create();
    vi.mocked(deps.agentManager.getTimeline!).mockReturnValue([
      { type: "user_message", text: "newer", clientMessageId: "slack-new-job" },
    ]);
    await expect(adapter.cancel(conversation, job.id)).rejects.toThrow(
      "SLACK_STOP_REQUEST_CHANGED",
    );
    expect(deps.agentManager.cancelAgentRun).not.toHaveBeenCalled();
  });
  it("interrupts a streaming run when its grant signal is aborted", async () => {
    const conversation = await create(),
      controller = new AbortController();
    vi.mocked(deps.agentManager.streamAgent).mockImplementationOnce(async function* () {
      controller.abort();
      yield { type: "turn_completed", provider: "claude" };
    });
    await adapter.run(connection, job, conversation, controller.signal, () => {});
    expect(deps.agentManager.cancelAgentRunIfCurrent).toHaveBeenCalledWith(conversation.agentId, {
      clientMessageId: `slack-${job.id}`,
      includeAmended: true,
    });
  });
  it("steers only the exact active Slack turn and never approves a pending permission", async () => {
    const conversation = await create();
    const agent = agents.get(conversation.agentId)!;
    const steerJob = {
      ...job,
      id: "steer-1",
      operation: "steer" as const,
      text: "focus on tests first",
    };
    vi.mocked(deps.agentManager.getCurrentForegroundRun!).mockReturnValueOnce(null);
    expect(
      await adapter.steer!(
        connection,
        steerJob,
        conversation,
        job.id,
        new AbortController().signal,
        () => {},
      ),
    ).toBe("inactive");
    expect(deps.agentManager.steerOrReplaceActiveTurn).not.toHaveBeenCalled();

    vi.mocked(deps.agentManager.getCurrentForegroundRun!).mockReturnValue({
      clientMessageId: `slack-${job.id}`,
      turnId: "turn-1",
    });
    agent.pendingPermissions.set("approval", {} as never);
    expect(
      await adapter.steer!(
        connection,
        steerJob,
        conversation,
        job.id,
        new AbortController().signal,
        () => {},
      ),
    ).toBe("pending_permission");
    expect(deps.agentManager.steerOrReplaceActiveTurn).not.toHaveBeenCalled();
    expect(deps.agentManager.respondToPermission).not.toHaveBeenCalled();

    agent.pendingPermissions.clear();
    expect(
      await adapter.steer!(
        connection,
        steerJob,
        conversation,
        job.id,
        new AbortController().signal,
        () => {},
      ),
    ).toBe("steered");
    expect(deps.agentManager.steerOrReplaceActiveTurn).toHaveBeenCalledWith(
      conversation.agentId,
      "focus on tests first",
      expect.objectContaining({
        allowReplace: false,
        clearPendingPermissions: false,
        clientMessageId: "slack-steer-1",
      }),
    );
    expect(deps.agentManager.respondToPermission).not.toHaveBeenCalled();
  });
  it("refuses steering when the sender is no longer authorised", async () => {
    const conversation = await create();
    vi.mocked(deps.agentManager.getCurrentForegroundRun!).mockReturnValue({
      clientMessageId: `slack-${job.id}`,
      turnId: "turn-1",
    });
    await expect(
      adapter.steer!(
        { ...connection, enabled: false },
        { ...job, id: "steer-1", operation: "steer", text: "redirect" },
        conversation,
        job.id,
        new AbortController().signal,
        () => {},
      ),
    ).rejects.toThrow("SLACK_CONVERSATION_DENIED");
    expect(deps.agentManager.steerOrReplaceActiveTurn).not.toHaveBeenCalled();
  });
  it.each([
    ["a bare native provider with no saved provenance", undefined],
    ["a native subscription sign-in", { cliAccountSource: "claude" }],
  ])("does not refuse jobs on %s", async (_name, definition) => {
    const customAdapter = createSlackAgentExecutionAdapter({
      ...deps,
      providerDefinition: () => definition,
    });
    expect(await customAdapter.authorize(connection, job)).toBe(true);
  });
  it("runs general chat on an API-key Claude profile and refuses any other or subscription profile", async () => {
    const qualified = createSlackAgentExecutionAdapter({
      ...deps,
      providerDefinition: () => ({ derivedFromProviderId: "claude", directKeySource: "anthropic" }),
    });
    const profile = { ...connection, provider: "claude-api" };
    expect(qualified.supportsChat("claude-api")).toBe(true);
    expect(await qualified.authorize(profile, chat)).toBe(true);
    const bare = createSlackAgentExecutionAdapter({ ...deps, providerDefinition: () => undefined });
    expect(bare.supportsChat("claude")).toBe(false);
    expect(await bare.authorize(connection, chat)).toBe(false);
    const other = createSlackAgentExecutionAdapter({
      ...deps,
      providerDefinition: () => ({ directKeySource: "deepseek" }),
    });
    expect(other.supportsChat("deepseek")).toBe(false);
    expect(await other.authorize({ ...connection, provider: "deepseek" }, chat)).toBe(false);
  });
});
