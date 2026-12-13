// Modified by Amble Contributors. See app/MODIFICATIONS.md.
//
// Listening is armed from a snapshot of what must be true (adapted from the MIT-licensed
// reference recorded in legal/third-party-notices.txt): foreground, connected, enabled, a
// phrase bound, microphone allowed and no call running.
import type { WakePhraseBinding } from "./wake-phrases.js";

/**
 * Everything that has to be true before the phone may listen for a wake phrase. A phone that
 * is backgrounded, disconnected, already in a call, or has no phrase never listens: the
 * microphone is not held "just in case".
 */
export interface WakeLifecycleSnapshot {
  /** Amble is open and in front: the only state where wake listening runs. */
  isForeground: boolean;
  /** The host is connected, so a matched phrase can start a call. */
  isHostConnected: boolean;
  /** The user turned wake listening on. Off by default. */
  isEnabled: boolean;
  microphonePermitted: boolean;
  /** No voice surface of any kind is running: a call never shares the microphone. */
  isVoiceIdle: boolean;
  bindings: readonly WakePhraseBinding[];
}

export type WakeArmDecision =
  | { arm: false; reason: "off" | "background" | "disconnected" | "no_phrases" | "mic" | "busy" }
  | { arm: true };

/**
 * Whether the listener may hold the microphone. The order names the first missing condition
 * so the settings row can say why nothing is listening.
 */
export function decideWakeArming(snapshot: WakeLifecycleSnapshot): WakeArmDecision {
  if (!snapshot.isEnabled) return { arm: false, reason: "off" };
  if (!snapshot.isForeground) return { arm: false, reason: "background" };
  if (!snapshot.isHostConnected) return { arm: false, reason: "disconnected" };
  if (snapshot.bindings.length === 0) return { arm: false, reason: "no_phrases" };
  if (!snapshot.microphonePermitted) return { arm: false, reason: "mic" };
  if (!snapshot.isVoiceIdle) return { arm: false, reason: "busy" };
  return { arm: true };
}

/** The rows the Voice page shows about listening, in plain language. */
export const WAKE_REASON_TEXT: Record<
  Exclude<Extract<WakeArmDecision, { arm: false }>["reason"], "off">,
  string
> = {
  background: "Listening pauses while Amble is in the background.",
  disconnected: "Listening needs a connected computer.",
  no_phrases: "Add a wake phrase to start listening.",
  mic: "Listening needs the microphone. Allow it in this device's settings.",
  busy: "Listening pauses during a call.",
};
