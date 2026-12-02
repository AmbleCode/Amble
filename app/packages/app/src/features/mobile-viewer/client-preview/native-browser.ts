import { createNativeSimulatorViewerOwner } from "./simulator-native-owner";
import { connectSimulatorBridge } from "./simulator-bridge";
import { openNativeChannel } from "./native-channel.web";
import type { SavedStreamConnection } from "./browser-channel";
import type { NativeSimulatorBridge } from "./contracts";
import type { NativePreviewDiagnosticObserver } from "@getpaseo/client/native-preview";
import {
  registerRemotePreviewCleanup,
  resolveNativeRemotePreview,
} from "@/features/remote-routes/remote-access/client/index";

function watchBrowserNative(close: () => void): () => void {
  const unwatch = registerRemotePreviewCleanup(async () => close());
  const hidden = () => {
    if (document.visibilityState !== "visible") close();
  };
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", close);
  return () => {
    unwatch();
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", close);
  };
}

/** Saved app-only context refreshes the same proof on every identity/channel open. */
export function openSavedNativeBrowserChannel(
  record: SavedStreamConnection,
  signal?: AbortSignal,
  observe?: NativePreviewDiagnosticObserver,
) {
  const share = record.nativePreview;
  if (!share) throw new Error("PREVIEW_ACCESS_DENIED");
  return openNativeChannel(record.offer, signal, {
    credential: record.credential,
    browserDeviceId: record.connectionId,
    target: share.target,
    targetId: share.scope.targetId,
    grant: share.scope.grant,
    expectedProjectId: share.scope.projectId,
    observe,
  });
}

/** A scoped app-only owner has no remote owner resolver or management facade. */
export async function connectSavedBrowserNative(
  record: SavedStreamConnection,
  signal: AbortSignal,
  observe?: NativePreviewDiagnosticObserver,
) {
  if (!record.nativePreview) throw new Error("PREVIEW_ACCESS_DENIED");
  const owner = createNativeSimulatorViewerOwner({
    connections: async () => [record],
    background: watchBrowserNative,
    observe,
  });
  return connectSimulatorBridge(owner.bridge, record.connectionId, signal);
}

let hostedOwner: ReturnType<typeof createNativeSimulatorViewerOwner> | undefined;

/** Developer native preview uses only an existing saved remote owner identity. */
export function getHostedNativeSimulatorBridge(
  observe?: NativePreviewDiagnosticObserver,
): NativeSimulatorBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (hostedOwner ??= createNativeSimulatorViewerOwner({
    connections: async () => [],
    remoteConnection: resolveNativeRemotePreview,
    background: watchBrowserNative,
    observe,
  })).bridge;
}
