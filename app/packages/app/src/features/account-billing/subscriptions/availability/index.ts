import { Platform } from "react-native";

/** Build-time review switch; entitlement and purchase authorization remain server-owned. */
export function areInAppSubscriptionsEnabled(): boolean {
  return Platform.OS !== "ios" || process.env.EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED !== "true";
}
