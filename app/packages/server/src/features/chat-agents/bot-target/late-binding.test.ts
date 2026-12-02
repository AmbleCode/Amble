import { describe, expect, test, vi } from "vitest";
import {
  bindChannelBotTargetToBots,
  createChannelBotTargetBinding,
  type ChannelBotTargetBotsOwners,
} from "./late-binding.js";

const entry = {
  agentId: "agent-1",
  dotId: "dot-1",
  connectionId: "connection-1",
  platform: "sms",
  eventId: "event-1",
};

function owners(overrides: { active?: boolean | null; dotId?: string } = {}) {
  const active = overrides.active === undefined ? true : overrides.active;
  const startRun = vi.fn(async () => "run-1");
  const execute = vi.fn(async () => ({
    type: "bindings",
    bindings: [{ agentId: "agent-1", dotId: overrides.dotId ?? "dot-1" }],
  }));
  const value = {
    agentScope: async () => (active === null ? null : { active }),
    pages: { execute },
    runtime: { assertOwnerRunning: vi.fn(async () => {}) },
    audit: { startRun },
  } as unknown as ChannelBotTargetBotsOwners;
  return { value, startRun, execute };
}

describe("chat Bot target binding", () => {
  test("refuses everything before the Bots composition binds it", async () => {
    const binding = createChannelBotTargetBinding();
    expect(await binding.ports.isBot("agent-1", "dot-1")).toBe(false);
    expect(() => binding.ports.assertBotsRunning("agent-1")).toThrow("CHANNEL_BOTS_UNAVAILABLE");
    expect(() => binding.ports.audit(entry)).toThrow("CHANNEL_BOTS_UNAVAILABLE");
  });

  test("accepts only an active conversation bound to the named Bot", async () => {
    const binding = createChannelBotTargetBinding();
    bindChannelBotTargetToBots(binding, owners().value);
    expect(await binding.ports.isBot("agent-1", "dot-1")).toBe(true);
    expect(await binding.ports.isBot("agent-1", "dot-2")).toBe(false);
    expect(await binding.ports.isBot("agent-2", "dot-1")).toBe(false);
  });

  test("refuses a missing or inactive agent without reading bindings", async () => {
    for (const active of [false, null]) {
      const binding = createChannelBotTargetBinding();
      const held = owners({ active });
      bindChannelBotTargetToBots(binding, held.value);
      expect(await binding.ports.isBot("agent-1", "dot-1")).toBe(false);
      expect(held.execute).not.toHaveBeenCalled();
    }
  });

  test("records a webhook run naming the connection, and unbinds on disposal", async () => {
    const binding = createChannelBotTargetBinding();
    const held = owners();
    const unbind = bindChannelBotTargetToBots(binding, held.value);
    await binding.ports.audit(entry);
    expect(held.startRun).toHaveBeenCalledWith({
      botId: "agent-1",
      initiator: { kind: "webhook", sourceId: "connection-1" },
      action: "chat_message:sms",
    });
    unbind();
    expect(await binding.ports.isBot("agent-1", "dot-1")).toBe(false);
    expect(() => binding.ports.audit(entry)).toThrow("CHANNEL_BOTS_UNAVAILABLE");
  });
});
