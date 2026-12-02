import { describe, expect, test, vi } from "vitest";
import { prepareAssistRpc } from "./rpc.js";

function options(input: { callerAgentId?: string; saved?: "steer" | "queue" | "interrupt" }) {
  const busyDefault = vi.fn(async () => input.saved);
  return {
    params: {
      prompt: "hello",
      agentManager: { agentAssists: { busyDefault } },
    } as never,
    callerAgentId: input.callerAgentId,
    send: vi.fn() as never,
    retain: vi.fn(),
  };
}

describe("prepareAssistRpc active-turn default", () => {
  test("an agent sender with no preference leaves the behavior open so it queues", async () => {
    const result = await prepareAssistRpc(options({ callerAgentId: "a1" }));
    expect(result.activeTurnBehavior).toBeUndefined();
  });

  test("a person with no preference interrupts", async () => {
    const result = await prepareAssistRpc(options({}));
    expect(result.activeTurnBehavior).toBe("interrupt");
  });

  test("an explicit steer or interrupt still wins for an agent sender", async () => {
    for (const behavior of ["steer", "interrupt"] as const) {
      const result = await prepareAssistRpc({
        ...options({ callerAgentId: "a1" }),
        activeTurnBehavior: behavior,
      });
      expect(result.activeTurnBehavior).toBe(behavior);
    }
  });

  test("a saved steer preference applies to an agent sender", async () => {
    const result = await prepareAssistRpc(options({ callerAgentId: "a1", saved: "steer" }));
    expect(result.activeTurnBehavior).toBe("steer");
  });
});
