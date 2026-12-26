import type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";
import { Platform } from "react-native";
import type {
  PreviewQuickAccessAction,
  PreviewQuickAccessPayload,
  PreviewWorkspaceRequest,
  PreviewPresentationOptions,
} from "./contracts";
import { getClientPreviewBridge } from "./platform";
import { phonePreviewV1Unavailable } from "./phone-v1";
export { createRemotePreviewSharing } from "./owner-sharing";
export type { PreviewSharingPort } from "./owner-sharing";
export { ReceivedAppsScreen } from "./section";
export { ViewerHome } from "./viewer-home";
export { ViewerDesktopSection } from "./viewer-desktop";
export { SharedWithYouSection, useSavedSharedApps } from "./shared-with-you";
export type { SavedSharedAppsStatus } from "./shared-with-you";
export { SharedAppTile, SHARED_APP_SCOPE_NOTICE } from "./shared-app-tile";
export { HostedSharedNativeViewer } from "./hosted-native-viewer";
export {
  APP_LIBRARY_CONTENT_MAX_WIDTH,
  APP_LIBRARY_FOCUSED_MAX_WIDTH,
  APP_LIBRARY_ICON_SIZE,
  APP_LIBRARY_MAX_COLUMNS,
  APP_LIBRARY_MIN_COLUMNS,
  resolveAppLibraryLayout,
} from "./app-library-layout";
export type { AppLibraryTier } from "./app-library-layout";
export {
  orderAppLibraryConnections,
  useAppLibraryPins,
  useAppLibraryRecents,
} from "./app-library-pins";
export { classifyViewerRecovery, extractPreviewCode } from "./viewer-recovery-model";
export type { ViewerRecoveryKind, ViewerRecoveryState } from "./viewer-recovery-model";
export { ViewerRecoveryNotice } from "./viewer-recovery";
export type { ClientPreviewBridge, ClientPreviewOffer, PreviewAccountGrantSync } from "./contracts";
export { previewEnrollmentDiagnostic } from "./enrollment-diagnostic";
export type { PreviewEnrollmentCode, PreviewEnrollmentStage } from "./enrollment-diagnostic";
export type { PreviewLanState, PreviewLanConfiguration } from "./contracts";
export { clientPreviewInvitationLink, parseClientPreviewInvitation } from "./invitation";
export type { ClientPreviewInvitation } from "./invitation";
export { getClientPreviewBridge, getNativeSimulatorBridge } from "./platform";
export type { NativeSimulatorBridge } from "./contracts";
export { AccountPreviewRestoreWatch } from "./account-preview-watch";
export {
  phonePreviewV1Unavailable,
  PHONE_PROJECT_PREVIEW_V1_MESSAGE,
  PHONE_SHARED_APP_V1_MESSAGE,
} from "./phone-v1";
export async function openRemotePreview(
  remote: {
    serverId: string;
    workspaceId: string;
    scriptName: string;
  },
  options?: PreviewPresentationOptions,
): Promise<void> {
  if (phonePreviewV1Unavailable(Platform.OS, "project"))
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  const bridge = getClientPreviewBridge();
  if (!bridge) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  if (await bridge.present?.(remote, options)) return;
  await bridge.open({
    connectionId: "",
    browserId: "",
    remote,
    expanded: options?.expanded,
    ...(options?.initialPath !== undefined ? { initialPath: options.initialPath } : {}),
    ...(options?.replaceExisting ? { replaceExisting: true } : {}),
  });
}

/** Navigation requests originate in native chrome, never in untrusted preview content. */
export function subscribePreviewWorkspaceRequests(
  listener: (request: PreviewWorkspaceRequest) => void,
): () => void {
  return getClientPreviewBridge()?.onWorkspaceRequest?.(listener) ?? (() => {});
}
export type { PreviewWorkspaceRequest } from "./contracts";
export type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";

/** Ask the admitted native viewer to capture its viewport. Resolves false when the
 * platform has no capture path; the capture itself arrives as a `screenshot`
 * workspace request so every consumer keeps the existing attachment boundary.
 */
export async function capturePreviewViewport(): Promise<boolean> {
  return (await getClientPreviewBridge()?.capture?.()) ?? false;
}

/**
 * Close the retained viewer when it belongs to `serverId` (any viewer when
 * omitted). The mobile host selection uses this; it never grants or revokes
 * host authorization, which the host enforces independently.
 */
export async function closeActivePreview(input?: { serverId?: string }): Promise<void> {
  await getClientPreviewBridge()?.closeActive?.(input);
}

/** True when this platform can capture the preview viewport at all. */
export function canCapturePreviewViewport(): boolean {
  return getClientPreviewBridge()?.canCapture?.() ?? false;
}

export function subscribePreviewDiagnostics(
  listener: (entry: PreviewDiagnosticEntry) => void,
): () => void {
  return getClientPreviewBridge()?.onDiagnostic?.(listener) ?? (() => {});
}

export function getPreviewDiagnostics(): readonly PreviewDiagnosticEntry[] {
  return getClientPreviewBridge()?.previewDiagnostics?.() ?? [];
}

export {
  parsePreviewQuickAccessAction,
  sanitizePreviewQuickAccessPayload,
  serializePreviewQuickAccessPayload,
} from "./quick-access";
export { PREVIEW_QUICK_ACCESS_LIMITS } from "./contracts";
export type {
  PreviewQuickAccessAction,
  PreviewQuickAccessPayload,
  PreviewQuickAccessProject,
} from "./contracts";

/**
 * Push bounded display data to the admitted developer viewer. A payload outside the
 * contract is dropped rather than truncated, so the viewer never renders half a list.
 */
export function updatePreviewQuickAccess(payload: PreviewQuickAccessPayload): void {
  getClientPreviewBridge()?.updateQuickAccess?.(payload);
}

/** Quick-access actions originate in native chrome, never in untrusted preview content. */
export function subscribePreviewQuickAccessActions(
  listener: (action: PreviewQuickAccessAction) => void,
): () => void {
  return getClientPreviewBridge()?.onQuickAccessAction?.(listener) ?? (() => {});
}

/** Resume the actual retained service, without selecting a different workspace script. */
export async function presentWorkspacePreview(
  workspace: {
    serverId: string;
    workspaceId: string;
  },
  options?: PreviewPresentationOptions,
): Promise<boolean> {
  if (phonePreviewV1Unavailable(Platform.OS, "project")) return false;
  return (await getClientPreviewBridge()?.presentWorkspace?.(workspace, options)) ?? false;
}
export { SimulatorView } from "./simulator-view";
export type { SimulatorViewControls, SimulatorFooterState } from "./simulator-view";
export { connectSimulatorBridge } from "./simulator-bridge";
export { usePairLinkIntake } from "./pair-link-intake";
