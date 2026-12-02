import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { AgeAssuranceBridge } from "./contracts";

interface NativeAgeAssurance {
  checkAccess(): Promise<{ status: string }>;
  requestConsent(): Promise<{ status: string }>;
  checkBackgroundAccess?(): Promise<{ status: string }>;
  addListener(name: string, callback: () => void): { remove(): void };
}

export function createAgeAssuranceBridge(): AgeAssuranceBridge | null {
  if (Platform.OS !== "ios") return null;
  const native = requireOptionalNativeModule<NativeAgeAssurance>("AmbleAgeAssurance");
  // A missing module on a supported platform is never interpreted as an exemption.
  if (!native) {
    return {
      checkAccess: async () => ({ status: "unavailable" }),
      requestConsent: async () => ({ status: "unavailable" }),
    };
  }
  return {
    checkAccess: () => native.checkAccess(),
    requestConsent: () => native.requestConsent(),
    checkBackgroundAccess: () =>
      native.checkBackgroundAccess?.() ?? Promise.resolve({ status: "unavailable" }),
    subscribe(callback) {
      const listener = native.addListener("onAgeAssuranceChanged", callback);
      return () => listener.remove();
    },
  };
}
