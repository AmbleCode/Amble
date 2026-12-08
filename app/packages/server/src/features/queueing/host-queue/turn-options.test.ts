import { describe, expect, it, vi } from "vitest";
import { createQueuedTurnOptions, type QueuedSender } from "./turn-options.js";

function setup(stored: Record<string, QueuedSender> = {}) {
  const assertSenderAllowed = vi.fn((_agentId: string, principalId: string) => {
    if (principalId === "revoked") throw new Error("ACCESS_DENIED");
  });
  const turns = createQueuedTurnOptions({
    readSender: async (_agentId, messageId) => stored[messageId],
    assertSenderAllowed,
  });
  return { turns, assertSenderAllowed };
}

describe("queued turn options", () => {
  it("uses what the sending session builds, when the turn starts", async () => {
    const { turns } = setup();
    let effort: "auto" | "none" = "auto";
    turns.remember("agent", "one", () => ({ goalUserRequest: true, reasoningSummary: effort }));
    effort = "none";
    expect(await turns.forBatch("agent", ["one"])).toEqual({
      goalUserRequest: true,
      reasoningSummary: "none",
    });
  });

  it("rechecks a paired sender after a restart", async () => {
    const { turns } = setup({ one: { principalId: "revoked", reasoningSummary: "auto" } });
    const options = await turns.forBatch("agent", ["one"]);
    expect(options).toMatchObject({ restartPrincipalId: "revoked", reasoningSummary: "auto" });
    expect(() => options.assertCanRun?.()).toThrow("ACCESS_DENIED");
  });

  it("applies every sender's check to a turn carrying several messages", async () => {
    const { turns } = setup({ two: { principalId: "revoked" } });
    const owner = vi.fn();
    turns.remember("agent", "one", () => ({ durableLocalOwner: true, assertCanRun: owner }));
    const options = await turns.forBatch("agent", ["one", "two"]);
    expect(options.durableLocalOwner).toBeUndefined();
    expect(options.restartPrincipalId).toBe("revoked");
    expect(() => options.assertCanRun?.()).toThrow("ACCESS_DENIED");
    expect(owner).toHaveBeenCalled();
  });

  it("adds nothing for a message no person's session sent", async () => {
    const { turns } = setup();
    expect(await turns.forBatch("agent", ["agent-message"])).toEqual({});
  });
});
