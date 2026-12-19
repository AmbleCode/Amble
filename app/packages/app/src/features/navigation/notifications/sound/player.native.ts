import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import type { ToneId } from "./tones";

const SOURCES: Record<ToneId, number> = {
  chime: require("../../../../../assets/notifications/notification_chime.wav"),
  ding: require("../../../../../assets/notifications/notification_ding.wav"),
  bell: require("../../../../../assets/notifications/notification_bell.wav"),
  marimba: require("../../../../../assets/notifications/notification_marimba.wav"),
  bubble: require("../../../../../assets/notifications/notification_bubble.wav"),
  soft: require("../../../../../assets/notifications/notification_soft.wav"),
};

let playing: ReturnType<typeof createAudioPlayer> | null = null;

/** Plays a tone once on a phone, replacing one still playing so a burst does not stack. */
export function playTone(id: ToneId): void {
  try {
    playing?.remove();
    playing = null;
    void (async () => {
      try {
        await setAudioModeAsync({ playsInSilentMode: true });
        const player = createAudioPlayer(SOURCES[id]);
        playing = player;
        player.play();
      } catch (error) {
        console.warn("[notification-sound] Could not play the tone", error);
      }
    })();
  } catch (error) {
    console.warn("[notification-sound] Could not play the tone", error);
  }
}
