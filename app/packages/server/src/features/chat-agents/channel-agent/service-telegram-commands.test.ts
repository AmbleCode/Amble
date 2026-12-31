import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import {
  NEW_CONVERSATION_BUSY,
  NEW_CONVERSATION_NOTICE,
  STOPPED_NOTICE,
  createChannelAgentService,
} from "./service.js";
import type { ChannelDelivery, ChannelExecution, ChannelTransportFactory } from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const connection: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["12345"],
  allowedChannelIds: ["12345"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
};
let directory: string;
let service: ReturnType<typeof createChannelAgentService>;
let execution: ChannelExecution;
let receive: (delivery: ChannelDelivery) => Promise<void>;
beforeEach(async () => {
  directory = createTempDirSync("amble-telegram-commands-", { cleanup: "manual" });
  const factory: ChannelTransportFactory = (options) => {
    receive = options.onMessage;
    return {
      start: async () => undefined,
      stop: async () => undefined,
      status: () => ({ state: "online" }),
    };
  };
  execution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => ({ status: "completed" as const, text: "Answer" })),
    cancel: vi.fn(async () => undefined),
  };
  service = createChannelAgentService({ directory, execution, transportFactory: factory });
  await service.start();
  await service.configure(connection, { assertCurrent: () => undefined });
});
afterEach(async () => {
  await service.dispose();
  removeTempDirSync(directory);
});

let sequence = 0;
function delivery(text: string, patch: Partial<ChannelDelivery> = {}) {
  sequence += 1;
  return {
    message: {
      eventId: `event-${sequence}`,
      platform: "telegram" as const,
      workspaceId: "12345",
      channelId: "12345",
      threadId: "telegram:12345",
      userId: "12345",
      text,
      occurredAt: new Date().toISOString(),
      chatKind: "dm" as const,
    },
    reply: vi.fn(async () => undefined),
    ...patch,
  };
}
const answered = async (event: ReturnType<typeof delivery>, text: string) =>
  vi.waitFor(() => expect(event.reply).toHaveBeenCalledWith(text, expect.any(AbortSignal)));

it("starts a new conversation and reports status without running the agent", async () => {
  const first = delivery("hello");
  await receive(first);
  await answered(first, "Answer");

  const status = delivery("/status");
  await receive(status);
  await answered(
    status,
    "Amble is connected.\nMode: General chat\nAgent: claude\nConversation: started\nNow: idle",
  );

  const reset = delivery("/new@amble_bot");
  await receive(reset);
  await answered(reset, NEW_CONVERSATION_NOTICE);
  expect(execution.run).toHaveBeenCalledOnce();

  const next = delivery("again");
  await receive(next);
  await answered(next, "Answer");
  const keys = vi.mocked(execution.create).mock.calls.map((call) => call[2]);
  expect(keys[1]).toBe(`${keys[0]}:1`);
});

it("refuses /new while working, and Stop cancels that turn", async () => {
  vi.mocked(execution.run).mockImplementation(
    (_connection, _message, _conversation, signal) =>
      new Promise((resolve) =>
        signal.addEventListener("abort", () => resolve({ status: "canceled", text: "" })),
      ),
  );
  let stop: (() => Promise<void>) | undefined;
  const end = vi.fn(async () => undefined);
  const running = delivery("work", {
    progress: (value) => {
      stop = value;
      return { update: () => undefined, end };
    },
  });
  await receive(running);
  await vi.waitFor(() => expect(execution.run).toHaveBeenCalledOnce());

  const reset = delivery("/new");
  await receive(reset);
  await answered(reset, NEW_CONVERSATION_BUSY);

  await stop!();
  await vi.waitFor(() => expect(end).toHaveBeenCalledWith(STOPPED_NOTICE));
  expect(execution.cancel).toHaveBeenCalled();
  expect(running.reply).not.toHaveBeenCalled();
});

it("streams only redacted, complete words", async () => {
  const seen: string[] = [];
  vi.mocked(execution.run).mockImplementation(
    async (_c, _m, _v, _s, _a, _i, onText?: (text: string) => void) => {
      onText!("key sk-abc123 and ghp_part");
      return { status: "completed", text: "done" };
    },
  );
  const event = delivery("go", {
    progress: () => ({
      update: (render) => seen.push(render()),
      end: async () => undefined,
    }),
  });
  await receive(event);
  await answered(event, "done");
  expect(seen).toEqual(["key [redacted] and "]);
});
