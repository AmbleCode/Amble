import { beforeEach, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type {
  AgentPermissionRequest,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import {
  createChannelAgentExecutionAdapter,
  type ChannelAgentAdapterDependencies,
} from "./execution-adapter.js";
import type { ChannelInboundMessage } from "./contracts.js";

const connection: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  credentials: { platform: "telegram", botToken: "123:synthetic" },
  mode: "project",
  projectId: "project-1",
  provider: "claude",
  enabled: true,
  allowedUserIds: ["person"],
  allowedChannelIds: ["channel"],
};
const message: ChannelInboundMessage = {
  platform: "telegram",
  eventId: "event-1",
  workspaceId: "group",
  channelId: "channel",
  threadId: "thread",
  userId: "person",
  text: "make a change",
  occurredAt: new Date().toISOString(),
};
const workspace = (id: string, projectId: string, archivedAt: string | null = null) => ({
  workspaceId: id,
  projectId,
  cwd: `/fixture/${id}`,
  archivedAt,
  createdAt: "2026-10-07T00:00:00Z",
});
let deps: ChannelAgentAdapterDependencies,
  adapter: ReturnType<typeof createChannelAgentExecutionAdapter>,
  agents: Map<string, ManagedAgent>;
let archived: boolean, events: AgentStreamEvent[];
beforeEach(() => {
  archived = false;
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
        if (!agents.has(id)) throw new Error("not created");
        return agents.get(id)!;
      }),
      createAgent: vi.fn(async (config, id, options) => {
        const agent = {
          id,
          provider: config.provider,
          config,
          owner: options.owner,
          workspaceId: options.workspaceId,
          labels: options.labels,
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
        { type: "user_message", text: "hello", clientMessageId: "channel-event-1" },
      ]),
      cancelAgentRun: vi.fn(async () => ({ status: "settled" as const })),
      cancelAgentRunIfCurrent: vi.fn(async () => ({ status: "settled" as const })),
    },
    projects: {
      get: vi.fn(async (id) =>
        ["project-1", "chat-project"].includes(id)
          ? { projectId: id, archivedAt: archived ? "2026-10-07" : null }
          : null,
      ),
    } as unknown as ChannelAgentAdapterDependencies["projects"],
    workspaces: {
      get: vi.fn(async (id) => {
        if (id === "workspace-1") return workspace(id, "project-1", archived ? "2026-10-07" : null);
        if (id === "chat-workspace") return workspace(id, "chat-project");
        return null;
      }),
      listAll: vi.fn(async () => [
        workspace("other", "other-project"),
        workspace("workspace-1", "project-1", archived ? "2026-10-07" : null),
      ]),
    } as unknown as ChannelAgentAdapterDependencies["workspaces"],
    provisioning: {
      createChatWorkspace: vi.fn(async () => workspace("chat-workspace", "chat-project")),
    } as unknown as ChannelAgentAdapterDependencies["provisioning"],
    paseoHome: "/fixture/private-home",
    // An API-key profile derived from Claude; a bare native provider would be a subscription login.
    providerDefinition: () => ({ derivedFromProviderId: "claude", directKeySource: "anthropic" }),
  };
  adapter = createChannelAgentExecutionAdapter(deps);
});
const create = (config = connection, input = message, key = "thread-key") =>
  adapter.create(config, input, key, new AbortController().signal);
it("uses stable existing-manager identity and only the approved project workspace", async () => {
  const first = await create();
  expect(await create()).toEqual(first);
  expect(deps.agentManager.createAgent).toHaveBeenCalledOnce();
  expect(first.workspaceId).toBe("workspace-1");
  expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
  expect(vi.mocked(deps.agentManager.createAgent).mock.calls[0]![2]).toMatchObject({
    owner: { kind: "device", principalId: expect.stringMatching(/^channel:/) },
    labels: { "amble.channel.connection": "bot-1" },
  });
});
it("denies wrong sender, channel, platform, missing project and archived resources", async () => {
  for (const patch of [
    { userId: "other" },
    { channelId: "other" },
    { platform: "discord" as const },
  ])
    expect(await adapter.authorize(connection, { ...message, ...patch })).toBe(false);
  expect(await adapter.authorize({ ...connection, projectId: "missing" }, message)).toBe(false);
  const conversation = await create();
  archived = true;
  expect(await adapter.authorize(connection, message, conversation)).toBe(false);
  await expect(create()).rejects.toThrow("CHANNEL_SCOPE_DENIED");
});
it("keeps general chat tools disabled and rejects a mutated provider profile or another sender", async () => {
  const chat = { ...connection, mode: "chat" as const, projectId: null };
  const conversation = await create(chat);
  expect(vi.mocked(deps.agentManager.createAgent).mock.calls[0]![0]).toMatchObject({
    provider: "claude",
    remoteInference: true,
  });
  expect(await adapter.authorize(chat, message, conversation)).toBe(true);
  expect(await adapter.authorize(chat, { ...message, userId: "other" }, conversation)).toBe(false);
  agents.get(conversation.agentId)!.config.provider = "codex";
  expect(await adapter.authorize(chat, message, conversation)).toBe(false);
  agents.get(conversation.agentId)!.config.provider = "claude";
  agents.get(conversation.agentId)!.config.remoteInference = false;
  await expect(
    adapter.run(chat, message, conversation, new AbortController().signal, () => undefined),
  ).rejects.toThrow("CHANNEL_CONVERSATION_DENIED");
  expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
});
it("uses existing authority hooks and returns actual general-chat text but only a project review summary", async () => {
  const chat = { ...connection, mode: "chat" as const, projectId: null };
  const conversation = await create(chat);
  const live = vi.fn();
  expect(
    await adapter.run(chat, message, conversation, new AbortController().signal, live),
  ).toMatchObject({ text: "Actual answer" });
  const options = vi.mocked(deps.agentManager.streamAgent).mock.calls[0]![2]!;
  options.assertCanRun!();
  await options.assertRemoteExecutionAuthority!();
  expect(live).toHaveBeenCalled();
  archived = true;
  await expect(options.assertRemoteExecutionAuthority!()).rejects.toThrow(
    "CHANNEL_RESOURCE_DENIED",
  );
  archived = false;
  const project = await create(connection, message, "project-thread");
  expect(
    await adapter.run(connection, message, project, new AbortController().signal, live),
  ).toMatchObject({ text: expect.stringContaining("Open Amble to review") });
});
it("refuses unproven completion and stale cancellation instead of interrupting another turn", async () => {
  const conversation = await create();
  events = [];
  await expect(
    adapter.run(connection, message, conversation, new AbortController().signal, () => undefined),
  ).rejects.toThrow("CHANNEL_TURN_OUTCOME_UNKNOWN");
  await expect(adapter.cancel(conversation, "another-event")).rejects.toThrow(
    "CHANNEL_STOP_REQUEST_CHANGED",
  );
  expect(deps.agentManager.cancelAgentRunIfCurrent).not.toHaveBeenCalled();
  await adapter.cancel(conversation, "event-1");
  expect(deps.agentManager.cancelAgentRunIfCurrent).toHaveBeenCalledWith(conversation.agentId, {
    clientMessageId: "channel-event-1",
  });
});
it("recovers stored ownership without starting a provider and rejects a missing workspace", async () => {
  const conversation = await create();
  const stored = agents.get(conversation.agentId)!;
  agents.delete(conversation.agentId);
  vi.mocked(deps.agentManager.loadStoredAgentHistory).mockImplementation(async () => {
    agents.set(stored.id, stored);
    return stored;
  });
  expect(await create()).toEqual(conversation);
  expect(deps.agentManager.streamAgent).not.toHaveBeenCalled();
  stored.workspaceId = undefined;
  await expect(create()).rejects.toThrow("CHANNEL_CONVERSATION_DENIED");
});

it.each([
  ["a bare native provider with no saved provenance", undefined],
  ["a native subscription sign-in", { cliAccountSource: "claude" }],
])("does not refuse messages on %s", async (_name, definition) => {
  const subject = createChannelAgentExecutionAdapter({
    ...deps,
    providerDefinition: () => definition,
  });
  expect(await subject.authorize(connection, message)).toBe(true);
  await expect(subject.authorize(connection)).resolves.toBe(true);
});
it("allows general chat only on a Claude-derived profile", async () => {
  const chat = { ...connection, mode: "chat" as const, projectId: null, provider: "claude-api" };
  const api = createChannelAgentExecutionAdapter({
    ...deps,
    providerDefinition: () => ({ derivedFromProviderId: "claude", directKeySource: "anthropic" }),
  });
  expect(await api.authorize(chat, message)).toBe(true);
  for (const definition of [undefined, { directKeySource: "deepseek" }]) {
    const denied = createChannelAgentExecutionAdapter({
      ...deps,
      providerDefinition: () => definition,
    });
    expect(await denied.authorize({ ...chat, provider: "claude" }, message)).toBe(false);
  }
});

it("sends text alone as a string and a message with pictures as blocks the manager validates", async () => {
  const chat = { ...connection, mode: "chat" as const, projectId: null };
  const conversation = await create(chat);
  const signal = new AbortController().signal;
  await adapter.run(chat, message, conversation, signal, () => undefined);
  expect(vi.mocked(deps.agentManager.streamAgent).mock.calls[0]![1]).toBe(message.text);
  const image = { mimeType: "image/png" as const, data: "iVBORw0KGgo=" };
  await adapter.run(chat, { ...message, images: [image] }, conversation, signal, () => undefined);
  expect(vi.mocked(deps.agentManager.streamAgent).mock.calls[1]![1]).toEqual([
    { type: "text", text: message.text },
    { type: "image", data: image.data, mimeType: image.mimeType },
  ]);
});

// The card is a message other people in the conversation can read, and it stays after Deny.
const askToApprove = async (request: Partial<AgentPermissionRequest>) => {
  const conversation = await create();
  const pending = { id: "request-1", provider: "claude", kind: "tool", ...request };
  agents.get(conversation.agentId)!.pendingPermissions = new Map();
  vi.mocked(deps.agentManager.streamAgent).mockImplementation(async function* () {
    agents.get(conversation.agentId)!.pendingPermissions.set("request-1", pending as never);
    yield {
      type: "permission_requested",
      provider: "claude",
      request: pending as AgentPermissionRequest,
    };
    yield { type: "turn_completed", provider: "claude" };
  });
  const requestApproval = vi.fn(async () => "denied" as const);
  deps.agentManager.respondToPermission = vi.fn();
  await adapter.run(connection, message, conversation, new AbortController().signal, () => {}, {
    requestApproval,
  } as never);
  expect(requestApproval).toHaveBeenCalledOnce();
  return requestApproval;
};
const shellRequest = (command: string) => ({
  name: "Bash",
  detail: { type: "shell" as const, command },
});
const see = "Open Amble to see the full request.";
it.each<[string, Partial<AgentPermissionRequest>, string, string]>([
  ["a shell command", shellRequest("npm test -- --run"), "Bash", "npm test -- --run"],
  [
    "a title and description that carry the raw command",
    {
      name: "CodexBash",
      title: "Run command: deploy ghp_hunter2",
      description: "hunter2",
      input: { command: "deploy ghp_hunter2" },
      detail: { type: "shell", command: "deploy ghp_hunter2" },
    },
    "CodexBash",
    `deploy [redacted]\n\n${see}`,
  ],
  [
    "a heredoc",
    shellRequest("cat > notes.txt <<EOF\nhunter2\nEOF"),
    "Bash",
    `cat > notes.txt\n\n${see}`,
  ],
  [
    "Write",
    {
      name: "Write",
      description: "hunter2",
      input: { content: '{ "password": "hunter2" }' },
      detail: {
        type: "write",
        filePath: "/fixture/workspace-1/config/app.json",
        content: '{ "password": "hunter2" }',
      },
    },
    "Write",
    `config/app.json\n\n${see}`,
  ],
  [
    "Edit",
    {
      name: "Edit",
      detail: {
        type: "edit",
        filePath: "src/settings.ts",
        oldString: "hunter2",
        newString: "hunter2",
      },
    },
    "Edit",
    `src/settings.ts\n\n${see}`,
  ],
  [
    "a file outside the workspace",
    { name: "Read", detail: { type: "read", filePath: "C:\\Users\\someone\\.ssh\\config" } },
    "Read",
    `config\n\n${see}`,
  ],
  [
    "any other tool",
    { name: "mcp__crm__update", title: "hunter2", input: { note: "hunter2" } },
    "mcp__crm__update",
    see,
  ],
  ["a free-text tool name", { name: "send hunter2 to everyone" }, "Tool request", see],
])("builds the approval card for %s from the allowlist", async (_case, request, title, detail) => {
  const requestApproval = await askToApprove(request);
  expect(requestApproval).toHaveBeenCalledWith(expect.objectContaining({ title, detail }));
  expect(JSON.stringify(requestApproval.mock.calls)).not.toContain("hunter2");
});
it.each([
  [`curl -d '{ "password": "hunter2" }' https://example.com`],
  ['curl -d "{\\"password\\": \\"hunter2\\"}" https://example.com'],
  ["DB_PASSWORD=hunter2 npm start"],
  ["export DB_PASSWORD='hunter2 with spaces'"],
  ["psql postgres://admin:hunter2@db.internal/app"],
  ["curl -u admin:hunter2 https://example.com"],
  ["curl -H 'Authorization: Basic hunter2' https://example.com"],
  ["login --password hunter2"],
])("never posts the secret in %s", async (command) => {
  const requestApproval = await askToApprove(shellRequest(command));
  const posted = JSON.stringify(requestApproval.mock.calls);
  expect(posted).not.toContain("hunter2");
  expect(posted).toContain("redacted");
});
it.each<[string, Partial<AgentPermissionRequest>]>([
  ["a heredoc followed by more commands", shellRequest('echo "a << b" && rm -rf dist')],
  ["a command over the card limit", shellRequest(`echo ${"a".repeat(1_600)}; rm -rf dist`)],
  ["a redacted value", shellRequest("TOKEN=$(rm -rf dist) npm start")],
  ["a local path the chat filter replaces", shellRequest("cat /etc/hosts")],
  ["a direction override", shellRequest("echo \u202egnp.exe")],
  ["a bare carriage return", shellRequest("rm -rf dist\recho ok")],
  ["a command outside a shell detail", { name: "run", input: { command: "rm -rf dist" } }],
])("offers only Deny in chat for %s", async (_case, request) => {
  const requestApproval = await askToApprove(request);
  expect(requestApproval).toHaveBeenCalledWith(expect.objectContaining({ denyOnly: true }));
});
it.each(["npm test -- --run", "npm ci\r\nnpm test"])(
  "keeps Approve for a command shown whole: %j",
  async (command) => {
    const requestApproval = await askToApprove(shellRequest(command));
    expect(requestApproval).toHaveBeenCalledWith(
      expect.not.objectContaining({ denyOnly: expect.anything() }),
    );
  },
);

it("puts a text file in a General chat prompt and streams only there", async () => {
  const general = { ...connection, mode: "chat" as const, projectId: null };
  const withFile = {
    ...message,
    files: [
      { name: "a.txt", mimeType: "text/plain", data: Buffer.from("inside").toString("base64") },
      { name: "b.bin", mimeType: "application/octet-stream", data: "AAD/" },
    ],
  };
  const conversation = await adapter.create(general, withFile, "key", new AbortController().signal);
  const onText = vi.fn();
  await adapter.run(
    general,
    withFile,
    conversation,
    new AbortController().signal,
    () => undefined,
    undefined,
    onText,
  );
  const prompt = vi.mocked(deps.agentManager.streamAgent).mock.calls[0]![1];
  expect(prompt).toContain("inside");
  expect(prompt).toContain("b.bin is not text");
  expect(onText).toHaveBeenCalledWith("Actual answer");

  const project = await adapter.create(connection, message, "other", new AbortController().signal);
  onText.mockClear();
  await adapter.run(
    connection,
    message,
    project,
    new AbortController().signal,
    () => undefined,
    undefined,
    onText,
  );
  expect(onText).not.toHaveBeenCalled();
});
