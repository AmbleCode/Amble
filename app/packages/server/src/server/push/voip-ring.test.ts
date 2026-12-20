import { describe, expect, it } from "vitest";
import { parseVoipToken, VoipRingService, type VoipPushMessage } from "./voip-ring";

const TOKEN = "a".repeat(64);
const OTHER = "b".repeat(64);

describe("parseVoipToken", () => {
  it("accepts a hex PushKit token in any case, lowercase", () => {
    expect(parseVoipToken("AB".repeat(32))).toBe("ab".repeat(32));
  });

  it("refuses anything that is not a token", () => {
    expect(parseVoipToken(undefined)).toBeNull();
    expect(parseVoipToken("ExponentPushToken[device]")).toBeNull();
    expect(parseVoipToken("z".repeat(64))).toBeNull();
    expect(parseVoipToken("a".repeat(31))).toBeNull();
  });
});

describe("VoipRingService", () => {
  it("rings active tokens and sends the call the phone needs", async () => {
    const sent: { tokens: string[]; message: VoipPushMessage }[] = [];
    const service = new VoipRingService({
      now: () => 1_000,
      sender: async (tokens, message) => {
        sent.push({ tokens, message });
      },
    });
    service.register(TOKEN, { principalId: "owner-1", clientId: "phone-a" });
    await service.ring({
      requestId: "request-1",
      expiresAt: 46_000,
      botId: "bot-1",
      agentId: "agent-1",
      name: "Researcher",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.tokens).toEqual([TOKEN]);
    expect(sent[0]!.message).toEqual({
      requestId: "request-1",
      expiresAt: 46_000,
      botId: "bot-1",
      agentId: "agent-1",
      name: "Researcher",
      sentAt: 1_000,
    });
  });

  it("never sends when no phone registered", async () => {
    let called = 0;
    const service = new VoipRingService({
      sender: async () => {
        called += 1;
      },
    });
    await service.ring({
      requestId: "request-1",
      expiresAt: 46_000,
      botId: "bot-1",
      agentId: "agent-1",
      name: "Researcher",
    });
    expect(called).toBe(0);
  });

  it("drops expired leases and revoked tokens", async () => {
    let now = 1_000;
    const sent: string[][] = [];
    const service = new VoipRingService({
      now: () => now,
      leaseMs: 5_000,
      sender: async (tokens) => {
        sent.push(tokens);
      },
    });
    service.register(TOKEN);
    service.register(OTHER);
    service.revoke(OTHER);
    now = 20_000;
    await service.ring({
      requestId: "request-1",
      expiresAt: 46_000,
      botId: "bot-1",
      agentId: "agent-1",
      name: "Researcher",
    });
    expect(sent).toEqual([]);
    expect(service.tokensFor()).toEqual([]);
  });

  it("rings only the requested principal's devices", async () => {
    const sent: string[][] = [];
    const service = new VoipRingService({
      sender: async (tokens) => {
        sent.push(tokens);
      },
    });
    service.register(TOKEN, { principalId: "owner-1" });
    service.register(OTHER, { principalId: "owner-2" });
    await service.ring(
      { requestId: "r", expiresAt: 1, botId: "b", agentId: "a", name: "N" },
      "owner-1",
    );
    expect(sent).toEqual([[TOKEN]]);
  });

  it("swallows a failing sender", async () => {
    const service = new VoipRingService({
      sender: async () => {
        throw new Error("relay down");
      },
    });
    service.register(TOKEN);
    await expect(
      service.ring({ requestId: "r", expiresAt: 1, botId: "b", agentId: "a", name: "N" }),
    ).resolves.toBeUndefined();
  });
});
