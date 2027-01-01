import { Alert } from "react-native";
import { isNative } from "@/constants/platform";
import { getDesktopHost } from "@/desktop/host";

/** Tell the person something. React Native's `Alert.alert` does nothing on web and desktop. */
export function showMessage(title: string, message: string): void {
  if (isNative) {
    Alert.alert(title, message);
    return;
  }
  const ask = getDesktopHost()?.dialog?.ask;
  if (ask) {
    // `window.alert` titles its dialog with the storage name of the app, which is not "Amble".
    void ask(`${title}\n\n${message}`, { title: "Amble", acknowledge: true, kind: "info" });
    return;
  }
  globalThis.alert?.(`${title}\n\n${message}`);
}
