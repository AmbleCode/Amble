import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({
  desktop: false,
  loadDesktopSettings: vi.fn(async () => ({ notifications: { playSound: true } })),
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => (host.desktop ? {} : null) }));
vi.mock("@/desktop/settings/desktop-settings", () => ({
  loadDesktopSettings: host.loadDesktopSettings,
}));
const playTone = vi.hoisted(() => vi.fn());
vi.mock("./player", () => ({ playTone }));

import { saveAgentNotificationSound, saveNotificationSound } from "./choice";
import { withChosenNotificationSound } from "./delivery";

const payload = { title: "Agent finished" };
const send = vi.fn(async (_payload: { title: string; silent?: boolean }) => true);

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal("Audio", function Audio() {});
  vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
  host.desktop = false;
  host.loadDesktopSettings.mockReset();
  host.loadDesktopSettings.mockResolvedValue({ notifications: { playSound: true } });
  send.mockReset();
  send.mockResolvedValue(true);
  playTone.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("withChosenNotificationSound", () => {
  it("leaves the notification untouched until a tone is picked", async () => {
    await expect(withChosenNotificationSound(payload, send)).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith(payload);
    expect(playTone).not.toHaveBeenCalled();
  });

  it("sends silently and plays the tone once one is picked", async () => {
    saveNotificationSound("marimba");
    await withChosenNotificationSound(payload, send);
    expect(send).toHaveBeenCalledWith({ ...payload, silent: true });
    expect(playTone).toHaveBeenCalledOnce();
    expect(playTone).toHaveBeenCalledWith("marimba");
  });

  it("goes back to the system sound when it is picked again", async () => {
    saveNotificationSound("bell");
    saveNotificationSound("system");
    await withChosenNotificationSound(payload, send);
    expect(send).toHaveBeenCalledWith(payload);
    expect(playTone).not.toHaveBeenCalled();
  });

  it("plays nothing when the notification was not shown", async () => {
    saveNotificationSound("ding");
    send.mockResolvedValue(false);
    await expect(withChosenNotificationSound(payload, send)).resolves.toBe(false);
    expect(playTone).not.toHaveBeenCalled();
  });

  it("stays muted in the desktop app while Play sound is off", async () => {
    saveNotificationSound("chime");
    host.desktop = true;
    host.loadDesktopSettings.mockResolvedValue({ notifications: { playSound: false } });
    await withChosenNotificationSound(payload, send);
    expect(send).toHaveBeenCalledWith(payload);
    expect(playTone).not.toHaveBeenCalled();
  });

  it("plays in the desktop app while Play sound is on, without needing a click first", async () => {
    saveNotificationSound("chime");
    host.desktop = true;
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: false } });
    await withChosenNotificationSound(payload, send);
    expect(playTone).toHaveBeenCalledWith("chime");
  });

  it("leaves the sound to the desktop app when its settings cannot be read", async () => {
    saveNotificationSound("chime");
    host.desktop = true;
    host.loadDesktopSettings.mockRejectedValue(new Error("ipc"));
    await withChosenNotificationSound(payload, send);
    expect(send).toHaveBeenCalledWith(payload);
    expect(playTone).not.toHaveBeenCalled();
  });

  it("uses an agent override and falls back to the device pick for other agents", async () => {
    saveNotificationSound("bell");
    saveAgentNotificationSound("host", "agent-a", "marimba");
    saveAgentNotificationSound("host", "agent-b", "system");
    const agentPayload = (agentId: string) => ({
      title: "Agent finished",
      data: { serverId: "host", agentId },
    });
    await withChosenNotificationSound(agentPayload("agent-a"), send);
    expect(send).toHaveBeenLastCalledWith({ ...agentPayload("agent-a"), silent: true });
    expect(playTone).toHaveBeenLastCalledWith("marimba");

    await withChosenNotificationSound(agentPayload("agent-b"), send);
    expect(send).toHaveBeenLastCalledWith(agentPayload("agent-b"));
    expect(playTone).toHaveBeenCalledTimes(1);

    await withChosenNotificationSound(agentPayload("agent-c"), send);
    expect(send).toHaveBeenLastCalledWith({ ...agentPayload("agent-c"), silent: true });
    expect(playTone).toHaveBeenLastCalledWith("bell");
  });

  it("leaves the sound to the browser until the page has been used", async () => {
    saveNotificationSound("soft");
    vi.stubGlobal("navigator", { userActivation: { hasBeenActive: false } });
    await withChosenNotificationSound(payload, send);
    expect(send).toHaveBeenCalledWith(payload);
    expect(playTone).not.toHaveBeenCalled();
  });
});
