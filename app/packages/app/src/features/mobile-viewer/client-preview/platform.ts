import { getDesktopHost } from "@/desktop/host";
import type { ClientPreviewBridge } from "./contracts";
import { getBrowserUserBridge } from "./browser";
import type { NativePreviewDiagnosticObserver } from "@getpaseo/client/native-preview";
import { getHostedNativeSimulatorBridge } from "./native-browser";
import type { NativeSimulatorBridge } from "./contracts";
import { protectPreviewBridge } from "./safety-bridge";

export function getClientPreviewBridge(
  observe?: NativePreviewDiagnosticObserver,
): ClientPreviewBridge | undefined {
  return protectPreviewBridge(getDesktopHost()?.clientPreview ?? getBrowserUserBridge(observe));
}

export function getNativeSimulatorBridge(
  observe?: NativePreviewDiagnosticObserver,
): NativeSimulatorBridge | undefined {
  return getClientPreviewBridge(observe) ?? getHostedNativeSimulatorBridge(observe);
}
