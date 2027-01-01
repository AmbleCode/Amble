import { Alert } from "react-native";
import { isNative } from "@/constants/platform";

/** Tell the person something. React Native's `Alert.alert` does nothing on web and desktop. */
export function showMessage(title: string, message: string): void {
  if (isNative) {
    Alert.alert(title, message);
    return;
  }
  globalThis.alert?.(`${title}\n\n${message}`);
}
