import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import {
  DRAIN_NOTICE,
  INTERRUPTED_NOTICE,
  RESUME_RECOVERY_NOTE,
  createChannelAgentService,
} from "./service.js";
import { drainChatAgents } from "../../conversations/chat-drain/index.js";
import type { ChannelDelivery, ChannelExecution, ChannelTransportFactory } from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const storage = vi.hoisted(() => ({ fail: false }));
vi.mock("../../../server/private-files.js", async (original) => {
  const actual = await original<typeof import("../../../server/private-files.js")>();
  return {
    ...actual,
    writePrivateFileAtomicSync: (...args: Parameters<typeof actual.writePrivateFileAtomicSync>) => {
      if (storage.fail) throw new Error("C:/fixture/private-home/secret");
      return actual.writePrivateFileAtomicSync(...args);
    },
  };
});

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
function delivery(
  eventId = "event-1",
  patch: Partial<ChannelDelivery["message"]> = {},
): ChannelDelivery {
  return {
    message: {
      eventId,
      platform: "telegram",
      workspaceId: "group-1",
      channelId: "channel-1",
      threadId: "thread-1",
      userId: "user-1",
      text: "Hello",
      occurredAt: new Date().toISOString(),
      ...patch,
    },
    reply: vi.fn(async () => undefined),
  };
}
let directory: string,
  execution: ChannelExecution,
  service: ReturnType<typeof createChannelAgentService>;
let receive: (value: ChannelDelivery) => Promise<void>;
let stop: ReturnType<typeof vi.fn>;
const factory: ChannelTransportFactory = (options) => {
  receive = options.onMessage;
  return {
    start: async () => undefined,
    stop: async () => {
      stop();
    },
    status: () => ({ state: "online" }),
  };
};
beforeEach(async () => {
  directory = createTempDirSync("amble-channel-", { cleanup: "manual" });
  stop = vi.fn();
  execution = {
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent-1", workspaceId: "workspace-1" })),
    run: vi.fn(async () => ({ status: "completed", text: "Answer" })),
    cancel: vi.fn(async () => undefined),
  };
  service = createChannelAgentService({ directory, execution, transportFactory: factory });
  await service.start();
  await service.configure(config, management);
});
afterEach(async () => {
  storage.fail = false;
  await service.dispose();
  removeTempDirSync(directory);
});
describe("durable channel host admission", () => {
  it("rolls back failed credential/grant writes and returns a redacted diagnostic", async () => {
    storage.fail = true;
    await expect(
      service.configure({ ...config, allowedUserIds: ["user-2"] }, management),
    ).rejects.toThrow("CHANNEL_STATE_WRITE_FAILED");
    expect((await service.list())[0]!.allowedUserIds).toEqual(["user-1"]);
    expect(stop).not.toHaveBeenCalled();
    storage.fail = false;
    const event = delivery();
    await receive(event);
    await service.idle();
    expect(event.reply).toHaveBeenCalled();
  });
  it("projects only redacted connection status and sends the exact reply", async () => {
    expect(JSON.stringify(await service.list())).not.toContain("secret-value");
    const event = delivery();
    await receive(event);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
    expect(event.reply).toHaveBeenCalledWith("Answer", expect.any(AbortSignal));
  });
  it.each([
    { userId: "another" },
    { channelId: "another" },
    { platform: "discord" as const },
    { occurredAt: new Date(0).toISOString() },
  ])("denies wrong actor/channel/platform and expired input %#", async (patch) => {
    const event = delivery("denied", patch);
    await receive(event);
    await service.idle();
    expect(execution.create).not.toHaveBeenCalled();
    expect(event.reply).not.toHaveBeenCalled();
  });
  it("denies replay after a restart while preserving the original private conversation", async () => {
    await receive(delivery());
    await service.idle();
    await service.dispose();
    service = createChannelAgentService({ directory, execution, transportFactory: factory });
    await service.start();
    const replay = delivery();
    await receive(replay);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
    expect(replay.reply).not.toHaveBeenCalled();
    await receive(delivery("event-2"));
    await service.idle();
    expect(execution.create).toHaveBeenCalledOnce();
    expect(execution.run).toHaveBeenCalledTimes(2);
  });
  it("deduplicates simultaneous admission after an asynchronous authorization", async () => {
    const first = delivery(),
      duplicate = delivery();
    await Promise.all([receive(first), receive(duplicate)]);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
  });
  it("serializes follow-ups in the same private conversation", async () => {
    let finish!: () => void, entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.mocked(execution.run).mockImplementationOnce(async () => {
      entered();
      await held;
      return { status: "completed", text: "First" };
    });
    await receive(delivery());
    await started;
    await receive(delivery("event-2"));
    expect(execution.run).toHaveBeenCalledOnce();
    finish();
    await service.idle();
    expect(execution.run).toHaveBeenCalledTimes(2);
  });
  it("revokes input and output before waiting for a held provider turn", async () => {
    let finish!: () => void, entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.mocked(execution.run).mockImplementation(async () => {
      entered();
      await held;
      return { status: "completed", text: "Late secret" };
    });
    const event = delivery();
    await receive(event);
    await started;
    await service.remove(config.connectionId, management);
    expect(execution.cancel).toHaveBeenCalledWith(
      { agentId: "agent-1", workspaceId: "workspace-1" },
      "event-1",
    );
    finish();
    await service.idle();
    expect(event.reply).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(readFileSync(path.join(directory, "connections.json"), "utf8")).not.toContain(
      "secret-value",
    );
  });
  it("never replays an uncertain provider outcome", async () => {
    vi.mocked(execution.run).mockRejectedValue(new Error("Provider outcome unknown"));
    await receive(delivery());
    await service.idle();
    await receive(delivery());
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
    expect(
      Object.values(
        JSON.parse(readFileSync(path.join(directory, "connections.json"), "utf8")).receipts,
      )[0],
    ).toMatchObject({ phase: "unknown" });
  });
  it("refuses two local listeners for the same bot", async () => {
    await expect(
      service.configure({ ...config, connectionId: "duplicate" }, management),
    ).rejects.toThrow("CHANNEL_BOT_ALREADY_CONNECTED");
  });
  it("keeps duplicate protection across reviewed grant replacement", async () => {
    await receive(delivery());
    await service.idle();
    await service.configure({ ...config, allowedUserIds: ["user-1", "user-2"] }, management);
    const replay = delivery();
    await receive(replay);
    await service.idle();
    expect(execution.run).toHaveBeenCalledOnce();
    expect(replay.reply).not.toHaveBeenCalled();
  });
  it("keeps host startup and management responsive while a provider starts", async () => {
    await service.dispose();
    let finish!: () => void;
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    service = createChannelAgentService({
      directory,
      execution,
      transportFactory: () => ({
        start: () => held,
        stop: async () => undefined,
        status: () => ({ state: "starting" }),
      }),
    });
    await service.start();
    expect((await service.list())[0]!.state).toBe("starting");
    await service.remove(config.connectionId, management);
    finish();
    expect(await service.list()).toEqual([]);
  });
  it("keeps each approved sender in a different private Amble conversation", async () => {
    await service.configure({ ...config, allowedUserIds: ["user-1", "user-2"] }, management);
    await receive(delivery());
    await receive(delivery("event-2", { userId: "user-2" }));
    await service.idle();
    expect(execution.create).toHaveBeenCalledTimes(2);
    expect(vi.mocked(execution.create).mock.calls[0]![2]).not.toBe(
      vi.mocked(execution.create).mock.calls[1]![2],
    );
  });
  it("rechecks project authority before output", async () => {
    let allowed = true;
    vi.mocked(execution.authorize).mockImplementation(async () => allowed);
    vi.mocked(execution.run).mockImplementation(async () => {
      allowed = false;
      return { status: "completed", text: "Late data" };
    });
    const event = delivery();
    await receive(event);
    await service.idle();
    expect(event.reply).not.toHaveBeenCalled();
  });
});

describe("sender authority over a busy conversation ", () => {
  it("lets an ungranted sender neither stop nor disturb a running turn", async () => {
    let release!: () => void;
    vi.mocked(execution.run).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "completed", text: "Answer" });
        }),
    );
    await receive(delivery("owner-turn"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    for (const patch of [{ userId: "stranger" }, { channelId: "elsewhere" }]) {
      const stopMessage = delivery(`stop-${patch.userId ?? patch.channelId}`, {
        ...patch,
        text: "/stop",
      });
      await receive(stopMessage);
      expect(stopMessage.reply).not.toHaveBeenCalled();
    }
    expect(execution.cancel).not.toHaveBeenCalled();
    release();
    await service.idle();
  });
  it("lets the granted sender stop their own running turn", async () => {
    let release!: () => void;
    vi.mocked(execution.run).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "canceled", text: "" });
        }),
    );
    await receive(delivery("owner-turn"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    await receive(delivery("owner-stop", { text: "/stop" }));
    expect(execution.cancel).toHaveBeenCalledOnce();
    release();
    await service.idle();
  });
});

describe("restart drain ", () => {
  it("answers new input with a notice, commits nothing, and still honors stop", async () => {
    let release!: () => void;
    vi.mocked(execution.run).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "completed", text: "Answer" });
        }),
    );
    await receive(delivery("busy"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    service.beginDrain();
    const refused = delivery("late");
    await receive(refused);
    expect(refused.reply).toHaveBeenCalledWith(DRAIN_NOTICE, expect.any(AbortSignal));
    const again = delivery("late-2");
    await receive(again);
    expect(again.reply).not.toHaveBeenCalled();
    expect(execution.create).toHaveBeenCalledOnce();
    expect(service.activeWork()).toEqual({ turns: 1, running: 1 });
    await receive(delivery("stop-while-draining", { text: "stop" }));
    expect(execution.cancel).toHaveBeenCalledOnce();
    release();
    await service.idle();
    expect(readFileSync(path.join(directory, "connections.json"), "utf8")).not.toContain("late");
  });
  it("does not notice an ungranted sender while draining", async () => {
    service.beginDrain();
    const stranger = delivery("x", { userId: "stranger" });
    await receive(stranger);
    expect(stranger.reply).not.toHaveBeenCalled();
  });
  it("waits for admitted work without interrupting it and warns while waiting", async () => {
    let release!: () => void;
    vi.mocked(execution.run).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "completed", text: "Answer" });
        }),
    );
    await receive(delivery("busy"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    const warned = vi.fn();
    const waiting = service.waitForIdle({ warnEveryMs: 1, pollMs: 5, onWaiting: warned });
    await vi.waitFor(() => expect(warned).toHaveBeenCalled());
    expect(execution.cancel).not.toHaveBeenCalled();
    release();
    await expect(waiting).resolves.toBe(true);
    const aborted = new AbortController();
    aborted.abort();
    await receive(delivery("second"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalledTimes(2));
    await expect(service.waitForIdle({ signal: aborted.signal, pollMs: 5 })).resolves.toBe(false);
    release();
    await service.idle();
  });
});

describe("host stop drain ", () => {
  const quiet = { info: vi.fn(), warn: vi.fn() };
  /** A provider run that ends only when its signal aborts, like a turn cut by the stop. */
  function hangUntilAborted() {
    vi.mocked(execution.run).mockImplementation(
      (_c, _m, _conv, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
  }
  it("cuts a turn that outlives the timeout short, tells its chat, and starts nothing queued", async () => {
    hangUntilAborted();
    const first = delivery("first");
    const queued = delivery("queued");
    await receive(first);
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    await receive(queued);
    const result = await drainChatAgents(
      { "channel-agent": service },
      { timeoutMs: 60, graceMs: 2_000, pollMs: 10, log: quiet },
    );
    expect(result.clean).toBe(false);
    expect(result.interrupted["channel-agent"]).toBe(2);
    expect(result.stillBusy).toEqual([]);
    expect(execution.cancel).toHaveBeenCalledOnce();
    expect(first.reply).toHaveBeenCalledWith(INTERRUPTED_NOTICE, expect.any(AbortSignal));
    expect(queued.reply).toHaveBeenCalledWith(INTERRUPTED_NOTICE, expect.any(AbortSignal));
    expect(execution.run).toHaveBeenCalledOnce();
    expect(service.activeWork()).toEqual({ turns: 0, running: 0 });
  });
  it("finishes without interrupting anything when the turn ends inside the timeout", async () => {
    let release!: () => void;
    vi.mocked(execution.run).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: "completed", text: "Answer" });
        }),
    );
    const busy = delivery("busy");
    await receive(busy);
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    const draining = drainChatAgents(
      { "channel-agent": service },
      { timeoutMs: 5_000, pollMs: 10, log: quiet },
    );
    setTimeout(release, 40);
    await expect(draining).resolves.toEqual({ clean: true, interrupted: {}, stillBusy: [] });
    expect(execution.cancel).not.toHaveBeenCalled();
    expect(busy.reply).toHaveBeenCalledWith("Answer", expect.any(AbortSignal));
  });
  it("honors /stop while the host waits, so the wait ends clean with no interrupted notice", async () => {
    hangUntilAborted();
    const busy = delivery("busy");
    await receive(busy);
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    const draining = drainChatAgents(
      { "channel-agent": service },
      { timeoutMs: 5_000, pollMs: 10, log: quiet },
    );
    await receive(delivery("stop-it", { text: "/stop" }));
    await expect(draining).resolves.toEqual({ clean: true, interrupted: {}, stillBusy: [] });
    expect(execution.cancel).toHaveBeenCalledOnce();
    expect(busy.reply).not.toHaveBeenCalledWith(INTERRUPTED_NOTICE, expect.anything());
  });
});

describe("resume-pending after a restart ", () => {
  const quiet = { info: vi.fn(), warn: vi.fn() };
  async function cutShortThenRestart() {
    vi.mocked(execution.run).mockImplementationOnce(
      (_c, _m, _conv, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    await receive(delivery("first"));
    await vi.waitFor(() => expect(execution.run).toHaveBeenCalled());
    await drainChatAgents(
      { "channel-agent": service },
      { timeoutMs: 20, graceMs: 2_000, pollMs: 10, log: quiet },
    );
    await service.dispose();
    service = createChannelAgentService({ directory, execution, transportFactory: factory });
    await service.start();
  }
  it("gives the next message in the thread one recovery note, then none", async () => {
    await cutShortThenRestart();
    await receive(delivery("second", { text: "carry on" }));
    await service.idle();
    const sent = vi.mocked(execution.run).mock.calls.at(-1)![1].text;
    expect(sent).toBe(`${RESUME_RECOVERY_NOTE}

carry on`);
    await receive(delivery("third", { text: "thanks" }));
    await service.idle();
    expect(vi.mocked(execution.run).mock.calls.at(-1)![1].text).toBe("thanks");
  });
  it("gives no note to a turn that finished normally", async () => {
    await receive(delivery("done"));
    await service.idle();
    await service.dispose();
    service = createChannelAgentService({ directory, execution, transportFactory: factory });
    await service.start();
    await receive(delivery("next", { text: "again" }));
    await service.idle();
    expect(vi.mocked(execution.run).mock.calls.at(-1)![1].text).toBe("again");
  });
});
