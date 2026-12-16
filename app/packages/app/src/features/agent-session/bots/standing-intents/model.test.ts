import { describe, expect, test, vi } from "vitest";
import type { BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import { createStandingIntentsModel, isLiveIntent } from "./model";

type Intent = Extract<BotKnowledgeResult, { type: "standing-intents" }>["intents"][number];
const intent = (id: string, status: Intent["status"] = "armed"): Intent => ({
  id,
  description: "Confirm the rollback owner",
  triggerKeywords: ["launch checklist"],
  scope: "channel",
  senderScope: "sender",
  status,
  expiresAt: 2_000_000_000_000,
  maxFires: 3,
  fireCount: 0,
  cooldownSeconds: 86_400,
  lastFiredAt: null,
  createdAt: 1_700_000_000_000,
  botId: "b1",
});
const list = (intents: Intent[]): BotKnowledgeResult => ({ type: "standing-intents", intents });

function setup(handler: (request: unknown) => Promise<BotKnowledgeResult>) {
  const request = vi.fn(handler);
  let current = true;
  const model = createStandingIntentsModel({
    request: request as never,
    isCurrent: () => current,
  });
  return { model, request, drop: () => (current = false) };
}

describe("standing intents model", () => {
  test("loads the owner's list", async () => {
    const h = setup(async () => list([intent("a")]));
    expect(h.model.getSnapshot().status).toBe("loading");
    await h.model.load();
    expect(h.request).toHaveBeenCalledWith({ action: "intent_list" });
    expect(h.model.getSnapshot()).toMatchObject({ status: "ready", failed: false, busy: false });
    expect(h.model.getSnapshot().intents).toHaveLength(1);
  });

  test.each([
    ["BOT_KNOWLEDGE_DENIED", "denied"],
    ["BOT_KNOWLEDGE_UNAVAILABLE", "error"],
    ["Unknown action", "error"],
  ] as const)("a first read that fails with %s is the %s state", async (code, status) => {
    const h = setup(async () => {
      throw new Error(code);
    });
    await h.model.load();
    expect(h.model.getSnapshot().status).toBe(status);
    expect(h.model.getSnapshot().intents).toEqual([]);
  });

  test("an answer that is not an intents list is an error, not an empty list", async () => {
    const h = setup(async () => ({ type: "context", text: "x" }));
    await h.model.load();
    expect(h.model.getSnapshot().status).toBe("error");
  });

  test("cancel sends the id and shows the host's new list", async () => {
    let calls = 0;
    const h = setup(async () => list(++calls === 1 ? [intent("a")] : [intent("a", "cancelled")]));
    await h.model.load();
    await h.model.cancel({ id: "a" });
    expect(h.request).toHaveBeenLastCalledWith({ action: "intent_cancel", intentId: "a" });
    expect(h.model.getSnapshot().intents[0]!.status).toBe("cancelled");
  });

  test("a failed cancel keeps the list and says so", async () => {
    let calls = 0;
    const h = setup(async () => {
      if (++calls === 1) return list([intent("a")]);
      throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    });
    await h.model.load();
    expect(await h.model.cancel({ id: "a" })).toBe(false);
    expect(h.model.getSnapshot()).toMatchObject({ status: "ready", failed: true });
    expect(h.model.getSnapshot().intents).toHaveLength(1);
  });

  test("an answer after the host changed is dropped", async () => {
    const h = setup(async () => list([intent("a")]));
    const pending = h.model.load();
    h.drop();
    await pending;
    expect(h.model.getSnapshot().intents).toEqual([]);
  });

  test("only armed, fired and pending intents count as live", () => {
    expect(["pending", "armed", "fired"].every((status) => isLiveIntent({ status } as never))).toBe(
      true,
    );
    expect(
      ["done", "cancelled", "expired"].some((status) => isLiveIntent({ status } as never)),
    ).toBe(false);
  });
});
