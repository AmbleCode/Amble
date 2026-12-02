import { describe, expect, it, vi } from "vitest";
import { createHostCloudEntitlementGate } from "./host-entitlement-gate.js";

const now = Date.UTC(2026, 10, 16);
const active = { active: true, source: "addon" as const, validUntil: now + 86_400_000 };

function setup(over: Partial<Parameters<typeof createHostCloudEntitlementGate>[0]> = {}) {
  let clock = now;
  const read = vi.fn(async () => active);
  const gate = createHostCloudEntitlementGate({
    tier: () => "free",
    tokens: { current: () => ({ token: "token-a" }) },
    read,
    now: () => clock,
    ...over,
  });
  return { gate, read, advance: (ms: number) => (clock += ms) };
}

describe("host cloud entitlement gate", () => {
  it("admits the Amble AI tier without reading the account", async () => {
    const { gate, read } = setup({ tier: () => "ai" });
    expect(await gate()).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });

  it("admits an active add-on read with the host account token", async () => {
    const { gate, read } = setup();
    expect(await gate()).toBe(true);
    expect(read).toHaveBeenCalledWith("token-a");
  });

  it("fails closed with no token source, no reader, or an unknown tier", async () => {
    expect(await setup({ tokens: undefined }).gate()).toBe(false);
    expect(await setup({ read: undefined }).gate()).toBe(false);
    expect(await setup({ tokens: { current: () => null } }).gate()).toBe(false);
    expect(await setup({ tier: () => undefined, tokens: undefined }).gate()).toBe(false);
  });

  it("denies inactive, expired and failing reads", async () => {
    expect(await setup({ read: async () => ({ ...active, active: false }) }).gate()).toBe(false);
    expect(await setup({ read: async () => ({ ...active, validUntil: now - 1 }) }).gate()).toBe(
      false,
    );
    expect(await setup({ read: async () => ({ ...active, validUntil: null }) }).gate()).toBe(false);
    expect(
      await setup({
        read: async () => {
          throw new Error("down");
        },
      }).gate(),
    ).toBe(false);
  });

  it("caches briefly, then re-reads, and never reuses another account's answer", async () => {
    let token = "token-a";
    const { gate, read, advance } = setup({ tokens: { current: () => ({ token }) } });
    await gate();
    await gate();
    expect(read).toHaveBeenCalledTimes(1);
    token = "token-b";
    await gate();
    expect(read).toHaveBeenCalledTimes(2);
    advance(61_000);
    await gate();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("shares one in-flight read between concurrent callers", async () => {
    const { gate, read } = setup();
    await Promise.all([gate(), gate(), gate()]);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
