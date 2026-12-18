import { describe, expect, it, vi } from "vitest";
import { saveHandoffRule, type HandoffRuleClient } from "./sync";

const rule = { mode: "none" as const, botIds: [] };
const ok = (): HandoffRuleClient => ({
  bots: vi.fn(async () => ({ type: "handoff_rule" as const, botId: "a", rule })),
});
const away: HandoffRuleClient = { bots: async () => Promise.reject(new Error("offline")) };

describe("saveHandoffRule", () => {
  it("saves on every computer", async () => {
    const other = ok();
    const saved = await saveHandoffRule({ botId: "a", rule, home: ok(), others: [other] });
    expect(saved).toEqual({ rule, complete: true });
    expect(other.bots).toHaveBeenCalledOnce();
  });

  it("says when another computer did not save, and fails when the Bot's did not", async () => {
    const saved = await saveHandoffRule({ botId: "a", rule, home: ok(), others: [away] });
    expect(saved.complete).toBe(false);
    await expect(saveHandoffRule({ botId: "a", rule, home: away, others: [] })).rejects.toThrow();
  });
});
