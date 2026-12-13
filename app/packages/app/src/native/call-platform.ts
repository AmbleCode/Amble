/**
 * Native call pieces, on every platform that has none: no background audio, no incoming call
 * push and no CarPlay. The iOS implementation is `call-platform.ios.ts`.
 */
export interface CallPlatformCapabilities {
  backgroundAudio: boolean;
  voipPush: boolean;
  carplay: boolean;
}

export type CallPlatformEvent =
  | { type: "voipToken"; token: string | null }
  | { type: "callAnswered"; botId: string; callId?: string; carPlay?: boolean }
  | { type: "callEnded"; callId?: string };

const NONE: CallPlatformCapabilities = {
  backgroundAudio: false,
  voipPush: false,
  carplay: false,
};

export function callPlatformCapabilities(): CallPlatformCapabilities {
  return NONE;
}

export function isSystemCallRinging(): boolean {
  return false;
}

export function isCarPlayConnected(): boolean {
  return false;
}

export function voipPushToken(): string | null {
  return null;
}

export function startCallAudio(): void {}

export function stopCallAudio(): void {}

export function endSystemCall(): void {}

export function subscribeCallPlatform(_handler: (event: CallPlatformEvent) => void): () => void {
  return () => {};
}
