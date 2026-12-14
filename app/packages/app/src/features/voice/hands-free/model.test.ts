import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  REQUEST_LIFETIME_MS,
  decideGesture,
  readSettings,
  type GestureFacts,
} from "./model";

const older = { serverId: "a", agentId: "1", title: "Older", lastActivityAt: 1 };
const newer = { serverId: "b", agentId: "2", title: "Newer", lastActivityAt: 2 };

const facts = (over: Partial<GestureFacts> = {}): GestureFacts => ({
  age: 100,
  admitted: true,
  consent: true,
  call: "none",
  chosen: null,
  chats: [older, newer],
  loading: false,
  voiceReadiness: () => null,
  isWorking: () => false,
  ...over,
});

describe("decideGesture", () => {
  it("calls the most recently active chat, or the chosen one", () => {
    expect(decideGesture(facts())).toEqual({ kind: "start", chat: newer });
    expect(decideGesture(facts({ chosen: older }))).toEqual({ kind: "start", chat: older });
  });

  it("never falls back to another chat when the chosen one is missing", () => {
    const chosen = { serverId: "a", agentId: "gone" };
    expect(decideGesture(facts({ chosen }))).toEqual({ kind: "wait" });
    expect(decideGesture(facts({ chosen, age: 20_000 }))).toEqual({
      kind: "refuse",
      reason: "noChat",
    });
  });

  it("waits briefly for loading computers before picking the newest chat", () => {
    expect(decideGesture(facts({ loading: true }))).toEqual({ kind: "wait" });
    expect(decideGesture(facts({ loading: true, age: 6_000 })).kind).toBe("start");
  });

  it("toggles mute during a call and ignores a call that is starting or ending", () => {
    expect(decideGesture(facts({ call: "live" }))).toEqual({ kind: "toggleMute" });
    expect(decideGesture(facts({ call: "changing" }))).toEqual({ kind: "drop" });
  });

  it("drops an old gesture, even during a call", () => {
    const age = REQUEST_LIFETIME_MS + 1;
    expect(decideGesture(facts({ age, call: "live" }))).toEqual({ kind: "drop" });
  });

  it("does not start without access, consent, a ready computer or an idle agent", () => {
    expect(decideGesture(facts({ admitted: false }))).toEqual({ kind: "wait" });
    expect(decideGesture(facts({ consent: false }))).toEqual({ kind: "refuse", reason: "consent" });
    expect(decideGesture(facts({ voiceReadiness: () => "no voice" }))).toEqual({
      kind: "refuse",
      reason: "voice",
      message: "no voice",
    });
    expect(decideGesture(facts({ isWorking: () => true }))).toEqual({
      kind: "refuse",
      reason: "working",
    });
  });
});

describe("readSettings", () => {
  it("is off by default and drops unknown values", () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ enabled: "yes", target: { serverId: 1 }, oneTap: "call" })).toEqual(
      DEFAULT_SETTINGS,
    );
  });
});
