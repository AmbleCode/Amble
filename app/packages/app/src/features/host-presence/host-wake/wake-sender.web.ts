import { createUnavailableWakeSender, type WakeSender } from "./sender-base";

/**
 * Plain-browser fallback. A page cannot broadcast a UDP magic packet, so the
 * wake entry reports a typed `WAKE_UNAVAILABLE` instead of pretending to send.
 */
export function createPlatformWakeSender(): WakeSender {
  return createUnavailableWakeSender();
}
