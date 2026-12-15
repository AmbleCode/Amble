import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  createAgentMessageDelivery,
  createMemoryAgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";

test("an edited message goes back where it was, or to the end once that row left", async () => {
  const home = await mkdtemp(join(tmpdir(), "queue-edit-place-"));
  const delivery = createAgentMessageDelivery({
    store: createMemoryAgentMessageQueueStore(),
    paseoHome: home,
    isRunning: () => true,
    recipientStatus: async () => ({ status: "active" }),
    subscribe: () => () => {},
    dispatch: async () => "turn_started",
    onError: (error) => {
      throw error;
    },
  });
  const add = (messageId: string, insertBeforeId?: string) =>
    delivery.enqueue({
      recipientId: "agent",
      messageId,
      source: null,
      text: messageId,
      ...(insertBeforeId ? { insertBeforeId } : {}),
    });
  const order = async () => (await delivery.list("agent")).items.map((item) => item.id);
  try {
    await delivery.start();
    await add("one");
    await add("two");
    await add("three");
    await delivery.withdraw("agent", "two");
    await add("two-edited", "three");
    expect(await order()).toEqual(["one", "two-edited", "three"]);
    await add("late", "already-sent");
    expect(await order()).toEqual(["one", "two-edited", "three", "late"]);
  } finally {
    await delivery.close();
    await rm(home, { recursive: true, force: true });
  }
});
