import { describe, expect, it } from "vitest";
import type { DotsData } from "../model";
import {
  BOT_CALL_REQUEST_LABEL,
  findIncomingCall,
  incomingCallSettingFor,
  handledCallRequestLabel,
  INCOMING_CALL_MAX_RING_MS,
  INCOMING_CALL_SETTINGS,
  isIncomingCallSetting,
  mayRing,
  parseCallRequestLabel,
  type IncomingCallGate,
  type IncomingCallSetting,
} from "./incoming";

const data = {
  dots: [
    { id: "scout", name: "Scout", instructions: "", spaceId: null, voice: "alto" },
    { id: "quiet", name: "Quiet", instructions: "", spaceId: null },
  ],
  chats: [
    { draftId: "a", dotId: "scout", serverId: "host-a", agentId: "agent-scout" },
    { draftId: "b", dotId: "quiet", serverId: "host-a", agentId: "agent-quiet" },
    {
      draftId: "c",
      dotId: "scout",
      serverId: "host-a",
      agentId: "agent-archived",
      archivedAt: "2026-11-01T00:00:00.000Z",
    },
  ],
} as unknown as DotsData;

const now = 1_800_000_000_000;
const requestId = "0b3c5e1a-1111-4222-8333-944455556666";
const agent = (agentId: string, expiresAt = now + 30_000, id = requestId) => ({
  serverId: "host-a",
  agentId,
  labels: { [BOT_CALL_REQUEST_LABEL]: `1:${id}:${expiresAt}` },
});

describe("call request label", () => {
  it("reads the computer's format and nothing else", () => {
    expect(parseCallRequestLabel(`1:${requestId}:${now}`)).toEqual({ requestId, expiresAt: now });
    expect(parseCallRequestLabel(handledCallRequestLabel(requestId))).toBeNull();
    expect(parseCallRequestLabel(`2:${requestId}:${now}`)).toBeNull();
    expect(parseCallRequestLabel(`1:${requestId}:NaN`)).toBeNull();
    expect(parseCallRequestLabel(undefined)).toBeNull();
  });
});

describe("findIncomingCall", () => {
  it("rings nothing for a Bot left at the default Off", () => {
    expect(
      findIncomingCall({
        agents: [agent("agent-scout")],
        data,
        settings: {},
        handled: new Set(),
        now,
      }),
    ).toBeNull();
  });

  it("rings a Bot set to ring, with its name and saved voice", () => {
    expect(
      findIncomingCall({
        agents: [agent("agent-scout")],
        data,
        settings: { scout: "ring" },
        handled: new Set(),
        now,
      }),
    ).toEqual({
      requestId,
      expiresAt: now + 30_000,
      dotId: "scout",
      botName: "Scout",
      serverId: "host-a",
      agentId: "agent-scout",
      voice: "alto",
    });
  });

  it("offers only Don't ring and Ring, and treats an automatic answer value as Off", () => {
    expect(INCOMING_CALL_SETTINGS).toEqual(["off", "ring"]);
    for (const value of ["answer-3", "answer-5", "answer-10", "answer"]) {
      expect(isIncomingCallSetting(value)).toBe(false);
      expect(
        findIncomingCall({
          agents: [agent("agent-scout")],
          data,
          settings: { scout: value as IncomingCallSetting },
          handled: new Set(),
          now,
        }),
      ).toBeNull();
    }
  });

  it("ignores expired, too-long, handled, archived and unknown chats", () => {
    const base = { data, settings: { scout: "ring" as const }, now };
    expect(
      findIncomingCall({ ...base, agents: [agent("agent-scout", now)], handled: new Set() }),
    ).toBeNull();
    expect(
      findIncomingCall({
        ...base,
        agents: [agent("agent-scout", now + INCOMING_CALL_MAX_RING_MS + 1)],
        handled: new Set(),
      }),
    ).toBeNull();
    expect(
      findIncomingCall({ ...base, agents: [agent("agent-scout")], handled: new Set([requestId]) }),
    ).toBeNull();
    expect(
      findIncomingCall({ ...base, agents: [agent("agent-archived")], handled: new Set() }),
    ).toBeNull();
    expect(
      findIncomingCall({ ...base, agents: [agent("agent-elsewhere")], handled: new Set() }),
    ).toBeNull();
  });
});

describe("mayRing", () => {
  const open: IncomingCallGate = {
    appActive: true,
    admitted: true,
    voiceAvailable: true,
    activeCall: false,
    computerConnected: true,
    voiceReadiness: null,
  };
  it("rings only when every check passes", () => {
    expect(mayRing(open)).toBe(true);
    for (const change of [
      { appActive: false },
      { admitted: false },
      { voiceAvailable: false },
      { activeCall: true },
      { systemRinging: true },
      { heldByFocus: true },
      { computerConnected: false },
      { voiceReadiness: "Voice is not set up on this computer." },
    ])
      expect(mayRing({ ...open, ...change })).toBe(false);
  });
});

it("rings a Bot with call rules unless the person chose Don't ring", () => {
  const bot = { id: "scout", callRules: ["the build fails"] };
  expect(incomingCallSettingFor({}, bot)).toBe("ring");
  expect(incomingCallSettingFor({ scout: "off" }, bot)).toBe("off");
  expect(incomingCallSettingFor({}, { id: "scout" })).toBe("off");
});
