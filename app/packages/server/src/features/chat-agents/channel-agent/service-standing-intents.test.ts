import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import type { ChannelDelivery, ChannelExecution, ChannelTransportFactory } from "./contracts.js";

/** Standing intents: the reminder block is placed before the reply, never blocks it. */
const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["user-1"],
  allowedChannelIds: ["channel-1"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:secret-value" },
};
const management = { assertCurrent: () => undefined };
const delivery = (text = "Is the launch checklist ready?"): ChannelDelivery => ({
  message: {
    eventId: `event-${Math.random()}`,
    platform: "telegram",
    workspaceId: "group-1",
    channelId: "channel-1",
    threadId: "thread-1",
    userId: "user-1",
    text,
    occurredAt: new Date().toISOString(),
  },
  reply: vi.fn(async () => undefined),
});
let directory: string;
let execution: ChannelExecution;
let service: ReturnType<typeof createChannelAgentService>;
let receive: (value: ChannelDelivery) => Promise<void>;
const factory: ChannelTransportFactory = (options) => {
  receive = options.onMessage;
  return {
    start: async () => undefined,
    stop: async () => undefined,
    status: () => ({ state: "online" }),
  };
};
const order: string[] = [];
const end = vi.fn(() => void order.push("end"));
const beginTurn = vi.fn();

async function open() {
  service = createChannelAgentService({
    directory,
    execution,
    transportFactory: factory,
    standingIntents: { beginTurn },
  });
  await service.start();
  await service.configure(config, management);
}
beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), "amble-channel-intents-"));
  order.length = 0;
  end.mockClear();
  beginTurn.mockReset();
  execution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => {
      order.push("run");
      return { status: "completed" as const, text: "Answer" };
    }),
    cancel: vi.fn(async () => undefined),
  };
});
afterEach(async () => {
  await service.dispose();
  rmSync(directory, { recursive: true, force: true });
});

describe("standing intents before a chat reply", () => {
  it("places the bounded block before the person's message, then releases the turn", async () => {
    beginTurn.mockImplementation(async () => {
      order.push("begin");
      return {
        context: "<standing_intents>\nStanding intent: Confirm rollback\n</standing_intents>",
        end,
      };
    });
    await open();
    const event = delivery();
    await receive(event);
    await service.idle();
    expect(order).toEqual(["begin", "run", "end"]);
    const sent = vi.mocked(execution.run).mock.calls[0]![1];
    expect(sent.text).toBe(
      "<standing_intents>\nStanding intent: Confirm rollback\n</standing_intents>\n\nIs the launch checklist ready?",
    );
    expect(event.reply).toHaveBeenCalledWith("Answer", expect.anything());
    expect(beginTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: "agent-1",
        botSender: false,
        message: expect.objectContaining({ userId: "user-1", channelId: "channel-1" }),
        connection: expect.objectContaining({ connectionId: "bot-1" }),
      }),
    );
  });

  it("leaves the message untouched when nothing fired", async () => {
    beginTurn.mockResolvedValue({ context: undefined, end });
    await open();
    await receive(delivery());
    await service.idle();
    expect(vi.mocked(execution.run).mock.calls[0]![1].text).toBe("Is the launch checklist ready?");
  });

  it("answers normally when matching throws", async () => {
    beginTurn.mockRejectedValue(new Error("disk full"));
    await open();
    const event = delivery();
    await receive(event);
    await service.idle();
    expect(vi.mocked(execution.run).mock.calls[0]![1].text).toBe("Is the launch checklist ready?");
    expect(event.reply).toHaveBeenCalledWith("Answer", expect.anything());
  });

  it("releases the turn even when the run fails", async () => {
    beginTurn.mockResolvedValue({ context: undefined, end });
    vi.mocked(execution.run).mockRejectedValueOnce(new Error("provider down"));
    await open();
    await receive(delivery());
    await service.idle();
    expect(end).toHaveBeenCalledOnce();
  });

  it("never matches a message the access policy refused", async () => {
    beginTurn.mockResolvedValue({ context: "x", end });
    await open();
    await receive({ ...delivery(), message: { ...delivery().message, userId: "stranger" } });
    await service.idle();
    expect(beginTurn).not.toHaveBeenCalled();
    expect(execution.run).not.toHaveBeenCalled();
  });
});
