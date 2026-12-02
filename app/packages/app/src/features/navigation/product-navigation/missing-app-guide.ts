import type { Alert } from "react-native";
import type { ToastApi } from "@/components/toast-host";

const steps =
  "Create or add an app in this project. Then open Start commands in the app tools, choose Detect preview under App start scripts, review the commands, tap Add to draft, and Save. After that, tap App to start it.";

export function presentMissingAppGuide(input: {
  native: boolean;
  alert: typeof Alert.alert;
  showToast: ToastApi["show"];
  openSetup(): void;
}) {
  if (!input.native) {
    input.showToast(steps, { variant: "info", durationMs: null });
    input.openSetup();
    return;
  }
  input.alert("No app connected", steps, [
    { text: "Later", style: "cancel" },
    { text: "Open app tools", onPress: input.openSetup },
  ]);
}
