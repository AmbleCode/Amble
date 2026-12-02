import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import type { ChannelExecution, ChannelTransport, ChannelTransportFactory } from "./contracts.js";

/** Owner-driven Telegram forum topics (ADR-0205). */
const base: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["12345"],
  allowedChannelIds: ["-1001"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
};
const admission = { assertCurrent: () => undefined };
let directory: string;
let service: ReturnType<typeof createChannelAgentService>;
let topics: NonNullable<ChannelTransport["topics"]>;
const diagnostics: string[] = [];
beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), "amble-topics-"));
  diagnostics.length = 0;
  topics = {
    list: vi.fn(() => [{ chatId: "-1001", name: "Plans", threadId: 7 }]),
    ensure: vi.fn(async () => ({ ok: true as const, threadId: 9, created: true })),
    rename: vi.fn(async (_chat: string, threadId: number) => ({
      ok: true as const,
      threadId,
      created: false,
    })),
  };
  const factory: ChannelTransportFactory = (options) => ({
    start: async () => undefined,
    stop: async () => undefined,
    status: () => ({ state: "online" }),
    ...(options.connection.platform === "telegram" ? { topics } : {}),
  });
  const execution: ChannelExecution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => ({ status: "completed" as const, text: "Answer" })),
    cancel: vi.fn(async () => undefined),
  };
  service = createChannelAgentService({
    directory,
    execution,
    transportFactory: factory,
    onDiagnostic: (code) => diagnostics.push(code),
  });
});
afterEach(async () => {
  await service.dispose();
  rmSync(directory, { recursive: true, force: true });
});
async function open(patch: Partial<ChannelAgentConnectionConfig> = {}) {
  await service.start();
  return service.configure({ ...base, ...patch }, admission);
}

describe("owner-managed Telegram forum topics", () => {
  it("lists, creates in an approved group and renames in an approved person's private chat", async () => {
    await open();
    expect(service.topicsList("bot-1", admission)).toEqual([
      { chatId: "-1001", name: "Plans", threadId: 7 },
    ]);
    expect(
      await service.topicsChange("bot-1", { chatId: "-1001", name: "Ops" }, admission),
    ).toEqual({ outcome: "created", threadId: 9 });
    expect(topics.ensure).toHaveBeenCalledWith("-1001", "Ops");
    expect(
      await service.topicsChange(
        "bot-1",
        { chatId: "12345", name: "Notes", threadId: 3 },
        admission,
      ),
    ).toEqual({ outcome: "renamed", threadId: 3 });
    expect(topics.rename).toHaveBeenCalledWith("12345", 3, "Notes");
    expect(diagnostics).toEqual(
      expect.arrayContaining(["CHANNEL_TELEGRAM_TOPIC_CREATED", "CHANNEL_TELEGRAM_TOPIC_RENAMED"]),
    );
  });

  it("refuses a chat the connection does not admit, before calling Telegram", async () => {
    await open();
    for (const chatId of ["-2002", "999", "-12345"])
      expect(await service.topicsChange("bot-1", { chatId, name: "X" }, admission)).toEqual({
        outcome: "failed",
        code: "CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED",
      });
    expect(topics.ensure).not.toHaveBeenCalled();
    expect(diagnostics).toContain("CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED");
  });

  it("passes Telegram's fixed failure code through and reports reuse", async () => {
    await open();
    vi.mocked(topics.ensure).mockResolvedValueOnce({
      ok: false,
      code: "CHANNEL_TELEGRAM_TOPICS_DISABLED",
    });
    expect(await service.topicsChange("bot-1", { chatId: "-1001", name: "A" }, admission)).toEqual({
      outcome: "failed",
      code: "CHANNEL_TELEGRAM_TOPICS_DISABLED",
    });
    vi.mocked(topics.ensure).mockResolvedValueOnce({ ok: true, threadId: 7, created: false });
    expect(
      await service.topicsChange("bot-1", { chatId: "-1001", name: "Plans" }, admission),
    ).toEqual({ outcome: "existing", threadId: 7 });
    expect(diagnostics).toContain("CHANNEL_TELEGRAM_TOPIC_REUSED");
  });

  it("fails with a code for another platform, a stopped bot or an unknown connection", async () => {
    await open({ enabled: false });
    expect(await service.topicsChange("bot-1", { chatId: "-1001", name: "A" }, admission)).toEqual({
      outcome: "failed",
      code: "CHANNEL_PLATFORM_UNAVAILABLE",
    });
    expect(service.topicsList("bot-1", admission)).toEqual([]);
    await service.configure(
      {
        ...base,
        connectionId: "bot-2",
        platform: "discord",
        allowedChannelIds: ["-1001"],
        credentials: { platform: "discord", applicationId: "1", botToken: "t" },
      },
      admission,
    );
    expect(await service.topicsChange("bot-2", { chatId: "-1001", name: "A" }, admission)).toEqual({
      outcome: "failed",
      code: "CHANNEL_TELEGRAM_TOPICS_UNSUPPORTED",
    });
    expect(() => service.topicsList("missing", admission)).toThrow("CHANNEL_CONNECTION_NOT_FOUND");
  });
});
