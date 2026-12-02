// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { BackHandler, Platform } from "react-native";
import type { BackPressSource } from "./visibility-tracker";

// The visibility tracker subscribes only while a sheet is presented and has a
// controller. Track that existing subscription lifetime, not a second modal stack.
let presentedSheetSubscriptions = 0;

/** Whether a presented sheet currently owns Android Back ahead of its content. */
export function hasPresentedSheetBackHandler(): boolean {
  return Platform.OS === "android" && presentedSheetSubscriptions > 0;
}

/**
 * Android's hardware Back press.
 *
 * iOS and web have no such press, and `react-native-web`'s `BackHandler` logs an error as soon as
 * anything subscribes, so nothing is registered off Android.
 */
export const systemBackPress: BackPressSource = {
  subscribe(onBackPress) {
    if (Platform.OS !== "android") return () => {};
    let removed = false;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (removed) return false;
      return onBackPress();
    });
    presentedSheetSubscriptions += 1;
    return () => {
      if (removed) return;
      removed = true;
      presentedSheetSubscriptions -= 1;
      subscription.remove();
    };
  },
};
