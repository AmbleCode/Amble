import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ChannelPromptBroker, type ChannelPromptSurface } from "../channel-prompts/index.js";
import { createSlackPromptApps, SLACK_PROMPT_APP_CODES } from "./prompt-apps.js";
import { createSlackAgentService } from "./service.js";
import type {
  SlackAgentConnectionConfig,
  SlackExecution,
  SlackHostTransport,
  SlackInboundJob,
} from "./types.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
const config: SlackAgentConnectionConfig = {
  connectionId: "connection-1",
  connectionToken: "a".repeat(40),
  installationId: "install-1",
  teamId: "TEAM",
  userId: "UOWNER1",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint,
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "CCHAN1", projectId: null }],
  enabled: true,
};
const job: SlackInboundJob = {
  id: "job-1",
  installationId: "install-1",
  teamId: "TEAM",
  userId: "UOWNER1",
  channelId: "CCHAN1",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "chat",
  projectId: null,
  text: "log me in",
  operation: "message",
  expiresAt: new Date(Date.now() + 60000).toISOString(),
};
const BOT = "xoxb-1111-2222-secret";
const APP = "xapp-1-A1-2222-secret";

function fakeSocket(fail = false) {
  const surface: ChannelPromptSurface = { capabilities: { code: true, approval: true } };
  const socket = {
    start: vi.fn(async () => {
      if (fail) throw new Error("CHANNEL_CODE_PLATFORM_FAILED");
    }),
    stop: vi.fn(),
    createSurface: vi.fn(() => surface),
  };
  return { socket, surface };
}

describe("Slack prompt apps", () => {
  let directory: string;
  const diagnostics: string[] = [];
  beforeEach(async () => {
    directory = await createTempDir("amble-slack-prompts-", { cleanup: "manual" });
    diagnostics.length = 0;
  });
  afterEach(async () => {
    await removeTempDir(directory);
  });
  const connections = async () => [
    {
      connectionId: config.connectionId,
      installationId: config.installationId,
      teamId: config.teamId,
      userId: config.userId,
      accountId: config.accountId,
      endpoint,
      provider: "claude",
      chatEnabled: true,
      channels: config.channels,
      enabled: true,
    },
  ];

  it("stores the tokens privately, opens the socket for the owner and never returns them", async () => {
    const made = fakeSocket();
    const createSocket = vi.fn(() => made.socket);
    const apps = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      onDiagnostic: (c) => diagnostics.push(c),
      createSocket,
    });
    const status = await apps.set(config.connectionId, { botToken: BOT, appToken: APP });
    expect(status).toEqual({ connectionId: "connection-1", configured: true, connected: true });
    expect(createSocket).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: "UOWNER1",
        teamId: "TEAM",
        allowedChannelIds: ["CCHAN1"],
      }),
    );
    expect(JSON.stringify(await apps.status())).not.toContain("xapp");
    expect(await readFile(path.join(directory, "prompt-apps.json"), "utf8")).toContain(APP);
    expect(diagnostics).toEqual([]);
    apps.dispose();
    expect(made.socket.stop).toHaveBeenCalled();
  });

  it("refuses malformed tokens and unknown connections with a code", async () => {
    const apps = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      onDiagnostic: (c) => diagnostics.push(c),
      createSocket: () => fakeSocket().socket,
    });
    await expect(
      apps.set(config.connectionId, { botToken: "nope", appToken: APP }),
    ).rejects.toThrow(SLACK_PROMPT_APP_CODES.invalid);
    await expect(apps.set("other", { botToken: BOT, appToken: APP })).rejects.toThrow(
      SLACK_PROMPT_APP_CODES.invalid,
    );
    expect(diagnostics).toEqual([SLACK_PROMPT_APP_CODES.invalid, SLACK_PROMPT_APP_CODES.invalid]);
    expect(await apps.status()).toEqual([]);
  });

  it("offers no surface while the socket is not connected, and reports a start failure by code", async () => {
    const apps = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      onDiagnostic: (c) => diagnostics.push(c),
      createSocket: () => fakeSocket(true).socket,
    });
    const status = await apps.set(config.connectionId, { botToken: BOT, appToken: APP });
    expect(status.connected).toBe(false);
    expect(diagnostics).toEqual([SLACK_PROMPT_APP_CODES.startFailed]);
    expect(apps.surfaceFor(config, job)).toBeUndefined();
  });

  it("deletes the tokens and closes the socket on forget and on clear", async () => {
    const made = fakeSocket();
    const apps = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      createSocket: () => made.socket,
    });
    await apps.set(config.connectionId, { botToken: BOT, appToken: APP });
    await apps.forget(config.connectionId);
    expect(made.socket.stop).toHaveBeenCalled();
    expect(await apps.status()).toEqual([]);
    expect(await readFile(path.join(directory, "prompt-apps.json"), "utf8")).not.toContain(APP);
  });

  it("reopens stored apps on start", async () => {
    const first = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      createSocket: () => fakeSocket().socket,
    });
    await first.set(config.connectionId, { botToken: BOT, appToken: APP });
    const again = fakeSocket();
    const second = createSlackPromptApps({
      directory,
      broker: new ChannelPromptBroker(),
      connections,
      createSocket: () => again.socket,
    });
    await second.start();
    expect(again.socket.start).toHaveBeenCalled();
    expect(await second.status()).toEqual([
      { connectionId: "connection-1", configured: true, connected: true },
    ]);
  });
});

describe("Slack agent turn loop with prompts", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await createTempDir("amble-slack-turn-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(directory);
  });

  it("registers the turn with the broker while the agent runs, and ends it afterwards", async () => {
    const broker = new ChannelPromptBroker();
    const made = fakeSocket();
    let service: ReturnType<typeof createSlackAgentService> | undefined;
    const apps = createSlackPromptApps({
      directory,
      broker,
      connections: async () => (await service?.list()) ?? [],
      createSocket: () => made.socket,
    });
    let offeredDuringRun: boolean | undefined;
    const execution: SlackExecution = {
      supportsChat: () => true,
      authorize: async () => true,
      create: async (_c, _j, key) => ({ agentId: key, workspaceId: "workspace-1" }),
      run: vi.fn(async (_c, _j, conversation) => {
        offeredDuringRun = broker.chatCodeAvailable(conversation.agentId);
        return { status: "completed" as const, text: "Done" };
      }),
      cancel: async () => {},
    };
    const transport: SlackHostTransport = {
      configure: async () => {},
      revoke: async () => {},
      poll: vi.fn(async () => [job]),
      result: async () => ({ delivery: "sent" as const }),
    };
    service = createSlackAgentService({
      directory,
      endpoint,
      transport,
      execution,
      prompts: { broker, apps },
    });
    await service.configure(config);
    await service.setPromptApp!(config.connectionId, { botToken: BOT, appToken: APP });
    await service.pollOnce();
    await service.drain();
    expect(offeredDuringRun).toBe(true);
    // Provider permission requests can be asked in the thread through the same turn.
    expect(vi.mocked(execution.run).mock.calls[0]![6]).toEqual({
      requestApproval: expect.any(Function),
    });
    expect(made.socket.createSurface).toHaveBeenCalledWith({
      channelId: "CCHAN1",
      threadTs: "123.456",
    });
    const agentId = vi.mocked(execution.run).mock.calls[0]![2].agentId;
    expect(broker.chatCodeAvailable(agentId)).toBe(false);
    await service.remove(config.connectionId);
    expect(made.socket.stop).toHaveBeenCalled();
    expect(await apps.status()).toEqual([]);
    await service.dispose();
  });

  it("offers no prompt without a connected app", async () => {
    const broker = new ChannelPromptBroker();
    const apps = createSlackPromptApps({ directory, broker, connections: async () => [] });
    let offered: boolean | undefined;
    let interaction: unknown;
    const execution: SlackExecution = {
      supportsChat: () => true,
      authorize: async () => true,
      create: async (_c, _j, key) => ({ agentId: key, workspaceId: "workspace-1" }),
      run: async (_c, _j, conversation, _s, _a, _o, given) => {
        interaction = given;
        offered = broker.chatCodeAvailable(conversation.agentId);
        return { status: "completed" as const, text: "Done" };
      },
      cancel: async () => {},
    };
    const service = createSlackAgentService({
      directory,
      endpoint,
      transport: {
        configure: async () => {},
        revoke: async () => {},
        poll: async () => [job],
        result: async () => ({ delivery: "sent" as const }),
      },
      execution,
      prompts: { broker, apps },
    });
    await service.configure(config);
    await service.pollOnce();
    await service.drain();
    expect(offered).toBe(false);
    expect(interaction).toBeUndefined();
    await service.dispose();
  });
});
