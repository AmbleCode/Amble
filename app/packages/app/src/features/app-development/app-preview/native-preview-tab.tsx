import MonitorPlay from "lucide-react-native/icons/monitor-play";
import { useCallback } from "react";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import {
  createFixedBrowserViewport,
  createWorkspaceBrowser,
  getBrowserRecord,
  useBrowserStore,
} from "@/desktop/browser/store";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { useWorkspace } from "@/stores/session-store-hooks";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel, type PanelDescriptorContext } from "@/panels/panel-registry";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type { NativePreviewTarget } from "@getpaseo/protocol/native-preview-control";
import { generateMessageId } from "@/types/stream";
import { usePreviewTabStateWriter } from "./tab-state";
import { useDetectedPreviewLayout } from "./use-preview-layout";
import { NativePreviewScreen } from "./native-preview-screen";
import { UnifiedPreviewFrame, useUnifiedScriptSurface } from "./unified-preview";
import {
  readUnifiedPreviewState,
  withUnifiedPreviewLayout,
  withUnifiedPreviewScriptBrowserId,
  type PreviewLayout,
  type PreviewSide,
} from "./unified-preview-state";

export function createNativePreviewTabTarget() {
  return { kind: "native_preview" as const, previewId: generateMessageId() };
}

/** Script guests keep the mobile viewport the deferred preview already opens with. */
const SCRIPT_PREVIEW_VIEWPORT = () => createFixedBrowserViewport(390, 844);

/**
 * A saved native preview tab. It keeps its own preview identity — the same
 * simulator, screen and reservation as before — and gains the shared Script side.
 * Selecting Script creates one script guest and reuses it; the native screen stays
 * mounted and keeps running behind the switch.
 */
function NativePreviewTab() {
  const { workspace: ref, target, state, openFileInWorkspace } = usePaneContext();
  const { serverId, workspaceId } = ref;
  const openSource = useCallback(
    (location: WorkspaceFileLocation) =>
      openFileInWorkspace({ location, disposition: "preferred" }),
    [openFileInWorkspace],
  );
  const workspace = useWorkspace(serverId, workspaceId);
  const updateTab = usePreviewTabStateWriter();
  const detected = useDetectedPreviewLayout({ serverId, workspaceId, enabled: isWeb });
  const ScriptSurface = useUnifiedScriptSurface();
  const compact = useIsCompactFormFactor();
  // Native is the legacy fallback while detection is loading.
  const stored = readUnifiedPreviewState(state);
  const { scriptBrowserId } = stored;
  const layout = stored.layout ?? detected.layout ?? "native";
  const projectId = workspace?.projectId;
  const previewId = target.kind === "native_preview" ? target.previewId : null;
  const selectLayout = useCallback(
    (next: PreviewLayout) => {
      updateTab((current) => withUnifiedPreviewLayout(current, next));
    },
    [updateTab],
  );
  const onTargetChange = useCallback(
    (selected: NativePreviewTarget | undefined) => {
      if (!selected) return;
      updateTab((current) => {
        const saved =
          current && typeof current === "object" && !Array.isArray(current) ? current : {};
        return saved.nativeLabel === selected.label
          ? (current ?? {})
          : { ...saved, nativeLabel: selected.label };
      });
    },
    [updateTab],
  );
  const onSideShown = useCallback(
    (side: PreviewSide) => {
      if (!isWeb || side !== "script" || !projectId || !previewId) return;
      updateTab((current) => {
        const saved = readUnifiedPreviewState(current);
        if (saved.scriptBrowserId && getBrowserRecord(saved.scriptBrowserId)) return current ?? {};
        const object =
          current && typeof current === "object" && !Array.isArray(current) ? current : {};
        const savedServiceUrl =
          typeof object.serviceUrl === "string" ? object.serviceUrl : undefined;
        const { browserId } = createWorkspaceBrowser({
          initialUrl: savedServiceUrl ?? "about:blank",
        });
        useBrowserStore.getState().setBrowserViewport(browserId, SCRIPT_PREVIEW_VIEWPORT());
        return {
          ...withUnifiedPreviewScriptBrowserId(current, browserId),
          awaitingStart: !savedServiceUrl,
        };
      });
    },
    [previewId, projectId, updateTab],
  );
  const showNative = useCallback(() => selectLayout("native"), [selectLayout]);
  const renderNative = useCallback(() => {
    if (!projectId || !previewId) return null;
    return (
      <NativePreviewScreen
        key={`${serverId}:${workspaceId}:${projectId}:${previewId}`}
        serverId={serverId}
        workspaceId={workspaceId}
        projectId={projectId}
        previewId={previewId}
        onTargetChange={onTargetChange}
        onOpenSource={openSource}
      />
    );
  }, [onTargetChange, previewId, projectId, serverId, workspaceId, openSource]);
  const renderScript = useCallback(
    () =>
      scriptBrowserId && ScriptSurface ? (
        <ScriptSurface
          key={JSON.stringify([serverId, workspaceId, projectId])}
          browserId={scriptBrowserId}
          onShowNative={detected.hasNative ? showNative : undefined}
        />
      ) : null,
    [
      detected.hasNative,
      projectId,
      scriptBrowserId,
      ScriptSurface,
      serverId,
      showNative,
      workspaceId,
    ],
  );
  if (!projectId || !previewId) return null;
  // Native clients keep their existing simulator screen and separate app viewer;
  // their BrowserPane cannot display a script guest inside this tab.
  if (!isWeb) return renderNative();
  return (
    <UnifiedPreviewFrame
      compact={compact}
      layout={layout}
      onLayoutChange={selectLayout}
      onSideShown={onSideShown}
      renderNative={renderNative}
      renderScript={renderScript}
    />
  );
}

function useNativePreviewDescriptor(
  _target: { kind: "native_preview"; previewId: string },
  context: PanelDescriptorContext,
) {
  const key = buildWorkspaceTabPersistenceKey(context);
  const fullLabel = useWorkspaceLayoutStore((store) => {
    const layout = key ? store.layoutByWorkspace[key] : undefined;
    const state =
      layout && collectAllTabs(layout.root).find((tab) => tab.tabId === context.tabId)?.state;
    if (!state || typeof state !== "object" || Array.isArray(state)) return undefined;
    return typeof state.nativeLabel === "string" ? state.nativeLabel : undefined;
  });
  const parts = fullLabel?.split("/").map((part) => part.trim());
  const label = parts && parts.length > 2 ? parts.slice(-2).join(" / ") : fullLabel || "Preview";
  return {
    label,
    subtitle: "Preview",
    tooltip: fullLabel || label,
    titleState: "ready" as const,
    icon: MonitorPlay,
    statusBucket: null,
  };
}

export const nativePreviewPanelRegistration = definePanel("native_preview", {
  component: NativePreviewTab,
  useDescriptor: useNativePreviewDescriptor,
  presentation: {
    label: () => "Preview",
    subtitle: () => "The app in a browser, a simulator or both",
    tooltip: () => "Preview",
    icon: MonitorPlay,
  },
});
