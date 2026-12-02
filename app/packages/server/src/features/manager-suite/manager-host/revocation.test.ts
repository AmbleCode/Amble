import { describe, expect, it, vi } from "vitest";
import { cancelOnPrincipalRevocation } from "./revocation.js";

describe("Manager creator/current issuer revocation composition", () => {
  const agent = {
    id: "worker",
    owner: { kind: "device", principalId: "A" },
    restartRecovery: { principalId: "B" },
  };
  it("preserves only a currently qualified different Manager issuer run", () => {
    const guard = vi.fn().mockReturnValue(true);
    expect(cancelOnPrincipalRevocation(agent, "A", guard)).toBe(false);
    expect(guard).toHaveBeenCalledWith("worker", "A");
    guard.mockReturnValue(false);
    expect(cancelOnPrincipalRevocation(agent, "A", guard)).toBe(true);
  });
  it("always cancels the current issuer without consulting creator protection", () => {
    const guard = vi.fn().mockReturnValue(true);
    expect(cancelOnPrincipalRevocation(agent, "B", guard)).toBe(true);
    expect(guard).not.toHaveBeenCalled();
  });
  it("retains ordinary creator cancellation and unrelated task isolation", () => {
    expect(cancelOnPrincipalRevocation(agent, "A", () => false)).toBe(true);
    expect(cancelOnPrincipalRevocation(agent, "C", () => false)).toBe(false);
    expect(cancelOnPrincipalRevocation({ id: "ownerless" }, "A", () => false)).toBe(false);
  });
});
