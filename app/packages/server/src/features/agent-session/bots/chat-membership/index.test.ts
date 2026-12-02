import { describe, expect, it } from "vitest";
import { createBotChatCheck, createDeferredBotChatCheck, type BotChatRecords } from "./index.js";

const none: BotChatRecords = {
  enrolledDotId: async () => null,
  isBotAgent: async () => false,
  assignedChats: async () => [{ agentId: "someone-else" }],
  managedConnections: async () => false,
  pageBound: async () => false,
  coordinator: async () => null,
};

const records: Array<[string, Partial<BotChatRecords>]> = [
  ["runtime enrollment", { enrolledDotId: async () => "dot" }],
  ["the runtime's Bot conversations", { isBotAgent: async () => true }],
  ["the saved Bots document", { assignedChats: async () => [{ agentId: "chat" }] }],
  ["a Bot connections reservation", { managedConnections: async () => true }],
  ["a Spaces page binding", { pageBound: async () => true }],
  ["a project room Coordinator", { coordinator: async () => ({ dotId: "dot" }) }],
];

const unreadable = async (): Promise<never> => {
  throw new Error("unreadable");
};

describe("a Bot's chat", () => {
  it("is none of these for an ordinary chat", async () => {
    await expect(createBotChatCheck(none)("chat")).resolves.toBe(false);
  });

  it.each(records)("is known by %s", async (_name, record) => {
    await expect(createBotChatCheck({ ...none, ...record })("chat")).resolves.toBe(true);
  });

  it.each(Object.keys(none))("is not answered when %s cannot be read", async (name) => {
    await expect(createBotChatCheck({ ...none, [name]: unreadable })("chat")).rejects.toThrow(
      "unreadable",
    );
  });

  it("is asked only once Bots can answer", async () => {
    const deferred = createDeferredBotChatCheck();
    let answer: boolean | undefined;
    const asked = deferred.check("chat").then((value) => (answer = value));
    await new Promise((resolve) => setImmediate(resolve));
    expect(answer).toBeUndefined();
    deferred.bind(async () => true);
    await asked;
    expect(answer).toBe(true);
  });
});
