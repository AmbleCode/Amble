// Amble composition; the workspace owns the tabs, browser guests and persisted layout.
import { useMemo } from "react";
import {
  collectAllTabs,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
  type WorkspaceLayout,
} from "@/stores/workspace-layout-store";
import { isStudioTab } from "./presentation";
import {
  useExplorerPlacementStore,
  type ExplorerSide,
} from "@/features/navigation/explorer-layout";
export type { RemoteStudioTarget } from "./remote-studio";
export {
  isStudioTab,
  StudioPresentation,
  useStudioCorner,
  useStudioExpansion,
  useStudioSidePanel,
} from "./presentation";

// Publish the startup API before the re-exports below. A browser-pane module
// imported from this entry can cycle back here; defining this binding first
// keeps `startProjectPreview` available while that cycle resolves.
export {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
  prepareProjectPreview,
  selectPreviewService,
  startProjectPreview,
  type PreparedPreview,
  type PreviewClient,
} from "./startup";

// Native preview surfaces are exported from ./native/index; importing them here
// closes a cycle through the browser pane and leaves startProjectPreview undefined.
export {
  UNIFIED_PREVIEW_LAYOUT_OPTIONS,
  UNIFIED_PREVIEW_NAV_TEST_ID,
  UnifiedPreviewFrame,
  UnifiedPreviewLayoutSwitch,
  UnifiedScriptSurfaceProvider,
  unifiedPreviewLayoutTestId,
  useUnifiedScriptSurface,
  type UnifiedScriptSurfaceComponent,
  type UnifiedScriptSurfaceProps,
} from "./unified-preview";
export {
  collectPreviewTabResources,
  readStoredNativePreviewId,
  readStoredScriptBrowserId,
  type PreviewTabResources,
} from "./unified-preview-resources";
export {
  parseUnifiedPreviewMode,
  readUnifiedPreviewState,
  withNativeSelected,
  withUnifiedPreviewLayout,
  withAutoStarted,
  parsePreviewLayout,
  withUnifiedPreviewNativeId,
  withUnifiedPreviewScriptBrowserId,
  type PreviewLayout,
  type PreviewSide,
  type UnifiedPreviewMode,
  type UnifiedPreviewState,
} from "./unified-preview-state";
export {
  PreviewCustomDimensions,
  PreviewDimensionsPicker,
  usePreviewDimensions,
  type PreviewDimensions,
} from "./dimensions";
export {
  DEVICE_SIZE_PRESETS,
  foldLayoutForViewport,
  type DeviceSizeId,
  type DeviceSizePreset,
  type FoldLayout,
} from "./device-sizes";
export { PreviewVerificationSheet } from "./verification";
export { useProjectTestsAction } from "./tests-button";
export { RemoteStudioSession } from "./remote-studio";
export { RemoteStudioStatus } from "./remote-studio-status";
export { resolveStoredStudioServiceTarget } from "./stored-service-target";
export { HostedRenderedViewer } from "./hosted-rendered-viewer";
export type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";
export { getStudioPreviewBridge, installStudioPreviewBridge } from "./browser-bridge";
export {
  getIdeStreamBridge,
  IDE_STREAM_SCRIPT,
  IDE_STREAM_VIEWPORT,
  mayStreamIde,
} from "./ide-stream";
export type { RemoteStudioBridge } from "./remote-studio";
export { MobileDevelopmentIndicator } from "./mobile-development";
export {
  WorkspacePreviewPicker,
  WorkspacePreviewPickerTrigger,
  isWorkspacePreviewPickerVisible,
  PreviewTargetsPanel,
  usePreviewTargetName,
  parsePreviewViewport,
} from "./targets";

export function getStudioSourcePaneId(
  workspaceKey: string,
  isCompact: boolean,
): string | undefined {
  if (isCompact) return undefined;
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  if (!layout) return undefined;
  const studio = collectAllTabs(layout.root).find(isStudioTab);
  return studio ? findPaneContainingTab(layout.root, studio.tabId)?.id : undefined;
}

/**
 * An explicit workspace choice wins; otherwise Studio uses the left edge, other work uses right.
 *
 * Takes the layout instead of reading the store so a caller already subscribed to it re-renders
 * when Studio opens or closes. `getStudioSourcePaneId` reads the store, so a caller that only
 * needs the side would keep a stale value.
 */
export function resolveExplorerSidebarSide(input: {
  layout: WorkspaceLayout | null;
  isCompact: boolean;
  preferredSide?: ExplorerSide;
}): "left" | "right" {
  if (input.isCompact) return "right";
  if (input.preferredSide) return input.preferredSide;
  if (!input.layout) return "right";
  const studio = collectAllTabs(input.layout.root).find(isStudioTab);
  return studio && findPaneContainingTab(input.layout.root, studio.tabId) ? "left" : "right";
}

/** Reactive `resolveExplorerSidebarSide` for a workspace route. */
export function useExplorerSidebarSide(input: {
  workspaceKey: string | null;
  isCompact: boolean;
}): "left" | "right" {
  const layout = useWorkspaceLayoutStore((state) =>
    input.workspaceKey ? (state.layoutByWorkspace[input.workspaceKey] ?? null) : null,
  );
  const preferredSide = useExplorerPlacementStore((state) =>
    input.workspaceKey ? state.sideByWorkspace[input.workspaceKey] : undefined,
  );
  return useMemo(
    () => resolveExplorerSidebarSide({ layout, isCompact: input.isCompact, preferredSide }),
    [input.isCompact, layout, preferredSide],
  );
}

export { openStudioPreview, openDeferredPreview, closeStudioPreviewsForHost } from "./open-preview";
export { PreviewStartPanel } from "./start-app";
export { NativePreviewSheet } from "./native-preview-sheet";
export { useNativePreviewSheet } from "./use-native-preview-sheet";

export { launchWorkspacePreview, type LaunchWorkspacePreviewInput } from "./launch-preview";
export { useStudioPreviewStarting } from "./starting-preview";
export { PreviewSplash } from "./preview-splash";
export { usePreviewSplashVisible } from "./use-preview-splash";
export { useScriptPreviewLaunch } from "./script-launch";

export {
  isViewablePreviewUrl,
  classifyPreviewScreenChange,
  applyPreviewScreenChange,
  initialPreviewScreenState,
  isPreviewScreenBlockCode,
  PREVIEW_FULL_GRANT,
  type PreviewViewerGrant,
  type PreviewScreenChange,
  type PreviewScreenChangeKind,
  type PreviewScreenBlockCode,
  type PreviewScreenState,
} from "./screen-transitions";

export { StudioToolbar } from "./toolbar";
export { PreviewFeedbackButton } from "./feedback-button";

export { useAppDiagnosis } from "./diagnosis";
export { attachViewportScreenshot, attachAgentNote } from "./screenshot";
export { useAttachScreenshot } from "./use-attach-screenshot";
export { usePreviewCaptureStore, type PreviewHeldCapture } from "./preview-capture";
export { PreviewScreenshotListener } from "./screenshot-listener";
export { PreviewErrorCodes } from "./preview-errors";
export {
  cancelPreviewScreenshot,
  requestPreviewScreenshot,
  type PreviewScreenshotMode,
} from "./screenshot-mode";
export {
  clampCropRect,
  fitCropSize,
  fullCropRect,
  normalizeDragRect,
  scaleCropRect,
  MIN_CROP_SIZE,
  type CropRect,
  type CropSize,
} from "./screenshot-crop";
export { ScreenshotCropSheet } from "./screenshot-crop-sheet";

export { ExpandedPreviewControls } from "./expanded-controls";

export { usePreviewDefaultScript, usePreviewDefaultScriptHydrated } from "./default-script";
export { useDetectedPreviewLayout } from "./use-preview-layout";
export { usePreviewTabStateWriter } from "./tab-state";
export { useWorkspaceCommandSelection } from "./commands/selection";
