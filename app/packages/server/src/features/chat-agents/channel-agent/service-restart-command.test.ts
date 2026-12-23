import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChannelAgentService } from "./service.js";
import {
  RESTART_ACK,
  RESTART_BACK,
  RESTART_LOOP,
  RESTART_NOT_OWNER,
  RESTART_UNAVAILABLE,
  restartVerdict,
} from "./restart-command.js";
import { createRestartLoopGuard } from "../../conversations/chat-drain/restart-loop-guard.js";
import type {
  ChannelDelivery,
  ChannelExecution,
  ChannelNotifyTarget,
  ChannelTransportFactory,
} from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "mattermost",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["alice", "bob"],
  allowedChannelIds: ["room"],
  ownerUserIds: ["alice"],
  enabled: true,
  credentials: { platform: "mattermost", serverUrl: "https://mm.example.org", botToken: "t" },
};
const admission = { assertCurrent: () => undefined };
let seq = 0;
function delivery(text: string, userId = "alice", eventId?: string): ChannelDelivery {
  seq += 1;
  return {
    message: {
      eventId: eventId ?? `event-${seq}`,
      platform: "mattermost",
      workspaceId: "mm.example.org",
      channelId: "room",
      threadId: "mattermost:room:root1",
      userId,
      text,
      occurredAt: new Date().toISOString(),
    },
    reply: vi.fn(async () => undefined),
  };
}

let directory: string;
const services: ReturnType<typeof createChannelAgentService>[] = [];
const notes: { target: ChannelNotifyTarget; text: string }[] = [];
let receive: (value: ChannelDelivery) => Promise<void>;
let execution: ChannelExecution;
const factory: ChannelTransportFactory = (options) => {
  receive = options.onMessage;
  return {
    start: async () => undefined,
    stop: async () => undefined,
    status: () => ({ state: "online" }),
    notify: async (target, text) => {
      notes.push({ target, text });
    },
  };
};
function build(
  overrides: {
    requestRestart?: (reason: string) => boolean;
    restartLoopGuard?: ReturnType<typeof createRestartLoopGuard>;
  } = {},
) {
  const diagnostics: string[] = [];
  const service = createChannelAgentService({
    directory,
    execution,
    transportFactory: factory,
    restartPollMs: 5,
    onDiagnostic: (code) => diagnostics.push(code),
    ...overrides,
  });
  services.push(service);
  return { service, diagnostics };
}
const settle = async (service: ReturnType<typeof createChannelAgentService>) => {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.idle();
  }
};
beforeEach(() => {
  directory = createTempDirSync("amble-restart-cmd-", { cleanup: "manual" });
  notes.length = 0;
  execution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => ({ status: "completed" as const, text: "Answer" })),
    cancel: vi.fn(async () => undefined),
  };
});
afterEach(async () => {
  for (const service of services.splice(0)) await service.dispose();
  removeTempDirSync(directory);
});

describe("chat /restart", () => {
  it("restarts for the owner, never reaches the agent, and answers the chat once it is back", async () => {
    const requestRestart = vi.fn(() => true);
    const first = build({ requestRestart });
    await first.service.start();
    await first.service.configure(config, admission);
    const command = delivery("/restart");
    await receive(command);
    expect(command.reply).toHaveBeenCalledWith(RESTART_ACK, expect.any(AbortSignal));
    expect(requestRestart).toHaveBeenCalledWith("chat_owner_restart");
    expect(execution.run).not.toHaveBeenCalled();
    // A platform redelivery of the same event is not a second restart.
    await receive(delivery("/restart", "alice", command.message.eventId));
    expect(requestRestart).toHaveBeenCalledOnce();
    // A second command while the first is in progress is told so, not restarted again.
    const again = delivery("/restart");
    await receive(again);
    expect(requestRestart).toHaveBeenCalledOnce();
    // The host drains and stops, then starts again.
    first.service.beginDrain();
    await first.service.dispose();
    const second = build();
    await second.service.start();
    await settle(second.service);
    expect(notes.filter((note) => note.text === RESTART_BACK)).toEqual([
      { target: { channelId: "room", threadId: "mattermost:room:root1" }, text: RESTART_BACK },
    ]);
    expect(existsSync(path.join(directory, "restart-requester.json"))).toBe(false);
    await second.service.dispose();
    const third = build();
    await third.service.start();
    await settle(third.service);
    expect(notes.filter((note) => note.text === RESTART_BACK)).toHaveLength(1);
  });

  it("refuses an approved person who is not the owner", async () => {
    const requestRestart = vi.fn(() => true);
    const { service, diagnostics } = build({ requestRestart });
    await service.start();
    await service.configure(config, admission);
    const command = delivery("/restart", "bob");
    await receive(command);
    expect(command.reply).toHaveBeenCalledWith(RESTART_NOT_OWNER, expect.any(AbortSignal));
    expect(requestRestart).not.toHaveBeenCalled();
    expect(execution.run).not.toHaveBeenCalled();
    expect(diagnostics).toContain("CHANNEL_RESTART_REFUSED");
    expect(existsSync(path.join(directory, "restart-requester.json"))).toBe(false);
  });

  it("is ordinary text when no owner is configured", async () => {
    const requestRestart = vi.fn(() => true);
    const { service } = build({ requestRestart });
    await service.start();
    const { ownerUserIds: _owners, ...plain } = config;
    await service.configure(plain, admission);
    await receive(delivery("/restart"));
    await settle(service);
    expect(requestRestart).not.toHaveBeenCalled();
    expect(execution.run).toHaveBeenCalledOnce();
  });

  it("does not restart again while the restart-loop guard is tripped", async () => {
    let now = 1_000_000;
    const restartLoopGuard = createRestartLoopGuard({
      file: path.join(directory, "restart-loop.json"),
      now: () => now,
    });
    // Three chained boots inside the window trip the guard on the third.
    const setup = build({ restartLoopGuard });
    await setup.service.start();
    await setup.service.configure(config, admission);
    setup.service.beginDrain();
    await setup.service.dispose();
    const requestRestart = vi.fn(() => true);
    for (let boot = 0; boot < 3; boot += 1) {
      now += 1_000;
      const next = build({ requestRestart, restartLoopGuard });
      await next.service.start();
      if (next.diagnostics.includes("CHANNEL_RESTART_LOOP_GUARDED")) {
        const command = delivery("/restart");
        await receive(command);
        expect(requestRestart).not.toHaveBeenCalled();
        expect(command.reply).toHaveBeenCalledWith(RESTART_LOOP, expect.any(AbortSignal));
        return;
      }
      next.service.beginDrain();
      await next.service.dispose();
    }
    throw new Error("the guard never tripped");
  });

  it("says so when the host cannot restart, and forgets the requester", async () => {
    const requestRestart = vi.fn(() => false);
    const { service } = build({ requestRestart });
    await service.start();
    await service.configure(config, admission);
    const command = delivery("/restart");
    await receive(command);
    expect(command.reply).toHaveBeenCalledWith(RESTART_UNAVAILABLE, expect.any(AbortSignal));
    expect(existsSync(path.join(directory, "restart-requester.json"))).toBe(false);
  });
});

describe("restartVerdict", () => {
  const base = { platform: "mattermost" as const, allowedChannelIds: ["room"], botUserIds: [] };
  it("needs an owner list, the owner, and an approved chat", () => {
    expect(restartVerdict({ ...base }, { userId: "alice", channelId: "room" })).toBe("off");
    const owned = { ...base, ownerUserIds: ["alice"] };
    expect(restartVerdict(owned, { userId: "alice", channelId: "room" })).toBe("allowed");
    expect(restartVerdict(owned, { userId: "bob", channelId: "room" })).toBe("not_owner");
    expect(restartVerdict(owned, { userId: "alice", channelId: "elsewhere" })).toBe("not_owner");
  });
  it("never lets a listed bot restart", () => {
    const owned = { ...base, ownerUserIds: ["bot"], botUserIds: ["bot"] };
    expect(restartVerdict(owned, { userId: "bot", channelId: "room" })).toBe("not_owner");
  });
  it("matches a phone number however it was typed on SMS, with no chat list", () => {
    const sms = {
      platform: "sms" as const,
      allowedChannelIds: [],
      botUserIds: [],
      ownerUserIds: ["+1 (555) 123-4567"],
    };
    expect(restartVerdict(sms, { userId: "15551234567", channelId: "any" })).toBe("allowed");
  });
});

describe("pictures", () => {
  const image = { mimeType: "image/png" as const, data: "iVBORw0KGgo=" };
  it("reach the run, are not kept across a restart, and a picture sent during a drain is refused", async () => {
    const { service } = build();
    await service.start();
    await service.configure(config, admission);
    const picture = delivery("[image]");
    picture.message.images = [image];
    await receive(picture);
    await settle(service);
    expect(execution.run).toHaveBeenCalledOnce();
    expect(vi.mocked(execution.run).mock.calls[0]![1].images).toEqual([image]);
    const state = readFileSync(path.join(directory, "connections.json"), "utf8");
    expect(state).not.toContain(image.data);
    // While draining, a picture is not held (it is never stored): the sender gets the refusal notice.
    service.beginDrain();
    const late = delivery("[image]");
    late.message.images = [image];
    await receive(late);
    expect(late.reply).toHaveBeenCalledWith(
      expect.stringContaining("restarting"),
      expect.any(AbortSignal),
    );
  });
});
