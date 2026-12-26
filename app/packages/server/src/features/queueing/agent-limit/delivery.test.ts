// The agent limit over the real message queue: what waits, what goes, and what survives.
import { describe, expect, it } from "vitest";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
  type AgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";
import { createAgentStartGate } from "./gate.js";
import { createInitialPromptHold } from "./initial-prompt.js";

function setup(
  options: { limit?: number; store?: AgentMessageQueueStore } = {},
  running = new Set<string>(["busy"]),
) {
  const jobs = new Set<() => void>();
  const sent: string[] = [];
  const parents = new Map<string, string>();
  let limit = options.limit ?? 1;
  const store = options.store ?? createMemoryAgentMessageQueueStore();
  const gate = createAgentStartGate({
    limit: () => limit,
    agents: () =>
      [...new Set([...running, ...parents.keys()])].map((id) => ({
        id,
        parentId: parents.get(id) ?? null,
        running: running.has(id),
        waitingOnPerson: false,
      })),
  });
  const delivery = createAgentMessageDelivery({
    startGate: gate,
    store,
    isRunning: (id) => running.has(id),
    schedule: (_delay, callback) => {
      jobs.add(callback);
      return () => jobs.delete(callback);
    },
    dispatch: async (batch) => {
      sent.push(`${batch.recipientId}:${batch.messageIds.join(",")}`);
      return "turn_started";
    },
    onError: (error) => {
      throw error;
    },
  });
  /** Fire every due poll and let the queue operations it starts finish. */
  async function tick() {
    for (let round = 0; round < 4; round++) {
      const due = [...jobs];
      jobs.clear();
      for (const job of due) job();
      for (let turn = 0; turn < 30; turn++) await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  const queue = (recipientId: string, id: string) =>
    delivery.enqueue({ recipientId, messageId: id, text: id, activeTurnBehavior: "queue" });
  return {
    delivery,
    store,
    sent,
    running,
    parents,
    tick,
    queue,
    setLimit: (next: number) => {
      limit = next;
    },
  };
}

describe("agent limit and the message queue", () => {
  it("holds an idle chat's message and reports that it is waiting", async () => {
    const t = setup();
    await t.queue("chat", "hello");
    await t.tick();
    expect(t.sent).toEqual([]);
    expect(await t.delivery.list("chat")).toMatchObject({
      held: false,
      waiting: true,
      items: [{ id: "hello", state: "queued" }],
    });
  });

  it("sends it once a running turn ends", async () => {
    const t = setup();
    await t.queue("chat", "hello");
    await t.tick();
    t.running.delete("busy");
    await t.tick();
    expect(t.sent).toEqual(["chat:hello"]);
  });

  it("Run now sends it past the limit", async () => {
    const t = setup();
    await t.queue("chat", "hello");
    await t.tick();
    expect(await t.delivery.promote("chat", "hello", "interrupt")).toMatchObject({
      status: "promoted",
    });
    await t.tick();
    expect(t.sent).toEqual(["chat:hello"]);
  });

  it("turning the limit off releases what was waiting", async () => {
    const t = setup();
    await t.queue("chat", "hello");
    await t.tick();
    t.setLimit(0);
    await t.tick();
    expect(t.sent).toEqual(["chat:hello"]);
  });

  it("holds nothing when the limit is off", async () => {
    const t = setup({ limit: 0 });
    await t.queue("chat", "hello");
    await t.tick();
    expect(t.sent).toEqual(["chat:hello"]);
  });

  it("does not hold a command", async () => {
    const t = setup();
    expect(t.delivery.mustWaitForSlot("chat", "/compact")).toBe(false);
    expect(t.delivery.mustWaitForSlot("chat", "fix the build")).toBe(true);
  });

  it("does not hold a message for a chat that is already running", async () => {
    const t = setup();
    expect(t.delivery.mustWaitForSlot("busy", "one more thing")).toBe(false);
  });

  it("queues an agent's direct prompt to an idle chat instead of starting it", async () => {
    const t = setup();
    let started = false;
    const result = await t.delivery.sendDirect(
      {
        recipientId: "chat",
        prompt: "review this",
        messageId: "from-agent",
        source: { kind: "agent-message", agentId: "idle-sender" },
        activeTurnBehavior: "interrupt",
      },
      async () => {
        started = true;
        return { disposition: "steered" as const };
      },
    );
    expect(result).toMatchObject({
      disposition: "queued",
      receipt: { messageId: "from-agent", activeTurnBehavior: "queue" },
    });
    expect(started).toBe(false);
  });

  it("starts a running parent's message to its child at once", async () => {
    const t = setup();
    let started = false;
    await t.delivery.sendDirect(
      {
        recipientId: "child",
        prompt: "do the tests",
        source: { kind: "agent-message", agentId: "busy" },
      },
      async () => {
        started = true;
        return { disposition: "steered" as const };
      },
    );
    expect(started).toBe(true);
  });

  it("keeps a waiting message across a restart", async () => {
    const first = setup();
    await first.queue("chat", "hello");
    await first.tick();
    await first.delivery.close();
    const second = setup({ store: first.store });
    await second.delivery.start();
    await second.tick();
    expect(second.sent).toEqual([]);
    second.running.delete("busy");
    await second.tick();
    expect(second.sent).toEqual(["chat:hello"]);
  });

  it("a withdrawn message stops waiting", async () => {
    const t = setup();
    await t.queue("chat", "hello");
    await t.tick();
    await t.delivery.withdraw("chat", "hello");
    t.running.delete("busy");
    await t.tick();
    expect(t.sent).toEqual([]);
    expect(await t.delivery.list("chat")).toEqual({ held: false, items: [] });
  });
});

describe("a new chat's first prompt", () => {
  it("waits in its queue at the limit", async () => {
    const t = setup();
    const hold = createInitialPromptHold(t.delivery);
    await expect(
      hold({ agentId: "new", prompt: "start here", runOptions: { clientMessageId: "first" } }),
    ).resolves.toBe(true);
    await t.tick();
    expect(t.sent).toEqual([]);
    t.running.delete("busy");
    await t.tick();
    expect(t.sent).toEqual(["new:first"]);
  });

  it("starts at once for the subagent of a running chat", async () => {
    const t = setup();
    t.parents.set("new", "busy");
    const hold = createInitialPromptHold(t.delivery);
    await expect(hold({ agentId: "new", prompt: "start here" })).resolves.toBe(false);
  });

  it.each([
    ["an output schema", { outputSchema: { type: "object" } }],
    ["a task mode", { taskMode: "multitask" as const }],
    ["a restricted sender", { routingEntryBlocked: true }],
    ["a live admission check", { assertAdmissionCurrent: async () => undefined }],
  ])("is not queued when it carries %s", async (_name, runOptions) => {
    const t = setup();
    const hold = createInitialPromptHold(t.delivery);
    await expect(hold({ agentId: "new", prompt: "start here", runOptions })).resolves.toBe(false);
    expect((await t.delivery.list("new")).items).toEqual([]);
  });
});
