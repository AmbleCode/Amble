import Constants from "expo-constants";
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";
import type { CallPlatformCapabilities, CallPlatformEvent } from "./call-platform";

/** The optional AmbleCallPlatform module; null in a build without any call-platform flag. */
interface NativeCallPlatform {
  capabilities(): CallPlatformCapabilities;
  isRinging(): boolean;
  isCarPlayConnected(): boolean;
  voipToken(): string | null;
  startCallAudio(): Promise<void>;
  stopCallAudio(): Promise<void>;
  endSystemCall(): Promise<void>;
  addListener(
    event: "onVoIPToken" | "onCallAnswered" | "onCallEnded",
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

export function startCallAudio(): void {
  void module?.startCallAudio().catch(() => {});
}

export function stopCallAudio(): void {
  void module?.stopCallAudio().catch(() => {});
}

export function endSystemCall(): void {
  void module?.endSystemCall().catch(() => {});
}

export function subscribeCallPlatform(handler: (event: CallPlatformEvent) => void): () => void {
  if (!module) return () => {};
  const callIdOf = (payload: Record<string, unknown>) =>
    typeof payload.callId === "string" && payload.callId.length <= 64
      ? payload.callId
      : undefined;
  const subscriptions: EventSubscription[] = [
    module.addListener("onVoIPToken", ({ token }) => {
      const value = typeof token === "string" && token.length > 0 && token.length <= 400 ? token : null;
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
  ];
  return () => {
    for (const subscription of subscriptions) subscription.remove();
  };
}
