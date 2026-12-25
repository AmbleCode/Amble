import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import {
  HELD_NOTICE,
  ONLINE_NOTICE,
  RESUME_RECOVERY_NOTE,
  createChannelAgentService,
} from "./service.js";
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
  allowedUserIds: ["alice"],
  allowedChannelIds: ["room"],
  homeChannelIds: ["room"],
  enabled: true,
  credentials: { platform: "mattermost", serverUrl: "https://mm.example.org", botToken: "t" },
};
const admission = { assertCurrent: () => undefined };
let seq = 0;
function delivery(text = "please summarise", eventId?: string): ChannelDelivery {
  seq += 1;
  return {
    message: {
      eventId: eventId ?? `event-${seq}`,
      platform: "mattermost",
      workspaceId: "mm.example.org",
      channelId: "room",
      threadId: "mattermost:room:root1",
      userId: "alice",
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
function build(overrides: { restartLoopGuard?: ReturnType<typeof createRestartLoopGuard> } = {}) {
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
  directory = createTempDirSync("amble-restart-", { cleanup: "manual" });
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

describe("restart continuity", () => {
  it("queues a message that arrives while draining and answers it after the restart", async () => {
    const first = build();
    await first.service.start();
    await first.service.configure(config, admission);
    first.service.beginDrain();
    const early = delivery("what changed? token=abc123secret");
    await receive(early);
    expect(early.reply).toHaveBeenCalledWith(HELD_NOTICE, expect.any(AbortSignal));
    expect(first.diagnostics).toContain("CHANNEL_MESSAGE_HELD");
    expect(execution.run).not.toHaveBeenCalled();
    // The same event delivered again by the platform is not queued twice.
    await receive(delivery("again", early.message.eventId));
    await first.service.dispose();
    const stored = readFileSync(path.join(directory, "connections.json"), "utf8");
    expect(stored).not.toContain("abc123secret");

    const second = build();
    await second.service.start();
    await settle(second.service);
    expect(execution.run).toHaveBeenCalledOnce();
    const sent = notes.filter((note) => note.text === "Answer");
    expect(sent).toEqual([
      { target: { channelId: "room", threadId: "mattermost:room:root1" }, text: "Answer" },
    ]);
    // It ran once and is gone.
    await second.service.dispose();
    const third = build();
    await third.service.start();
    await settle(third.service);
    expect(execution.run).toHaveBeenCalledOnce();
  });

  it("sends the online notice to home channels after an orderly stop, once", async () => {
    const first = build();
    await first.service.start();
    await first.service.configure(config, admission);
    first.service.beginDrain();
    await first.service.dispose();
    expect(existsSync(path.join(directory, "restart-pending.json"))).toBe(true);

    const second = build();
    await second.service.start();
    await settle(second.service);
    expect(notes.filter((note) => note.text === ONLINE_NOTICE)).toEqual([
      { target: { channelId: "room" }, text: ONLINE_NOTICE },
    ]);
    expect(existsSync(path.join(directory, "restart-pending.json"))).toBe(false);
    await second.service.dispose();

    const third = build();
    await third.service.start();
    await settle(third.service);
    expect(notes.filter((note) => note.text === ONLINE_NOTICE)).toHaveLength(1);
  });

  it("stops fetching transports on stopInbound, bounded, and reports each outcome", async () => {
    const stops: string[] = [];
    let mode: "ok" | "hang" = "ok";
    const stoppable: ChannelTransportFactory = (options) => {
      receive = options.onMessage;
      return {
        start: async () => undefined,
        stop: async () => undefined,
        status: () => ({ state: "online" }),
        stopInbound: () => {
          stops.push(mode);
          return mode === "ok" ? Promise.resolve() : new Promise<void>(() => undefined);
        },
      };
    };
    const diagnostics: string[] = [];
    const service = createChannelAgentService({
      directory,
      execution,
      transportFactory: stoppable,
      restartPollMs: 5,
      onDiagnostic: (code) => diagnostics.push(code),
    });
    services.push(service);
    await service.start();
    await service.configure(config, admission);
    service.beginDrain();
    await service.stopInbound(1_000);
    expect(stops).toEqual(["ok"]);
    expect(diagnostics).toContain("CHANNEL_INBOUND_STOPPED");
    mode = "hang";
    await service.stopInbound(20);
    expect(diagnostics).toContain("CHANNEL_INBOUND_STOP_TIMEOUT");
  });

  it("says nothing after a start that was not a planned restart", async () => {
    const first = build();
    await first.service.start();
    await first.service.configure(config, admission);
    await first.service.dispose();
    const second = build();
    await second.service.start();
    await settle(second.service);
    expect(notes).toEqual([]);
  });

  async function interruptedTurn() {
    let release: () => void = () => undefined;
    execution.run = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "completed" as const, text: "late" });
        }),
    );
    const first = build();
    await first.service.start();
    await first.service.configure(config, admission);
    await receive(delivery("long job please"));
    for (let i = 0; i < 20 && !vi.mocked(execution.run).mock.calls.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    first.service.beginDrain();
    await first.service.interruptActive();
    await first.service.dispose();
    release();
    execution.run = vi.fn(async () => ({ status: "completed" as const, text: "Resumed answer" }));
  }

  it("resumes a turn a restart cut short, without a new user message", async () => {
    await interruptedTurn();
    const second = build();
    await second.service.start();
    await settle(second.service);
    expect(execution.run).toHaveBeenCalledOnce();
    const input = vi.mocked(execution.run).mock.calls[0]![1];
    expect(input.text).toContain(RESUME_RECOVERY_NOTE);
    expect(input.text).toContain("long job please");
    expect(second.diagnostics).toContain("CHANNEL_TURN_AUTO_RESUMED");
    expect(notes.some((note) => note.text === "Resumed answer")).toBe(true);
  });

  it("does not resume or announce when the restart-loop guard trips, and the next message still carries the note", async () => {
    await interruptedTurn();
    const guard = createRestartLoopGuard({
      file: path.join(directory, "restart-loop.json"),
      maxRestarts: 1,
    });
    const second = build({ restartLoopGuard: guard });
    await second.service.start();
    await settle(second.service);
    expect(execution.run).not.toHaveBeenCalled();
    expect(second.diagnostics).toContain("CHANNEL_RESTART_LOOP_GUARDED");
    expect(notes).toEqual([]);
    await receive(delivery("are you there"));
    await settle(second.service);
    expect(vi.mocked(execution.run).mock.calls[0]![1].text).toContain(RESUME_RECOVERY_NOTE);
  });

  it("falls back to the refusal notice when the platform cannot notify", async () => {
    const bare: ChannelTransportFactory = (options) => {
      receive = options.onMessage;
      return {
        start: async () => undefined,
        stop: async () => undefined,
        status: () => ({ state: "online" }),
      };
    };
    const diagnostics: string[] = [];
    const service = createChannelAgentService({
      directory,
      execution,
      transportFactory: bare,
      onDiagnostic: (code) => diagnostics.push(code),
    });
    services.push(service);
    await service.start();
    await service.configure(config, admission);
    service.beginDrain();
    const early = delivery();
    await receive(early);
    expect(early.reply).toHaveBeenCalledWith(
      expect.stringContaining("Send this again"),
      expect.any(AbortSignal),
    );
    expect(diagnostics).not.toContain("CHANNEL_MESSAGE_HELD");
  });
});
