import { describe, expect, it } from "vitest";
import type { DotsData } from "../model";
import {
  BOT_CALL_REQUEST_LIFETIME_MS,
  botCallTarget,
  callableBots,
  decideBotCall,
  parseBotCallRequest,
  type BotCallFacts,
} from "./model";

const data = {
  dots: [
    { id: "scout", name: "Scout", instructions: "", spaceId: null, voice: "alto" },
    { id: "idle", name: "Idle", instructions: "", spaceId: null },
  ],
  chats: [
    { draftId: "old", dotId: "scout", serverId: "host-a", agentId: "agent-old" },
    { draftId: "new", dotId: "scout", serverId: "host-b", agentId: "agent-new" },
    {
      draftId: "archived",
      dotId: "scout",
      serverId: "host-c",
      agentId: "agent-c",
      archivedAt: "2026-11-01T00:00:00.000Z",
    },
    { draftId: "unsent", dotId: "idle", serverId: "host-a", agentId: null },
  ],
} as unknown as DotsData;

const facts = (overrides: Partial<BotCallFacts> = {}): BotCallFacts => ({
  request: { botId: "scout", requestedAt: 1_000_000, callId: null },
  now: 1_001_000,
  admitted: true,
  data,
  consent: true,
  voice: { available: true, activeCall: false },
  computerConnected: () => true,
  voiceReadiness: () => null,
  audioReady: true,
  ...overrides,
});

const code = (overrides: Partial<BotCallFacts>) => {
  const decision = decideBotCall(facts(overrides));
  return decision.kind === "refuse" ? decision.code : decision.kind;
};

describe("calling a Bot from Siri or Shortcuts", () => {
  it("calls the newest unarchived chat with the Bot's saved voice", () => {
    expect(decideBotCall(facts())).toEqual({
      kind: "start",
      target: { dotId: "scout", serverId: "host-b", agentId: "agent-new", voice: "alto" },
    });
    expect(botCallTarget(data, "idle")).toBeNull();
    expect(callableBots(data)).toEqual([{ id: "scout", name: "Scout" }]);
  });

  it("accepts only a well-formed request", () => {
    expect(parseBotCallRequest({ botId: "scout", requestedAt: 5 })).toEqual({
      botId: "scout",
      requestedAt: 5,
      callId: null,
    });
    for (const value of [null, "scout", { botId: "" }, { botId: "a", requestedAt: Number.NaN }])
      expect(parseBotCallRequest(value)).toBeNull();
  });

  it("waits for the access gate and saved Bots, and gives up on an old request", () => {
    expect(code({ admitted: false })).toBe("wait");
    expect(code({ data: null })).toBe("wait");
    const late = 1_000_000 + BOT_CALL_REQUEST_LIFETIME_MS + 1;
    expect(code({ admitted: false, now: late })).toBe("BOT_CALL_EXPIRED");
    expect(code({ now: late })).toBe("BOT_CALL_EXPIRED");
    expect(code({ now: 900_000 })).toBe("BOT_CALL_EXPIRED");
  });

  it("applies the call button's checks and never starts a second call", () => {
    expect(code({ request: { botId: "idle", requestedAt: 1_000_000, callId: null } })).toBe(
      "BOT_CALL_UNKNOWN_BOT",
    );
    expect(code({ consent: false })).toBe("BOT_CALL_CONSENT");
    expect(code({ voice: { available: false, activeCall: false } })).toBe(
      "BOT_CALL_VOICE_UNAVAILABLE",
    );
    expect(code({ voice: { available: true, activeCall: true } })).toBe("BOT_CALL_BUSY");
    expect(code({ voiceReadiness: () => "Set up speech first." })).toBe("BOT_CALL_NOT_READY");
  });

  it("gives the computer a while to connect, and a system call a while for audio", () => {
    const offline = { computerConnected: () => false };
    expect(code(offline)).toBe("wait");
    expect(code({ ...offline, now: 1_040_000 })).toBe("BOT_CALL_COMPUTER_UNAVAILABLE");
    expect(code({ audioReady: false })).toBe("wait");
    expect(code({ audioReady: false, now: 1_005_000 })).toBe("start");
  });
});
