import Constants from "expo-constants";
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";
import type {
  CallPlatformCapabilities,
  CallPlatformEvent,
  CarPlayAction,
  CarPlayPreferences,
} from "./call-platform";

/** The optional AmbleCallPlatform module; null in a build without any call-platform flag. */
interface NativeCallPlatform {
  capabilities(): CallPlatformCapabilities;
  isRinging(): boolean;
  isCarPlayConnected(): boolean;
  voipToken(): string | null;
  microphonePermission(): string;
  startCallAudio(): Promise<void>;
  stopCallAudio(): Promise<void>;
  endSystemCall(): Promise<void>;
  setCarPlaySnapshot(snapshotJson: string): Promise<void>;
  showCarPlayNotice(message: string): Promise<void>;
  carPlayPreferences(): CarPlayPreferences;
  setCarPlayChooseChatFirst(enabled: boolean): Promise<void>;
  setCarPlayPlaysSounds(enabled: boolean): Promise<void>;
  addListener(
    event:
      | "onVoIPToken"
      | "onCallAnswered"
      | "onCallEnded"
      | "onCarPlayState"
      | "onCarPlayAction"
      | "onAudioInterruption",
    handler: (payload: Record<string, unknown>) => void,
  ): EventSubscription;
}

function nativeModule(): NativeCallPlatform | null {
  const extra = Constants.expoConfig?.extra;
  if (
    extra?.ambleCallBackgroundAudio !== true &&
    extra?.ambleBotCallPush !== true &&
    extra?.ambleCarPlay !== true
  )
    return null;
  return requireOptionalNativeModule<NativeCallPlatform>("AmbleCallPlatform");
}

const module = nativeModule();
const NO_PREFERENCES: CarPlayPreferences = { chooseChatFirst: false, playsSounds: true };

export function callPlatformCapabilities(): CallPlatformCapabilities {
  return module?.capabilities() ?? { backgroundAudio: false, voipPush: false, carplay: false };
}

export function isSystemCallRinging(): boolean {
  return module?.isRinging() === true;
}

export function isCarPlayConnected(): boolean {
  return module?.isCarPlayConnected() === true;
}

export function voipPushToken(): string | null {
  const token = module?.voipToken();
  return typeof token === "string" && token.length > 0 && token.length <= 400 ? token : null;
}

export function microphoneDenied(): boolean {
  return module?.microphonePermission() === "denied";
}

export function startCallAudio(): void {
  void module?.startCallAudio().catch(() => {});
}

export function stopCallAudio(): void {
  void module?.stopCallAudio().catch(() => {});
}

export function endSystemCall(): void {
  void module?.endSystemCall().catch(() => {});
}

export function setCarPlaySnapshot(snapshotJson: string): void {
  if (!module || snapshotJson.length > 200_000) return;
  void module.setCarPlaySnapshot(snapshotJson).catch(() => {});
}

/** A short notice on the car's screen. */
export function showCarPlayNotice(message: string): void {
  void module?.showCarPlayNotice(message).catch(() => {});
}

export function carPlayPreferences(): CarPlayPreferences {
  const value = module?.carPlayPreferences();
  if (!value || typeof value !== "object") return NO_PREFERENCES;
  return {
    chooseChatFirst: value.chooseChatFirst === true,
    playsSounds: value.playsSounds !== false,
  };
}

export function setCarPlayChooseChatFirst(enabled: boolean): void {
  void module?.setCarPlayChooseChatFirst(enabled).catch(() => {});
}

export function setCarPlayPlaysSounds(enabled: boolean): void {
  void module?.setCarPlayPlaysSounds(enabled).catch(() => {});
}

/** A tap in the car's Inbox: talk to an agent, or answer what it asks. */
function inboxActionOf(payload: Record<string, unknown>): CarPlayAction | null {
  const id = (field: unknown) =>
    typeof field === "string" && field.length > 0 && field.length <= 200 ? field : null;
  const jobId = id(payload.jobId);
  if (!jobId) return null;
  if (payload.type === "talk") return { type: "talk", jobId };
  const requestId = id(payload.requestId);
  const choiceId = id(payload.choiceId);
  return requestId && choiceId ? { type: "answer", jobId, requestId, choiceId } : null;
}

/** A row picked on a car screen: a voice, a routine or a computer. */
function pickedActionOf(payload: Record<string, unknown>): CarPlayAction | null {
  const id = (field: unknown) =>
    typeof field === "string" && field.length > 0 && field.length <= 200 ? field : null;
  if (payload.type === "selectHost") {
    const hostId = id(payload.hostId);
    return hostId ? { type: "selectHost", hostId } : null;
  }
  const botId = id(payload.botId);
  if (!botId) return null;
  if (payload.type === "runRoutine") {
    const routineId = id(payload.routineId);
    return routineId ? { type: "runRoutine", botId, routineId } : null;
  }
  const voiceId = id(payload.voiceId);
  return voiceId ? { type: "selectVoice", botId, voiceId } : null;
}

function actionOf(payload: Record<string, unknown>): CarPlayAction | null {
  const id = (field: unknown) =>
    typeof field === "string" && field.length > 0 && field.length <= 200 ? field : null;
  switch (payload.type) {
    case "listen":
      return { type: "listen" };
    case "newCall": {
      // A tap on a Bot names it; New voice call leaves the choice to the phone.
      if (payload.botId === undefined) return { type: "newCall" };
      const botId = id(payload.botId);
      return botId ? { type: "newCall", botId } : null;
    }
    case "toggleMicrophone":
      return { type: "toggleMicrophone" };
    case "stopReply":
      return { type: "stopReply" };
    case "end":
      return { type: "end" };
    case "openChat": {
      const chatId = id(payload.chatId);
      return chatId ? { type: "openChat", chatId } : null;
    }
    case "shortcut": {
      const shortcutId = id(payload.shortcutId);
      return shortcutId ? { type: "shortcut", shortcutId } : null;
    }
    case "talk":
    case "answer":
      return inboxActionOf(payload);
    case "selectBot": {
      const botId = id(payload.botId);
      return botId ? { type: "selectBot", botId } : null;
    }
    case "selectVoice":
    case "runRoutine":
    case "selectHost":
      return pickedActionOf(payload);
    default:
      return null;
  }
}

export function subscribeCallPlatform(handler: (event: CallPlatformEvent) => void): () => void {
  if (!module) return () => {};
  const callIdOf = (payload: Record<string, unknown>) =>
    typeof payload.callId === "string" && payload.callId.length <= 64 ? payload.callId : undefined;
  const subscriptions: EventSubscription[] = [
    module.addListener("onVoIPToken", ({ token }) => {
      const value =
        typeof token === "string" && token.length > 0 && token.length <= 400 ? token : null;
      handler({ type: "voipToken", token: value });
    }),
    module.addListener("onCallAnswered", (payload) => {
      const botId = typeof payload.botId === "string" ? payload.botId : "";
      if (!botId) return;
      const callId = callIdOf(payload);
      handler({
        type: "callAnswered",
        botId,
        ...(callId ? { callId } : {}),
        ...(payload.carPlay === true ? { carPlay: true } : {}),
      });
    }),
    module.addListener("onCallEnded", (payload) => {
      const callId = callIdOf(payload);
      handler({ type: "callEnded", ...(callId ? { callId } : {}) });
    }),
    module.addListener("onCarPlayState", (payload) => {
      const connected = payload.connected === true;
      const phoneInForeground = payload.phoneInForeground === true;
      handler({
        type: "carPlayState",
        connected,
        ...(connected ? {} : { phoneInForeground }),
      });
    }),
    module.addListener("onCarPlayAction", (payload) => {
      const action = actionOf(payload);
      if (action) handler({ type: "carPlayAction", action });
    }),
    module.addListener("onAudioInterruption", (payload) => {
      const phase = payload.phase;
      if (phase === "began" || phase === "ended" || phase === "blocked") {
        handler({ type: "audioInterruption", phase });
      }
    }),
  ];
  return () => {
    for (const subscription of subscriptions) subscription.remove();
  };
}
