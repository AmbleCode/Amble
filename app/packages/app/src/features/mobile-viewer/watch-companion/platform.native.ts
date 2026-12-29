import { Platform } from "react-native";
import Constants from "expo-constants";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { NativeWatchModule, WatchBridge } from "./bridge";
import type { WatchReply } from "./contract";

/** The optional AmbleWatchCompanion module, or null in a build without this platform's watch app. */
export function watchCompanionModule(): NativeWatchModule | null {
  const extra = Constants.expoConfig?.extra;
  const enabled =
    (Platform.OS === "ios" && extra?.ambleWatchCompanionEnabled === true) ||
    (Platform.OS === "android" && extra?.ambleWearCompanionEnabled === true);
  if (!enabled) return null;
  return requireOptionalNativeModule<NativeWatchModule>("AmbleWatchCompanion");
}

export function createWatchBridge(): WatchBridge | null {
  const native = watchCompanionModule();
  if (!native) return null;
  let subscription: { remove(): void } | undefined;
  let active = false;
  return {
    async start(receive) {
      active = true;
      subscription = native.addListener("onRequest", ({ requestId, request }) => {
        void (async () => {
          let response: WatchReply;
          try {
            response = active
              ? await receive(JSON.parse(request))
              : { ok: false, code: "WATCH_PHONE_UNAVAILABLE" };
          } catch {
            response = { ok: false, code: "WATCH_INVALID_REQUEST" };
          }
          if (active) await native.reply(requestId, JSON.stringify(response));
        })().catch(() => {}); // Native timeout owns a lost reply; no resend.
      });
      try {
        await native.start();
      } catch (error) {
        active = false;
        subscription.remove();
        subscription = undefined;
        throw error;
      }
    },
    async publish(snapshot) {
      if (active) await native.publish(JSON.stringify(snapshot));
    },
    async ring(call) {
      if (active && typeof native.ring === "function") await native.ring(JSON.stringify(call));
    },
    async holdForPending(pending) {
      if (active && typeof native.holdForPending === "function")
        await native.holdForPending(pending);
    },
    stop() {
      active = false;
      subscription?.remove();
      subscription = undefined;
      void native.stop().catch(() => {});
    },
  };
}
