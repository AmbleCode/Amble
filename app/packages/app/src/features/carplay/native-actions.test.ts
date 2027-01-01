import { describe, expect, it, vi } from "vitest";
import { subscribeCallPlatform } from "@/native/call-platform.ios";

const listeners = new Map<string, (payload: Record<string, unknown>) => void>();

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { ambleCarPlay: true } } } }));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => ({
    addListener: (event: string, handler: (payload: Record<string, unknown>) => void) => {
      listeners.set(event, handler);
      return { remove: () => listeners.delete(event) };
    },
  }),
}));

/** Every payload the native car screens send has to reach the app. */
const actions = [
  { type: "listen" },
  { type: "newCall" },
  { type: "toggleMicrophone" },
  { type: "stopReply" },
  { type: "end" },
  { type: "openChat", chatId: "chat" },
  { type: "shortcut", shortcutId: "shortcut" },
  { type: "selectBot", botId: "bot" },
  { type: "selectVoice", botId: "bot", voiceId: "voice" },
  { type: "selectHost", hostId: "host" },
  { type: "runRoutine", botId: "bot", routineId: "routine" },
];

describe("car actions from the native screens", () => {
  it.each(actions)("passes $type on", (action) => {
    const handler = vi.fn();
    const unsubscribe = subscribeCallPlatform(handler);
    listeners.get("onCarPlayAction")?.(action);
    unsubscribe();
    expect(handler).toHaveBeenCalledWith({ type: "carPlayAction", action });
  });
});
