// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/notificationSound.ts at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: split out as the player, for Amble's synthesized tones.
import { toneDataUrl, type ToneId } from "./tones";

let playing: HTMLAudioElement | null = null;

/** Plays a tone once, replacing one that is still playing so a burst of alerts does not stack. */
export function playTone(id: ToneId): void {
  playing?.pause();
  playing = null;
  const audio = new Audio(toneDataUrl(id));
  playing = audio;
  void audio.play()?.catch((error: unknown) => {
    console.warn("[notification-sound] Could not play the tone", error);
  });
}
