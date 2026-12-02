import { Platform, Settings } from "react-native";
import Constants from "expo-constants";
import type { BotCallChannel } from "./channel.types";

// The same keys as ios-bot-calls. The app's own defaults: no other app or link can write them.
const KEYS = {
  bots: "amble.botCall.bots",
  request: "amble.botCall.request",
  audio: "amble.botCall.audio",
  started: "amble.botCall.voiceStarted",
  appEnded: "amble.botCall.voiceEnded",
  systemEnded: "amble.botCall.callEnded",
} as const;

export function createBotCallChannel(): BotCallChannel | null {
  if (Platform.OS !== "ios" || Constants.expoConfig?.extra?.ambleBotCallsEnabled !== true)
    return null;
  return {
    request: () => Settings.get(KEYS.request),
    clearRequest: () => Settings.set({ [KEYS.request]: null }),
    setBots: (bots) => Settings.set({ [KEYS.bots]: bots }),
    audioReady: (callId) => Settings.get(KEYS.audio) === callId,
    systemEnded: (callId) => Settings.get(KEYS.systemEnded) === callId,
    voiceStarted: (callId) => Settings.set({ [KEYS.started]: callId }),
    voiceEnded: (callId) => Settings.set({ [KEYS.appEnded]: callId }),
    watch(listener) {
      const watcher = Settings.watchKeys([KEYS.request, KEYS.audio, KEYS.systemEnded], listener);
      return () => Settings.clearWatch(watcher);
    },
  };
}
