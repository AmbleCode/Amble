import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  readAgentNotificationSound,
  readNotificationSound,
  saveAgentNotificationSound,
  saveNotificationSound,
} from "./choice";
import { TONE_IDS, toneDataUrl } from "./tones";

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("defaults to the system sound", () => {
  expect(readNotificationSound()).toBe("system");
});

it.each(TONE_IDS)("keeps %s across reads", (id) => {
  saveNotificationSound(id);
  expect(readNotificationSound()).toBe(id);
});

it("stores nothing for the system sound", () => {
  saveNotificationSound("bell");
  saveNotificationSound("system");
  expect(stored.size).toBe(0);
});

it("reads a value it does not know as the system sound", () => {
  stored.set("amble-notification-sound-v1", "airhorn");
  expect(readNotificationSound()).toBe("system");
});

it("survives storage that throws", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
    removeItem: () => {},
  });
  expect(() => saveNotificationSound("ding")).not.toThrow();
  expect(readNotificationSound()).toBe("system");
});

it("keeps agent overrides beside the device pick and isolates them by host and agent", () => {
  saveNotificationSound("bell");
  saveAgentNotificationSound("host-a", "agent", "marimba");
  saveAgentNotificationSound("host-a", "other", "system");
  saveAgentNotificationSound("host-b", "agent", "ding");
  expect(readNotificationSound()).toBe("bell");
  expect(readAgentNotificationSound("host-a", "agent")).toBe("marimba");
  expect(readAgentNotificationSound("host-a", "other")).toBe("system");
  expect(readAgentNotificationSound("host-b", "agent")).toBe("ding");
  expect(readAgentNotificationSound("host-a", "missing")).toBeUndefined();

  saveAgentNotificationSound("host-a", "agent", undefined);
  expect(readAgentNotificationSound("host-a", "agent")).toBeUndefined();
  expect(readAgentNotificationSound("host-a", "other")).toBe("system");
});

it("drops malformed agent override records instead of throwing", () => {
  stored.set("amble-notification-sound-agents-v1", JSON.stringify({ a: "airhorn", b: "chime" }));
  expect(readAgentNotificationSound("host", "a")).toBeUndefined();
  expect(readAgentNotificationSound("host", "b")).toBeUndefined();
  stored.set("amble-notification-sound-agents-v1", "{not json");
  expect(readAgentNotificationSound("host", "a")).toBeUndefined();
});

it("synthesizes six different, audible, short WAV files", () => {
  expect(TONE_IDS).toHaveLength(6);
  const urls = TONE_IDS.map(toneDataUrl);
  expect(new Set(urls).size).toBe(6);
  for (const url of urls) {
    const bytes = Buffer.from(url.replace("data:audio/wav;base64,", ""), "base64");
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
    expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44);
    expect((bytes.length - 44) / 2 / 22050).toBeLessThan(2);
    let peak = 0;
    for (let i = 44; i < bytes.length; i += 2)
      peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
    expect(peak).toBeGreaterThan(3000);
  }
});
