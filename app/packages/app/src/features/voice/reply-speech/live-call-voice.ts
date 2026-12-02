import type { BotLiveVoice } from "@getpaseo/protocol/bot-live-voice";
import { parseHostVoice } from "./host-voice";

// A live call speaks through the computer running the Bot, so only a voice on that computer can
// carry into it. A voice installed on this device alone cannot, and the call says so.

export interface LiveCallVoiceChoice {
  /** The voice to ask the computer for; absent means the voice chosen in Settings > Voice. */
  voice?: BotLiveVoice;
  /** The Bot's saved voice lives on this device only, so the call cannot use it. */
  deviceOnly: boolean;
}

export function liveCallVoiceFor(saved: string | undefined): LiveCallVoiceChoice {
  if (!saved) return { deviceOnly: false };
  const host = parseHostVoice(saved);
  if (!host) return { deviceOnly: true };
  return {
    voice:
      host.engine === "local"
        ? { engine: "local", speakerId: host.speakerId }
        : { engine: "openai", voice: host.voice },
    deviceOnly: false,
  };
}

/** Which note to show about the call's voice (a `botsLiveVoice` resource key), or null. */
export function liveCallVoiceNotice(
  choice: LiveCallVoiceChoice,
  status: "none" | "applied" | "default",
): "deviceOnly" | "hostDefault" | null {
  if (choice.deviceOnly) return "deviceOnly";
  if (choice.voice && status === "default") return "hostDefault";
  return null;
}
