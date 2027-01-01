/**
 * Native call pieces, on every platform that has none: no background audio, no incoming call
 * push and no CarPlay. The iOS implementation is `call-platform.ios.ts`.
 */
export interface CallPlatformCapabilities {
  backgroundAudio: boolean;
  voipPush: boolean;
  carplay: boolean;
}

/** A tap on the car's screen or voice template that changes Amble's own call state. */
export type CarPlayAction =
  | { type: "listen" }
  | { type: "newCall"; botId?: string }
  | { type: "openChat"; chatId: string }
  | { type: "shortcut"; shortcutId: string }
  | { type: "runRoutine"; botId: string; routineId: string }
  | { type: "talk"; jobId: string }
  | { type: "answer"; jobId: string; requestId: string; choiceId: string }
  | { type: "selectBot"; botId: string }
  | { type: "selectVoice"; botId: string; voiceId: string }
  | { type: "selectHost"; hostId: string }
  | { type: "toggleMicrophone" }
  | { type: "stopReply" }
  | { type: "end" };

export interface CarPlayPreferences {
  chooseChatFirst: boolean;
  playsSounds: boolean;
}

export type CallPlatformEvent =
  | { type: "voipToken"; token: string | null }
  | { type: "callAnswered"; botId: string; callId?: string; carPlay?: boolean }
  | { type: "callEnded"; callId?: string }
  | { type: "carPlayState"; connected: boolean; phoneInForeground?: boolean }
  | { type: "carPlayAction"; action: CarPlayAction }
  | { type: "audioInterruption"; phase: "began" | "ended" | "blocked" };

const NONE: CallPlatformCapabilities = {
  backgroundAudio: false,
  voipPush: false,
  carplay: false,
};
const NO_PREFERENCES: CarPlayPreferences = { chooseChatFirst: false, playsSounds: true };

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

export function microphoneDenied(): boolean {
  return false;
}

export function startCallAudio(): void {}

export function stopCallAudio(): void {}

export function endSystemCall(): void {}

/** Pushes the rows, voice state and setup message the car shows. */
export function setCarPlaySnapshot(_snapshotJson: string): void {}

export function showCarPlayNotice(_message: string): void {}

export function carPlayPreferences(): CarPlayPreferences {
  return NO_PREFERENCES;
}

export function setCarPlayChooseChatFirst(_enabled: boolean): void {}

export function setCarPlayPlaysSounds(_enabled: boolean): void {}

export function subscribeCallPlatform(_handler: (event: CallPlatformEvent) => void): () => void {
  return () => {};
}
