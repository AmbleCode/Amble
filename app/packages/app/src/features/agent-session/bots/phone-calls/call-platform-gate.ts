/**
 * When a call request may be acted on at all. Kept pure so both hosts and tests read the same
 * rule: an open app, an answered system call, or a car where the call keeps running with the
 * screen locked.
 */
export interface CallRequestWindow {
  /** The app is in front. */
  appActive: boolean;
  /** A CarPlay scene is connected and asked for the call. */
  carPlayConnected: boolean;
  /** This build keeps call audio alive while the screen is locked. */
  backgroundAudio: boolean;
  /**
   * A system (CallKit) call is live, answered or ringing. PushKit opens the app in the background
   * when the person answers a closed phone, so the app is not in front yet.
   */
  systemCallActive: boolean;
}

export function mayActOnCallRequest(window: CallRequestWindow): boolean {
  if (window.appActive || window.systemCallActive) return true;
  // In the car the phone screen may be off; the audio keepalive is what keeps the call running.
  return window.carPlayConnected && window.backgroundAudio;
}

/**
 * Whether the in-app ring screen should show. A system (CallKit) call already rings for the same
 * request, so ringing again in the app would double-ring.
 */
export function shouldRingInApp(input: {
  appActive: boolean;
  systemRinging: boolean;
}): boolean {
  return input.appActive && !input.systemRinging;
}
