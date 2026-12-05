import { describe, expect, it, vi } from "vitest";
import type {
  SongComputerPolicyRequest,
  SongComputerPolicyResult,
} from "@getpaseo/protocol/song-computer";
import { RULES_UNSUPPORTED, createBotComputerRulesPort } from "./rules-port";
import { checkAddress } from "./rules-model";

const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "/work" };
const result = (patch: Partial<SongComputerPolicyResult>): SongComputerPolicyResult => ({
  type: "song_computer_policy",
  target,
  outcome: "read",
  ...patch,
});
const policy = {
  revision: 3,
  rules: [{ effect: "deny" as const, kinds: ["navigate" as const], pattern: "evil.com" }],
};

function portWith(
  reply: (request: SongComputerPolicyRequest) => Promise<SongComputerPolicyResult>,
) {
  const request = vi.fn(reply);
  return { request, port: createBotComputerRulesPort(target, request) };
}

describe("computer rules port", () => {
  it("reads the saved rules for exactly this Bot", async () => {
    const { port, request } = portWith(async () => result({ policy }));
    expect(await port.load()).toEqual(policy);
    expect(request).toHaveBeenCalledWith({ action: "policy_read", ...target });
    const none = portWith(async () => result({ policy: null }));
    expect(await none.port.load()).toBeNull();
  });

  it("sends a save with the revision the draft started from and maps every outcome", async () => {
    const input = { rules: policy.rules };
    const saved = portWith(async () => result({ outcome: "saved", policy }));
    expect(await saved.port.save(input, 2)).toEqual({ status: "saved", policy });
    expect(saved.request).toHaveBeenCalledWith({
      action: "policy_write",
      ...target,
      expectedRevision: 2,
      policy: input,
    });
    const waiting = portWith(async () =>
      result({ outcome: "awaiting_owner_approval", approvalId: "a1" }),
    );
    expect(await waiting.port.save(input, 3)).toEqual({
      status: "awaiting_owner_approval",
      approvalId: "a1",
    });
    const conflict = portWith(async () => result({ outcome: "conflict", revision: 5, policy }));
    expect(await conflict.port.save(input, 3)).toEqual({ status: "conflict", revision: 5 });
  });

  it("an answer that is not the expected one is unavailable, never a saved rule", async () => {
    const { port } = portWith(async () => result({ outcome: "read", policy }));
    await expect(port.save({ rules: [] }, 0)).rejects.toThrow("SONG_COMPUTER_UNAVAILABLE");
    await expect(port.check({ kind: "navigate", url: "https://a.com/" })).rejects.toThrow(
      "SONG_COMPUTER_UNAVAILABLE",
    );
  });

  it("check sends the engine's inputs, and the unsaved rules only when given", async () => {
    const decision = { effect: "deny" as const, reason: "rule" as const, ruleIndex: 0 };
    const { port, request } = portWith(async () => result({ outcome: "check", decision }));
    expect(await port.check({ kind: "interact", url: "https://a.com/" })).toEqual(decision);
    expect(request).toHaveBeenLastCalledWith({
      action: "policy_check",
      ...target,
      kind: "interact",
      url: "https://a.com/",
    });
    await port.check({ kind: "navigate", url: "https://a.com/", policy: { rules: [] } });
    expect(request).toHaveBeenLastCalledWith({
      action: "policy_check",
      ...target,
      kind: "navigate",
      url: "https://a.com/",
      policy: { rules: [] },
    });
  });

  it("an older host's own unknown-request failure means unsupported; other codes are kept", async () => {
    for (const message of [
      "Unknown request, try upgrading the daemon (currently v0.2.0)",
      "Invalid message: expected object",
    ]) {
      const { port } = portWith(async () => {
        throw new Error(message);
      });
      await expect(port.load()).rejects.toThrow(RULES_UNSUPPORTED);
    }
    const denied = portWith(async () => {
      throw new Error("SONG_COMPUTER_DENIED");
    });
    await expect(denied.port.load()).rejects.toThrow("SONG_COMPUTER_DENIED");
    const odd = portWith(async () => {
      throw new Error("socket closed at 10.0.0.2");
    });
    await expect(odd.port.load()).rejects.toThrow("SONG_COMPUTER_UNAVAILABLE");
  });
});

describe("checkAddress", () => {
  it("checks a bare site as https and leaves any other scheme as typed", () => {
    expect(checkAddress(" example.com/admin ")).toBe("https://example.com/admin");
    expect(checkAddress("http://example.com:8080/")).toBe("http://example.com:8080/");
    expect(checkAddress("ftp://example.com/")).toBe("ftp://example.com/");
    expect(checkAddress("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(checkAddress("example.com:8443/x")).toBe("https://example.com:8443/x");
    expect(checkAddress("   ")).toBe("");
  });
});
