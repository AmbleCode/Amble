import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ features: { agentMessageQueue: true } as object }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: { host: { serverInfo: { features: state.features } } } }),
  },
}));
const enqueue = vi.hoisted(() => vi.fn(async (_input: unknown) => {}));
vi.mock("@/composer/actions", () => ({ enqueueComposerAgentMessage: enqueue }));
vi.mock("@/types/stream", () => ({ generateMessageId: () => "msg-1" }));

import { queueFromComposer } from "./enqueue";
import { readHeld, releaseHeldHost } from "./hold";

const target = { serverId: "host", agentId: "agent" };
const base = {
  serverId: "host",
  agentId: "agent",
  text: "  next step  ",
  attachments: [],
  client: {} as never,
  isOnline: () => true,
};

afterEach(() => {
  releaseHeldHost("host");
  enqueue.mockReset();
  enqueue.mockImplementation(async () => {});
  state.features = { agentMessageQueue: true };
});

describe("queueFromComposer", () => {
  it("queues on a host that can keep the message", async () => {
    expect(await queueFromComposer(base)).toBe("host");
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ messageId: "msg-1" }));
    expect(readHeld(target)).toEqual([]);
  });

  it("sends an edited message back to where it was", async () => {
    await queueFromComposer({ ...base, edit: { insertBeforeId: "next" } });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        queuedMessage: expect.objectContaining({ insertBeforeId: "next" }),
      }),
    );
  });

  it.each([
    ["the app is offline", { isOnline: () => false }],
    ["there is no connection", { client: null }],
    ["the message is in Manager mode", { taskMode: "manager" as const }],
  ])("keeps it on this device when %s", async (_name, patch) => {
    expect(await queueFromComposer({ ...base, ...patch })).toBe("device");
    expect(readHeld(target)).toMatchObject([{ id: "msg-1", text: "next step" }]);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("keeps it on this device for a host without a queue", async () => {
    state.features = {};
    expect(await queueFromComposer(base)).toBe("device");
    expect(readHeld(target)).toHaveLength(1);
  });

  it("holds the message when the connection drops under the send", async () => {
    let online = true;
    enqueue.mockImplementation(async () => {
      online = false;
      throw new Error("disconnected");
    });
    expect(await queueFromComposer({ ...base, isOnline: () => online })).toBe("device");
    expect(readHeld(target)).toHaveLength(1);
  });

  it("surfaces a refusal from a reachable host", async () => {
    enqueue.mockImplementation(async () => {
      throw new Error("Agent not found");
    });
    await expect(queueFromComposer(base)).rejects.toThrow("Agent not found");
    expect(readHeld(target)).toEqual([]);
  });

  it("keeps nothing for an empty message", async () => {
    expect(await queueFromComposer({ ...base, text: "  " })).toBe("nothing");
  });
});
