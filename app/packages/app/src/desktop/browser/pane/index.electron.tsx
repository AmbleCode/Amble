// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import { buildBrowserPageAttachment, READ_SELECTION_SCRIPT } from "@/attachments/browser-page";
import { useStableEvent } from "@/hooks/use-stable-event";
import {
  ExpandedPreviewControls,
  PreviewCustomDimensions,
  PreviewDimensionsPicker,
  useStudioExpansion,
  usePreviewDimensions,
  type PreviewDimensions,
  DEVICE_SIZE_PRESETS,
  foldLayoutForViewport,
  type DeviceSizeId,
  type DeviceSizePreset,
  type FoldLayout,
} from "@/features/app-development/app-preview";
import type { BrowserAppNavigation, RenderBrowserAppControls } from "./app-controls";
import { renderSplitDisplayFrame } from "./split-display-frame";
import { findBrowserDevicePreset } from "@getpaseo/protocol/browser-automation/device-presets";
import { useDeviceEmulation } from "./use-device-emulation";
import { resolvePaneSessionProfile } from "./session-profile";
import { useDisplayFeature } from "./use-display-feature";
import { usePreviewSizeMemory } from "./use-preview-size-memory";
import { BrowserFindBar } from "./find-bar";
import { useFindInPage } from "./use-find-in-page";
import { usePageZoom } from "./use-page-zoom";
import { findShortcutPlatform, isFindShortcut } from "@/pane-find";
import { BrowserSignInBar } from "./sign-in-bar";
import { AddressSuggestions } from "./address-suggestions";
import { useAddressField, useRecordVisits } from "./use-address-field";
import { useBrowserSignIn } from "./use-sign-in";
import type { BrowserRecord, PreviewSizeScope } from "@/desktop/browser/store";
export type { BrowserAppNavigation, RenderBrowserAppControls } from "./app-controls";
import {
  PREVIEW_TOOLBAR_CONTROL_HEIGHT,
  PreviewToolbarRow,
} from "@/features/app-development/app-preview/toolbar-layout";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ComponentProps,
  type RefObject,
  type ReactNode,
  createElement,
} from "react";
import { createPortal } from "react-dom";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  EditingTextInput as TextInput,
  type EditingTextInputHandle,
} from "@/components/ui/text-input";
import { FormTextInput } from "@/components/ui/form-field";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Camera from "lucide-react-native/icons/camera";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Monitor from "lucide-react-native/icons/monitor";
import MousePointer2 from "lucide-react-native/icons/mouse-pointer-2";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import X from "lucide-react-native/icons/x";
import { StyleSheet, useUnistyles, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { DEFAULT_PAGE_ZOOM, type PageZoomAction } from "../page-zoom/model";
import * as Clipboard from "expo-clipboard";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  BrowserProfilesModal,
  BrowserProfilesToolbarAction,
  resolveBrowserIdentity,
  type BrowserIdentity,
  type BrowserProfileSwitchTarget,
} from "@/features/browser-access/browser-profiles";
import { ICON_SIZE } from "@/styles/theme";
import { useRecordedChecks } from "@/features/verification/recorded-checks";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeClient, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  createServiceKeepAliveThrottle,
  serviceForUrl,
  stoppedServiceForReload,
  waitForReloadService,
} from "./service-reload";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/contexts/toast-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  buildWorkspaceAttachmentScopeKey,
  useWorkspaceAttachments,
  useWorkspaceAttachmentsStore,
} from "@/attachments/workspace-attachments-store";
import type { AttachmentMetadata, BrowserElementAttachment } from "@/attachments/types";
import { persistAttachmentFromDataUrl } from "@/attachments/service";
import { defaultHostAppearance, resolveHostIcon } from "@/hosts/appearance";
import { HostIconGlyph } from "@/hosts/host-icon-glyph";
import { getOverlayRoot } from "@/lib/overlay-root";
import { useElementBounds } from "@/lib/use-element-bounds";
import { useHosts } from "@/runtime/host-runtime";
import { STATUS_INDICATOR_FILLED_DOT_SIZE } from "@/utils/status-indicator-geometry";
import {
  getDesktopHost,
  isElectronRuntime,
  type DesktopBrowserShortcutEvent,
} from "@/desktop/host";
import {
  type BrowserViewport,
  createFixedBrowserViewport,
  normalizeWorkspaceBrowserUrl,
  RESPONSIVE_BROWSER_VIEWPORT,
  useBrowserStore,
} from "@/desktop/browser/store";
import {
  applyInactiveBrowserWebviewViewport,
  getResidentBrowserWebviewPartition,
  prepareBrowserWebview,
  presentBrowserWebview,
  rememberBrowserWebviewSize,
  releaseResidentBrowserWebview,
  removeResidentBrowserWebview,
  takeResidentBrowserWebview,
  getResidentBrowserWebview,
  replaceResidentBrowserProfile,
} from "../resident-webviews";
import { useHostBrowserProxy, type BrowserProxyPaneState } from "../proxy";
import { isAgentInputMovingFocus } from "../automation/focus-guard";
import {
  createElementSelectorController,
  resolveElementInspectorSupport,
  ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE,
  type BrowserElementSelection,
  type ElementSelectorOutcome,
} from "@/features/app-development/element-inspector";
import {
  createInertPreviewTransport,
  createPreviewTransport,
  elementTarget,
  surfaceTarget,
  visualTokensFromTheme,
  VisualControlsSheet,
  type ElementTarget,
  type PreviewStyleTransport,
  type VisualChangeSet,
  type VisualTarget,
} from "@/features/app-development/visual-controls";
import {
  attachPreviewErrorEvidence,
  isLocalPreviewHost,
} from "@/features/app-development/preview-error-evidence";
import {
  captureSourceSelection,
  SourceEditModel,
  SourceEditHost,
  isSupportedSourceHost,
  isSourcePreviewPrivate,
  canReviewSource,
  sourceApplyAction,
  type GuestSelection,
} from "@/features/app-development/visual-source-edit";

type ElectronWebview = HTMLElement & {
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  stop?: () => void;
  getWebContentsId(): number;
  loadURL?: (url: string) => Promise<void>;
  getURL?: () => string;
  getTitle?: () => string;
  isLoading?: () => boolean;
  executeJavaScript?: (code: string) => Promise<unknown>;
  focus?: () => void;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
};

interface BrowserElementAnnotation {
  comment: string;
}

const RESPONSIVE_DEVICE_LABEL_KEY = "workspace.browser.devices.responsive";

// The preview surface the visual-controls transport resolves in the host
// document. `webviewWrap` carries this as `data-visual-surface="browser"`.
const VISUAL_CONTROLS_SURFACE_ID = "browser";
const VISUAL_CONTROLS_SURFACE_DATA_SET = { visualSurface: VISUAL_CONTROLS_SURFACE_ID };

const ERR_ABORTED = -3;
const ALLOWED_BROWSER_PROTOCOLS = new Set(["http:", "https:"]);

function truncateText(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength).trim()}...` : value;
}

function getWebviewLoadErrorMessage(event: Event, failedToLoadLabel: string): string | null {
  const details = event as Event & {
    errorCode?: unknown;
    errorDescription?: unknown;
    isMainFrame?: unknown;
    validatedURL?: unknown;
  };
  if (details.isMainFrame === false || details.errorCode === ERR_ABORTED) {
    return null;
  }

  const description =
    typeof details.errorDescription === "string" && details.errorDescription.trim()
      ? details.errorDescription.trim()
      : failedToLoadLabel;
  const url =
    typeof details.validatedURL === "string" && details.validatedURL.trim()
      ? details.validatedURL.trim()
      : null;

  return url ? `${description}: ${url}` : description;
}

function getLoadUrlRejectionMessage(error: unknown, failedToLoadLabel: string): string | null {
  if (error instanceof Error && error.message.trim()) {
    if (error.message.includes("ERR_ABORTED") || error.message.includes("ERR_BLOCKED_BY_CLIENT")) {
      return null;
    }
    return error.message.trim();
  }
  if (typeof error === "string" && error.trim()) {
    if (error.includes("ERR_ABORTED") || error.includes("ERR_BLOCKED_BY_CLIENT")) {
      return null;
    }
    return error.trim();
  }
  return failedToLoadLabel;
}

function getUnsafeNavigationMessage(
  url: string,
  labels: { invalidUrl: string; unsupportedProtocol: (protocol: string) => string },
): string | null {
  try {
    const parsed = new URL(url);
    if (ALLOWED_BROWSER_PROTOCOLS.has(parsed.protocol) || parsed.href === "about:blank") {
      return null;
    }
    return labels.unsupportedProtocol(parsed.protocol);
  } catch {
    return labels.invalidUrl;
  }
}

function formatElementAttachment(
  selection: BrowserElementSelection,
  annotation?: BrowserElementAnnotation,
): string {
  const textPreview = truncateText(selection.text.trim(), 200);
  const html = truncateText(selection.outerHTML.trim(), 800);
  const parts: string[] = [];

  if (selection.reactSource?.fileName) {
    const loc = [
      selection.reactSource.fileName,
      selection.reactSource.lineNumber != null ? `:${selection.reactSource.lineNumber}` : "",
      selection.reactSource.columnNumber != null ? `:${selection.reactSource.columnNumber}` : "",
    ].join("");
    parts.push(`source: ${selection.reactSource.componentName ?? selection.tag} @ ${loc}`);
  }

  parts.push(`selector: ${selection.selector}`);

  if (textPreview) {
    parts.push(`text: ${JSON.stringify(textPreview)}`);
  }

  parts.push(`size: ${selection.boundingRect.width}x${selection.boundingRect.height}`);

  const keyStyles = Object.entries(selection.computedStyles)
    .filter(([key]) =>
      ["display", "position", "font-size", "color", "background-color"].includes(key),
    )
    .map(([key, value]) => `${key}: ${value}`)
    .join("; ");
  if (keyStyles) {
    parts.push(`styles: ${keyStyles}`);
  }

  if (selection.parentChain.length > 0) {
    parts.push(`parents: ${selection.parentChain.slice(0, 3).join(" > ")}`);
  }

  const comment = annotation?.comment.trim();
  if (comment) {
    parts.push(`feedback: ${comment}`);
  }

  return [
    `<browser-element url="${selection.url}">`,
    parts.map((part) => `  ${part}`).join("\n"),
    `  html: ${html}`,
    `</browser-element>`,
  ].join("\n");
}

function buildBrowserElementAttachment(
  selection: BrowserElementSelection,
  annotation?: BrowserElementAnnotation,
  screenshot?: AttachmentMetadata,
): BrowserElementAttachment {
  const comment = annotation?.comment.trim();
  return {
    url: selection.url,
    selector: selection.selector,
    tag: selection.tag,
    text: selection.text,
    outerHTML: truncateText(selection.outerHTML, 2000),
    computedStyles: selection.computedStyles,
    boundingRect: selection.boundingRect,
    reactSource: selection.reactSource,
    parentChain: selection.parentChain,
    children: selection.children,
    ...(comment ? { comment } : {}),
    ...(screenshot ? { screenshot } : {}),
    formatted: formatElementAttachment(selection, annotation),
  };
}

function buildBrowserAttachmentScopeKey(input: {
  cwd: string | null;
  serverId: string;
  workspaceId: string;
}): string | null {
  if (!input.cwd) {
    return null;
  }
  return buildWorkspaceAttachmentScopeKey({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    cwd: input.cwd,
  });
}

function executeWebviewJavaScript(webview: ElectronWebview, code: string): Promise<unknown> {
  if (!webview.isConnected) {
    return Promise.resolve(null);
  }
  try {
    return webview.executeJavaScript?.(code) ?? Promise.resolve(null);
  } catch (error) {
    return Promise.reject(error);
  }
}

function ignoreWebviewJavaScriptError() {}

interface BrowserAnnotationMarker {
  index: number;
  selector: string;
}

// Draws numbered badges over annotated elements inside the guest page. The
// overlay is a fixed, pointer-events:none layer that re-measures element rects
// on scroll/resize via rAF. Markers are matched by the CSS selector captured at
// annotation time; unmatched selectors are simply skipped.
function buildAnnotationMarkerScript(markers: readonly BrowserAnnotationMarker[]): string {
  const payload = JSON.stringify(
    markers.map((marker) => ({ index: marker.index, selector: marker.selector })),
  );
  return `
    (function() {
      var markers = ${payload};
      if (window.__paseoAnnotationMarkers) { window.__paseoAnnotationMarkers.update(markers); return true; }
      var host = document.createElement('div');
      host.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646;pointer-events:none;';
      (document.body || document.documentElement).appendChild(host);
      var badges = [];
      var current = markers;
      function clearBadges() {
        for (var i = 0; i < badges.length; i++) { if (badges[i].parentNode) badges[i].parentNode.removeChild(badges[i]); }
        badges = [];
      }
      function reposition() {
        clearBadges();
        for (var i = 0; i < current.length; i++) {
          var m = current[i];
          var el = null;
          try { el = document.querySelector(m.selector); } catch (e) { el = null; }
          if (!el) continue;
          var rect = el.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          var badge = document.createElement('div');
          badge.textContent = String(m.index);
          badge.style.cssText = 'position:fixed;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:#2563eb;color:#fff;font:600 11px/18px -apple-system,system-ui,sans-serif;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,0.4);pointer-events:none;box-sizing:border-box;';
          badge.style.left = Math.max(0, rect.left) + 'px';
          badge.style.top = Math.max(0, rect.top) + 'px';
          host.appendChild(badge);
          badges.push(badge);
        }
      }
      var scheduled = false;
      function schedule() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(function() { scheduled = false; reposition(); });
      }
      window.addEventListener('scroll', schedule, true);
      window.addEventListener('resize', schedule, true);
      window.__paseoAnnotationMarkers = {
        update: function(next) { current = next; schedule(); },
        destroy: function() {
          window.removeEventListener('scroll', schedule, true);
          window.removeEventListener('resize', schedule, true);
          clearBadges();
          if (host.parentNode) host.parentNode.removeChild(host);
          window.__paseoAnnotationMarkers = null;
        }
      };
      reposition();
      return true;
    })()
  `;
}

function applyAnnotationMarkers(
  webview: ElectronWebview,
  markers: readonly BrowserAnnotationMarker[],
): void {
  void executeWebviewJavaScript(webview, buildAnnotationMarkerScript(markers)).catch(
    ignoreWebviewJavaScriptError,
  );
}

function clearAnnotationMarkers(webview: ElectronWebview): void {
  void executeWebviewJavaScript(
    webview,
    "if(window.__paseoAnnotationMarkers) window.__paseoAnnotationMarkers.destroy();",
  ).catch(ignoreWebviewJavaScriptError);
}

function getTextInputNativeElement(
  current: EditingTextInputHandle | null,
): HTMLInputElement | null {
  const native = current?.getNativeRef();
  return native instanceof HTMLInputElement ? native : null;
}

function isBrowserShortcutKey(event: KeyboardEvent, key: "l" | "r"): boolean {
  if (event.altKey || event.shiftKey) {
    return false;
  }
  if (!event.metaKey && !event.ctrlKey) {
    return false;
  }
  const eventKey = event.key.toLowerCase();
  return eventKey === key || event.code === `Key${key.toUpperCase()}`;
}

function isDesktopBrowserShortcutEvent(payload: unknown): payload is DesktopBrowserShortcutEvent {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const event = payload as Partial<DesktopBrowserShortcutEvent>;
  return (
    event.action === "focus-url" ||
    event.action === "find" ||
    event.action === "zoom-in" ||
    event.action === "zoom-out" ||
    event.action === "zoom-reset"
  );
}

function ToolbarButton({
  label,
  children,
  active,
  disabled,
  onPress,
  style,
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style: (state: { hovered?: boolean; pressed?: boolean }) => StyleProp<ViewStyle>;
}) {
  const accessibilityState = useMemo(
    () => ({ disabled: Boolean(disabled), selected: Boolean(active) }),
    [active, disabled],
  );
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild disabled={disabled}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={accessibilityState}
          disabled={disabled}
          onPress={onPress}
          style={style}
        >
          {children}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8}>
        <Text style={styles.toolbarTooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

// Lucide icons themed via withUnistyles so their color stays theme-reactive.
const ThemedMonitor = withUnistyles(Monitor);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const deviceMutedIconMapping = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

function BrowserRoutingButton({
  serverId,
  state,
  style,
  onToggle,
}: {
  serverId: string;
  state: BrowserProxyPaneState;
  style: (state: { hovered?: boolean; pressed?: boolean }) => StyleProp<ViewStyle>;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const host = useMemo(
    () => hosts.find((entry) => entry.serverId === serverId) ?? null,
    [hosts, serverId],
  );
  const detectedMachineKind = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.machineKind ?? null,
  );
  const hostIcon = useMemo(
    () =>
      resolveHostIcon({
        appearance: host?.appearance ?? defaultHostAppearance(),
        detectedMachineKind,
        platform: host?.platform,
      }),
    [detectedMachineKind, host?.appearance, host?.platform],
  );
  const hostColor = host?.appearance.color ?? "none";

  const isHostRouted = state.effectiveRoutingMode === "host";
  const tooltipText = isHostRouted
    ? t("workspace.browser.routing.tooltipHost", { hostName: state.hostLabel })
    : t("workspace.browser.routing.tooltipLocal", { hostName: state.hostLabel });
  const accessibilityLabel = isHostRouted
    ? t("workspace.browser.routing.switchToLocal", { hostName: state.hostLabel })
    : t("workspace.browser.routing.switchToHost", { hostName: state.hostLabel });
  const accessibilityState = useMemo(() => ({ selected: isHostRouted }), [isHostRouted]);

  let dotStyle = styles.routingDotPending;
  if (state.kind === "ready" && state.proxyStatus === "ready") {
    dotStyle = styles.routingDotReady;
  } else if (
    state.kind === "proxy_error" ||
    (state.kind === "ready" && state.proxyStatus === "error")
  ) {
    dotStyle = styles.routingDotError;
  }

  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={accessibilityState}
          onPress={onToggle}
          style={style}
          testID="browser-routing-pill"
        >
          {({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) =>
            isHostRouted ? (
              <View style={styles.routingIconFrame}>
                <HostIconGlyph icon={hostIcon} color={hostColor} size={16} />
                <View
                  style={[
                    styles.routingDotHalo,
                    hovered || pressed ? styles.routingDotHaloHovered : styles.routingDotHaloRest,
                  ]}
                >
                  <View style={[styles.routingDot, dotStyle]} />
                </View>
              </View>
            ) : (
              <ThemedMonitor size={16} uniProps={deviceMutedIconMapping} />
            )
          }
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8}>
        <Text style={styles.toolbarTooltipText}>{tooltipText}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function BrowserProxyStatusPanel({
  state,
  onBrowseLocally,
}: {
  state: Exclude<BrowserProxyPaneState, { kind: "ready" }>;
  onBrowseLocally: () => void;
}) {
  const { t } = useTranslation();

  if (state.kind === "connecting") {
    const label = state.isReconnecting
      ? t("workspace.browser.proxy.reconnecting", { hostName: state.hostLabel })
      : t("workspace.browser.proxy.connecting", { hostName: state.hostLabel });
    return (
      <View style={styles.proxyStatusContainer} testID="browser-proxy-status">
        <View style={styles.proxyConnectingCard}>
          <View style={styles.proxyConnectingRow}>
            <ThemedLoadingSpinner size={16} uniProps={deviceMutedIconMapping} />
            <Text style={styles.proxyConnectingText}>{label}</Text>
          </View>
          <Button variant="outline" onPress={onBrowseLocally} testID="browser-proxy-browse-locally">
            {t("workspace.browser.proxy.browseLocally")}
          </Button>
        </View>
      </View>
    );
  }

  if (state.kind === "daemon_update_required") {
    return (
      <View style={styles.proxyStatusContainer} testID="browser-proxy-status">
        <View style={styles.proxyAlertFrame}>
          <Alert
            variant="warning"
            title={t("workspace.browser.proxy.updateTitle", { hostName: state.hostLabel })}
            description={t("workspace.browser.proxy.updateDescription")}
          >
            <Button
              variant="outline"
              onPress={onBrowseLocally}
              testID="browser-proxy-browse-locally"
            >
              {t("workspace.browser.proxy.browseLocally")}
            </Button>
          </Alert>
        </View>
      </View>
    );
  }

  if (state.kind === "host_offline") {
    return (
      <View style={styles.proxyStatusContainer} testID="browser-proxy-status">
        <View style={styles.proxyAlertFrame}>
          <Alert
            variant="warning"
            title={t("workspace.browser.proxy.offlineTitle", { hostName: state.hostLabel })}
            description={t("workspace.browser.proxy.offlineDescription")}
          >
            <Button
              variant="outline"
              onPress={onBrowseLocally}
              testID="browser-proxy-browse-locally"
            >
              {t("workspace.browser.proxy.browseLocally")}
            </Button>
          </Alert>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.proxyStatusContainer} testID="browser-proxy-status">
      <View style={styles.proxyAlertFrame}>
        <Alert
          variant="error"
          title={t("workspace.browser.proxy.errorTitle")}
          description={state.message}
        >
          <Button variant="secondary" onPress={state.retry} testID="browser-proxy-retry">
            {t("common.actions.retry")}
          </Button>
          <Button variant="outline" onPress={onBrowseLocally} testID="browser-proxy-browse-locally">
            {t("workspace.browser.proxy.browseLocally")}
          </Button>
        </Alert>
      </View>
    </View>
  );
}

function BrowserToolsButton({
  style,
}: {
  style: (state: { hovered?: boolean; pressed?: boolean }) => StyleProp<ViewStyle>;
}) {
  const { theme } = useUnistyles();
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <View style={styles.menuTriggerSlot} collapsable={false}>
          <DropdownMenuTrigger
            accessibilityLabel="Browser tools"
            testID="studio-browser-tools"
            style={style}
          >
            <Ellipsis size={16} color={theme.colors.foregroundMuted} />
          </DropdownMenuTrigger>
        </View>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8}>
        <Text style={styles.toolbarTooltipText}>Browser tools</Text>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Each toolbar owns its selection and Custom draft while its controls wrap to the pane width.
 */
function useDeviceSizeDimensions({
  browserId,
  viewport,
  selectedId,
  onSelect,
  rememberedPresetId,
  onSelectCustom,
}: {
  browserId: string;
  viewport: BrowserViewport;
  selectedId: DeviceSizeId | null;
  onSelect(id: string): void;
  rememberedPresetId?: string | null;
  onSelectCustom?(): void;
}) {
  const { t } = useTranslation();
  const responsiveLabel = t(RESPONSIVE_DEVICE_LABEL_KEY);
  const presets = useMemo(
    () =>
      DEVICE_SIZE_PRESETS.map((preset) =>
        preset.id === "responsive" ? { ...preset, name: responsiveLabel } : preset,
      ),
    [responsiveLabel],
  );
  return usePreviewDimensions({
    scopeKey: browserId,
    viewport,
    presets,
    selectedId,
    onSelectPreset: onSelect,
    rememberedPresetId,
    onSelectCustom,
  });
}

function DeviceSizeMenu({
  dimensions,
  onChange,
  showLabel = false,
}: {
  dimensions: PreviewDimensions;
  showLabel?: boolean;
  onChange(viewport: BrowserViewport): void;
}) {
  const { t } = useTranslation();
  return (
    <PreviewDimensionsPicker
      dimensions={dimensions}
      onChange={onChange}
      label={t("workspace.browser.devices.label")}
      showLabel={showLabel}
    />
  );
}

function deviceSizeIdForViewport(viewport: BrowserViewport): DeviceSizeId | null {
  if (viewport.mode === "responsive") {
    return "responsive";
  }
  return (
    DEVICE_SIZE_PRESETS.find(
      (preset) => preset.width === viewport.width && preset.height === viewport.height,
    )?.id ?? null
  );
}

/** The partition saved for this tab on this computer; undefined leaves it to the tab's route. */
async function resolveSavedPartition(
  browser: Pick<BrowserRecord, "profileId" | "profilePartition"> | null | undefined,
  routedThroughHost: boolean,
): Promise<string | undefined> {
  if (browser?.profilePartition) return browser.profilePartition;
  const profileId = browser?.profileId;
  if (!profileId || profileId === "default") return undefined;
  const profiles = getDesktopHost()?.browser?.profiles;
  if (!profiles) throw new Error("BROWSER_PROFILE_UNAVAILABLE");
  // A removed profile fails here on every route.
  const identity = await resolveBrowserIdentity(profiles, profileId);
  return routedThroughHost ? undefined : identity.partition;
}

function acquirePartitionedWebview(input: {
  browserId: string;
  serverId: string;
  workspaceId: string;
  partition: string;
  initialUrl: string;
}): ElectronWebview {
  const existingResident = takeResidentBrowserWebview(input.browserId) as ElectronWebview | null;
  if (
    existingResident &&
    getResidentBrowserWebviewPartition(existingResident) === input.partition
  ) {
    return existingResident;
  }
  if (existingResident) {
    removeResidentBrowserWebview(input.browserId);
  }
  const webview = document.createElement("webview") as ElectronWebview;
  prepareBrowserWebview(webview, {
    browserId: input.browserId,
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    initialUrl: input.initialUrl,
    partition: input.partition,
  });
  return webview;
}

function rememberResolvedBrowserWebviewSize(browserId: string, webview: HTMLElement): void {
  const bounds = webview.getBoundingClientRect();
  rememberBrowserWebviewSize({ browserId, width: bounds.width, height: bounds.height });
}

function resolveDeviceViewport(viewport: BrowserViewport, fitToPane: boolean) {
  const selectedDeviceSizeId = deviceSizeIdForViewport(viewport);
  const preset = DEVICE_SIZE_PRESETS.find((entry) => entry.id === selectedDeviceSizeId);
  const iosSafeArea = fitToPane ? undefined : preset?.iosSafeArea;
  const contentBrowserViewport =
    viewport.mode === "fixed" && iosSafeArea
      ? createFixedBrowserViewport(
          viewport.width,
          viewport.height - iosSafeArea.top - iosSafeArea.bottom,
        )
      : viewport;
  return { selectedDeviceSizeId, iosSafeArea, contentBrowserViewport };
}

interface BrowserPaneChromeProps {
  browserId: string;
  active: boolean;
  viewport: BrowserViewport;
  browser: ReturnType<typeof useBrowserStore.getState>["browsersById"][string] | null;
  handleChromeLayout: (event: LayoutChangeEvent) => void;
  fitToPane: boolean;
  compact: boolean;
  narrowChrome: boolean;
  selectedDeviceSizeId: DeviceSizeId | null;
  handleSelectDeviceSize: (id: string) => void;
  handleViewportChange: (viewport: BrowserViewport) => void;
  rememberedPresetId?: string | null;
  handleSelectCustomSize?: () => void;
  baseIconButtonStyle: ComponentProps<typeof ToolbarButton>["style"];
  backIconButtonStyle: ComponentProps<typeof ToolbarButton>["style"];
  forwardIconButtonStyle: ComponentProps<typeof ToolbarButton>["style"];
  profilePicker?: ReactNode;
  toolbarActions: ReactNode;
  serverId: string;
  workspaceId: string;
  handleBack: () => void;
  handleForward: () => void;
  handleRefresh: () => void;
  handleUrlBarFocus: () => void;
  navigate: (url: string) => void;
  urlInputRef: RefObject<EditingTextInputHandle | null>;
  urlInputStyle: ComponentProps<typeof TextInput>["style"];
  urlBarText: string;
  handleOpenDevTools: () => void;
  handleToggleElementSelector: () => void;
  handleToggleScreenshot: () => void;
  handleOpenVisualControls: () => void;
  handleAttachPage: () => void;
  selectorMode: "annotate" | "screenshot" | null;
  handleOpenFind: () => void;
  pageZoom: number;
  handleZoom: (action: PageZoomAction) => void;
}

function browserUrlOrFallback(browser: BrowserPaneChromeProps["browser"], fallback: string) {
  return browser?.url ?? fallback;
}

function BrowserHistoryControls({
  browser,
  handleBack,
  handleForward,
  backIconButtonStyle,
  forwardIconButtonStyle,
}: {
  browser: BrowserPaneChromeProps["browser"];
  handleBack: () => void;
  handleForward: () => void;
  backIconButtonStyle: BrowserPaneChromeProps["backIconButtonStyle"];
  forwardIconButtonStyle: BrowserPaneChromeProps["forwardIconButtonStyle"];
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  return (
    <>
      <ToolbarButton
        label={t("workspace.browser.controls.back")}
        disabled={!browser?.canGoBack}
        onPress={handleBack}
        style={backIconButtonStyle}
      >
        <ArrowLeft size={ICON_SIZE.xs} color={theme.colors.foregroundMuted} />
      </ToolbarButton>
      <ToolbarButton
        label={t("workspace.browser.controls.forward")}
        disabled={!browser?.canGoForward}
        onPress={handleForward}
        style={forwardIconButtonStyle}
      >
        <ArrowRight size={ICON_SIZE.xs} color={theme.colors.foregroundMuted} />
      </ToolbarButton>
    </>
  );
}

function PreviewNavigationHeader({
  browserId,
  browser,
  viewport,
  selectedDeviceSizeId,
  handleSelectDeviceSize,
  handleViewportChange,
  rememberedPresetId,
  handleSelectCustomSize,
  handleBack,
  handleForward,
  backIconButtonStyle,
  forwardIconButtonStyle,
}: {
  browserId: string;
  browser: BrowserPaneChromeProps["browser"];
  viewport: BrowserViewport;
  selectedDeviceSizeId: DeviceSizeId | null;
  handleSelectDeviceSize: (id: string) => void;
  handleViewportChange: (viewport: BrowserViewport) => void;
  rememberedPresetId?: string | null;
  handleSelectCustomSize?: () => void;
  handleBack: () => void;
  handleForward: () => void;
  backIconButtonStyle: BrowserPaneChromeProps["backIconButtonStyle"];
  forwardIconButtonStyle: BrowserPaneChromeProps["forwardIconButtonStyle"];
}) {
  const dimensions = useDeviceSizeDimensions({
    browserId,
    viewport,
    selectedId: selectedDeviceSizeId,
    onSelect: handleSelectDeviceSize,
    rememberedPresetId,
    onSelectCustom: handleSelectCustomSize,
  });
  return (
    <PreviewToolbarRow style={styles.chromeRow} testID="desktop-preview-navigation-header">
      <BrowserHistoryControls
        browser={browser}
        handleBack={handleBack}
        handleForward={handleForward}
        backIconButtonStyle={backIconButtonStyle}
        forwardIconButtonStyle={forwardIconButtonStyle}
      />
      <DeviceSizeMenu dimensions={dimensions} onChange={handleViewportChange} showLabel />
      <PreviewCustomDimensions dimensions={dimensions} onChange={handleViewportChange} />
    </PreviewToolbarRow>
  );
}

function BrowserToolbarButtons({
  visible,
  baseIconButtonStyle,
  handleToggleElementSelector,
  handleToggleScreenshot,
  selectorMode,
}: Pick<
  BrowserPaneChromeProps,
  "baseIconButtonStyle" | "handleToggleElementSelector" | "handleToggleScreenshot" | "selectorMode"
> & { visible: boolean }) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  if (!visible) return null;
  return (
    <>
      <ToolbarButton
        label={
          selectorMode === "annotate"
            ? t("workspace.browser.controls.cancelSelector")
            : t("workspace.browser.controls.annotateElement")
        }
        active={selectorMode === "annotate"}
        onPress={handleToggleElementSelector}
        style={baseIconButtonStyle}
      >
        <MousePointer2
          size={16}
          color={selectorMode === "annotate" ? theme.colors.accent : theme.colors.foregroundMuted}
        />
      </ToolbarButton>
      <ToolbarButton
        label={
          selectorMode === "screenshot"
            ? t("workspace.browser.controls.cancelSelector")
            : t("workspace.browser.controls.screenshotElement")
        }
        active={selectorMode === "screenshot"}
        onPress={handleToggleScreenshot}
        style={baseIconButtonStyle}
      >
        <Camera
          size={16}
          color={selectorMode === "screenshot" ? theme.colors.accent : theme.colors.foregroundMuted}
        />
      </ToolbarButton>
    </>
  );
}

/** Shown only while a page is zoomed; pressing it returns to 100%. */
function PageZoomButton({
  percent,
  onZoom,
}: {
  percent: number;
  onZoom: (action: PageZoomAction) => void;
}) {
  const { t } = useTranslation();
  const reset = useCallback(() => onZoom("zoom-reset"), [onZoom]);
  if (percent === DEFAULT_PAGE_ZOOM) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("browserPage.zoomReset")}
      onPress={reset}
      style={styles.zoomChip}
      testID="browser-zoom-chip"
    >
      <Text style={styles.zoomChipText}>{`${percent}%`}</Text>
    </Pressable>
  );
}

function BrowserPageViewItems({
  onFind,
  pageZoom,
  onZoom,
}: {
  onFind: () => void;
  pageZoom: number;
  onZoom: (action: PageZoomAction) => void;
}) {
  const { t } = useTranslation();
  const zoomIn = useCallback(() => onZoom("zoom-in"), [onZoom]);
  const zoomOut = useCallback(() => onZoom("zoom-out"), [onZoom]);
  const reset = useCallback(() => onZoom("zoom-reset"), [onZoom]);
  return (
    <>
      <DropdownMenuItem testID="browser-tools-find" onSelect={onFind}>
        {t("browserPage.find")}
      </DropdownMenuItem>
      <DropdownMenuItem testID="browser-tools-zoom-in" onSelect={zoomIn}>
        {t("browserPage.zoomIn")}
      </DropdownMenuItem>
      <DropdownMenuItem testID="browser-tools-zoom-out" onSelect={zoomOut}>
        {t("browserPage.zoomOut")}
      </DropdownMenuItem>
      <DropdownMenuItem
        testID="browser-tools-zoom-reset"
        onSelect={reset}
        disabled={pageZoom === DEFAULT_PAGE_ZOOM}
      >
        {t("browserPage.zoomReset")}
      </DropdownMenuItem>
    </>
  );
}

/** The browser tab's address field: an address or words to search for, with visited pages. */
export function BrowserAddressBar({
  wrapStyle,
  inputStyle,
  inputRef,
  urlBarText,
  navigate,
  onFocus,
  profile,
  readOnly,
}: {
  wrapStyle: StyleProp<ViewStyle>;
  inputStyle: ComponentProps<typeof TextInput>["style"];
  inputRef: RefObject<EditingTextInputHandle | null>;
  urlBarText: string;
  navigate: (url: string) => void;
  onFocus: () => void;
  profile: string;
  readOnly: boolean;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const setAnchorNode = useCallback((node: unknown) => {
    setAnchor(node instanceof HTMLElement ? node : null);
  }, []);
  const searchLabel = useCallback(
    (text: string) => t("browserPage.searchWeb", { text, interpolation: { escapeValue: false } }),
    [t],
  );
  // The typed text, only for suggestions. A new page address replaces it.
  const [typed, setTyped] = useState({ shown: urlBarText, draft: urlBarText });
  const draft = typed.shown === urlBarText ? typed.draft : urlBarText;
  const setDraft = useCallback(
    (value: string) => setTyped({ shown: urlBarText, draft: value }),
    [urlBarText],
  );
  const field = useAddressField({ profile, draft, setDraft, navigate, searchLabel });
  const { rows, submit } = field;
  // With no suggestion list open, Enter opens exactly what the field shows.
  const submitShown = useCallback(() => {
    if (rows.length) submit();
    else navigate(inputRef.current?.getText() ?? "");
  }, [rows.length, submit, navigate, inputRef]);
  return (
    <View ref={setAnchorNode} style={wrapStyle}>
      <TextInput
        accessibilityLabel={t("workspace.browser.controls.browserUrl")}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={field.change}
        onFocus={onFocus}
        onBlur={field.close}
        onKeyPress={field.keyPress}
        onSubmitEditing={submitShown}
        placeholder={t("browserPage.addressPlaceholder")}
        placeholderTextColor={theme.colors.foregroundMuted}
        ref={inputRef}
        style={inputStyle}
        initialValue={urlBarText}
        resetKey={urlBarText}
        readOnly={readOnly}
      />
      <AddressSuggestions
        anchor={anchor}
        rows={field.rows}
        active={field.active}
        onOpen={field.open}
      />
    </View>
  );
}

/** Visited pages are kept per browser profile, like its cookies. */
function addressProfile(browser: BrowserPaneChromeProps["browser"]): string {
  if (browser?.profileId && browser.profileId !== "default") return browser.profileId;
  return browser?.profileSlug ?? "default";
}

export function BrowserPaneChrome({
  browserId,
  active,
  viewport,
  browser,
  handleChromeLayout,
  fitToPane,
  compact,
  narrowChrome,
  selectedDeviceSizeId,
  handleSelectDeviceSize,
  handleViewportChange,
  rememberedPresetId,
  handleSelectCustomSize,
  baseIconButtonStyle,
  backIconButtonStyle,
  forwardIconButtonStyle,
  profilePicker,
  toolbarActions,
  serverId,
  workspaceId,
  handleBack,
  handleForward,
  handleRefresh,
  handleUrlBarFocus,
  navigate,
  urlInputRef,
  urlInputStyle,
  urlBarText,
  handleOpenDevTools,
  handleToggleElementSelector,
  handleToggleScreenshot,
  handleOpenVisualControls,
  handleAttachPage,
  selectorMode,
  handleOpenFind,
  pageZoom,
  handleZoom,
}: BrowserPaneChromeProps) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const privatePartition = browser?.profilePartition;
  const recordedChecks = useRecordedChecks({
    serverId,
    workspaceId,
    url: browserUrlOrFallback(browser, ""),
    active,
    privatePreview: Boolean(privatePartition),
  });
  const dimensions = useDeviceSizeDimensions({
    browserId,
    viewport,
    selectedId: selectedDeviceSizeId,
    onSelect: handleSelectDeviceSize,
    rememberedPresetId,
    onSelectCustom: handleSelectCustomSize,
  });
  return (
    <>
      <PreviewToolbarRow
        shareHeader={fitToPane}
        onLayout={handleChromeLayout}
        style={[
          styles.chromeRow,
          fitToPane ? styles.previewChrome : styles.urlChrome,
          (compact || !fitToPane) && styles.compactChrome,
        ]}
        testID={fitToPane ? "preview-controls" : undefined}
      >
        {fitToPane ? (
          <View style={styles.previewDevice}>
            <DeviceSizeMenu
              dimensions={dimensions}
              onChange={handleViewportChange}
              showLabel={!narrowChrome}
            />
          </View>
        ) : null}
        <View style={styles.chromeLeft}>
          <BrowserHistoryControls
            browser={browser}
            handleBack={handleBack}
            handleForward={handleForward}
            backIconButtonStyle={backIconButtonStyle}
            forwardIconButtonStyle={forwardIconButtonStyle}
          />
          <ToolbarButton
            label={
              browser?.isLoading
                ? t("workspace.browser.controls.stopLoading")
                : t("workspace.browser.controls.refresh")
            }
            onPress={handleRefresh}
            style={baseIconButtonStyle}
          >
            <RotateCw size={ICON_SIZE.xs} color={theme.colors.foregroundMuted} />
          </ToolbarButton>
        </View>
        {!fitToPane ? (
          <>
            {" "}
            <BrowserAddressBar
              wrapStyle={styles.urlBarWrap}
              inputStyle={urlInputStyle}
              inputRef={urlInputRef}
              urlBarText={urlBarText}
              navigate={navigate}
              onFocus={handleUrlBarFocus}
              profile={addressProfile(browser)}
              readOnly={Boolean(privatePartition)}
            />
          </>
        ) : null}
        {profilePicker}
        {!fitToPane ? (
          <DeviceSizeMenu dimensions={dimensions} onChange={handleViewportChange} />
        ) : null}
        <PreviewCustomDimensions dimensions={dimensions} onChange={handleViewportChange} />
        <View style={[styles.chromeRight, (compact || !fitToPane) && styles.compactChromeRight]}>
          <PageZoomButton percent={pageZoom} onZoom={handleZoom} />
          <BrowserToolbarButtons
            visible={!privatePartition && !fitToPane}
            baseIconButtonStyle={baseIconButtonStyle}
            handleToggleElementSelector={handleToggleElementSelector}
            handleToggleScreenshot={handleToggleScreenshot}
            selectorMode={selectorMode}
          />
          {!privatePartition ? (
            <DropdownMenu>
              <BrowserToolsButton style={baseIconButtonStyle} />
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  testID="browser-tools-open-devtools"
                  onSelect={handleOpenDevTools}
                >
                  {t("workspace.browser.controls.openDevTools")}
                </DropdownMenuItem>
                {fitToPane && (
                  <>
                    <DropdownMenuItem onSelect={handleToggleElementSelector}>
                      {selectorMode === "annotate"
                        ? t("workspace.browser.controls.cancelSelector")
                        : t("workspace.browser.controls.annotateElement")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleToggleScreenshot}>
                      {selectorMode === "screenshot"
                        ? t("workspace.browser.controls.cancelSelector")
                        : t("workspace.browser.controls.screenshotElement")}
                    </DropdownMenuItem>
                  </>
                )}
                <BrowserPageViewItems
                  onFind={handleOpenFind}
                  pageZoom={pageZoom}
                  onZoom={handleZoom}
                />
                <DropdownMenuItem testID="browser-tools-add-page" onSelect={handleAttachPage}>
                  {t("browserPage.add")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  testID="browser-tools-visual-controls"
                  onSelect={handleOpenVisualControls}
                >
                  {t("workspace.browser.controls.visualControls")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  testID="studio-record-app-flow"
                  disabled={!recordedChecks.available}
                  description={recordedChecks.disabledReason ?? undefined}
                  onSelect={recordedChecks.open}
                >
                  Record app flow
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {toolbarActions}
        </View>
      </PreviewToolbarRow>
      {recordedChecks.sheet}
    </>
  );
}

function BrowserPanePresentation({
  browser,
  compact,
  expanded,
  fitToPane,
  children: chrome,
  appControls,
  appControlsRef,
  errorTextStyle,
  find,
  access,
  setWebviewClipNode,
  webviewWrapStyle,
  browserId,
  navigationHeader,
  setWebviewHostNode,
  webviewHostStyle,
  proxyStatus,
  iosSafeArea,
  foldLayout,
  pendingSelection,
  webviewClipRef,
  submitAnnotation,
  cancelAnnotation,
}: {
  browser: BrowserPaneChromeProps["browser"];
  compact: boolean;
  expanded: boolean;
  fitToPane: boolean;
  children: ReactNode;
  appControls?: ReactNode;
  appControlsRef: RefObject<HTMLDivElement | null>;
  errorTextStyle: ComponentProps<typeof Text>["style"];
  find: ReturnType<typeof useFindInPage>;
  access: ReturnType<typeof useBrowserSignIn>;
  setWebviewClipNode: (node: unknown) => void;
  webviewWrapStyle: StyleProp<ViewStyle>;
  browserId: string;
  navigationHeader: ReactNode;
  setWebviewHostNode: (node: HTMLDivElement | null) => void;
  webviewHostStyle: CSSProperties;
  /** Shown instead of the page while the workspace computer's connection is not ready. */
  proxyStatus: ReactNode;
  iosSafeArea: DeviceSizePreset["iosSafeArea"];
  foldLayout: FoldLayout | null;
  pendingSelection: BrowserElementSelection | null;
  webviewClipRef: RefObject<HTMLElement | null>;
  submitAnnotation: (annotation: BrowserElementAnnotation) => void;
  cancelAnnotation: () => void;
}) {
  const foldFrame =
    foldLayout && !iosSafeArea
      ? renderSplitDisplayFrame(foldLayout, webviewHostStyle, setWebviewHostNode)
      : null;
  return (
    <View style={styles.container} testID={expanded ? "expanded-browser-view" : undefined}>
      {appControls ? createElement("div", { ref: appControlsRef }, appControls) : null}
      {!appControls && expanded ? navigationHeader : null}
      {!appControls && !expanded && !compact ? chrome : null}
      {!appControls && fitToPane ? (
        <ExpandedPreviewControls>{chrome}</ExpandedPreviewControls>
      ) : null}
      {browser?.lastError && !expanded ? (
        <View style={styles.errorRow}>
          <Text accessibilityRole="alert" style={errorTextStyle}>
            {appControls
              ? "The app could not load. Open App menu to reload or return to your apps."
              : browser.lastError}
          </Text>
        </View>
      ) : null}
      <BrowserFindBar find={find} hidden={Boolean(appControls)} />
      <BrowserSignInBar access={access} hidden={Boolean(appControls)} />
      <View
        ref={setWebviewClipNode}
        style={webviewWrapStyle}
        dataSet={VISUAL_CONTROLS_SURFACE_DATA_SET}
        testID={`browser-webview-clip-${browserId}`}
      >
        {proxyStatus ??
          foldFrame ??
          (iosSafeArea
            ? createElement(
                "div",
                {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    width: webviewHostStyle.width,
                    height: webviewHostStyle.height,
                    background: "#050505",
                    boxShadow: webviewHostStyle.boxShadow,
                    overflow: "hidden",
                  },
                  "aria-label": "iPhone preview with system safe areas",
                },
                createElement(
                  "div",
                  {
                    style: {
                      boxSizing: "border-box",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      height: iosSafeArea.top,
                      flexShrink: 0,
                      padding: "0 14px",
                      color: "white",
                      font: "600 11px system-ui, sans-serif",
                      userSelect: "none",
                    },
                    "aria-hidden": true,
                  },
                  createElement("span", null, "9:41"),
                  createElement("span", { style: { letterSpacing: 1 } }, "● ● ▭"),
                ),
                createElement("div", {
                  ref: setWebviewHostNode,
                  style: {
                    ...webviewHostStyle,
                    width: "100%",
                    height: `calc(100% - ${iosSafeArea.top + iosSafeArea.bottom}px)`,
                    boxShadow: "none",
                  },
                }),
                iosSafeArea.bottom > 0
                  ? createElement(
                      "div",
                      {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          height: iosSafeArea.bottom,
                          flexShrink: 0,
                        },
                        "aria-hidden": true,
                      },
                      createElement("div", {
                        style: {
                          width: 134,
                          height: 5,
                          borderRadius: 3,
                          background: "white",
                        },
                      }),
                    )
                  : null,
              )
            : createElement("div", {
                ref: setWebviewHostNode,
                style: webviewHostStyle,
              }))}
        {pendingSelection ? (
          <BrowserElementAnnotationCard
            anchor={webviewClipRef.current}
            selection={pendingSelection}
            onSubmit={submitAnnotation}
            onCancel={cancelAnnotation}
          />
        ) : null}
      </View>
    </View>
  );
}

function useBrowserChromeLayout(fitToPane: boolean, expanded: boolean) {
  const [width, setWidth] = useState(0);
  const handleChromeLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  return { narrowChrome: fitToPane && (expanded || width < 620), handleChromeLayout };
}

export function BrowserPane({
  browserId,
  serverId,
  workspaceId,
  cwd,
  isInteractive,
  onFocusPane,
  fitToPane = false,
  compact = false,
  expanded = false,
  toolbarActions,
  renderAppControls,
  previewSize,
}: {
  browserId: string;
  serverId: string;
  workspaceId: string;
  cwd: string | null;
  isInteractive?: boolean;
  onFocusPane?: () => void;
  fitToPane?: boolean;
  compact?: boolean;
  expanded?: boolean;
  toolbarActions?: ReactNode;
  renderAppControls?: RenderBrowserAppControls;
  /** Set for App Previews, whose chosen size is saved for the workspace. */
  previewSize?: PreviewSizeScope;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const browser = useBrowserStore((state) => state.browsersById[browserId] ?? null);
  const client = useHostRuntimeClient(serverId);
  const sourceHostSnapshot = useHostRuntimeSnapshot(serverId);
  const sourceHostLocal = isSupportedSourceHost(sourceHostSnapshot);
  const serviceReloadRef = useRef<AbortController | null>(null);
  const { closeControls } = useStudioExpansion();
  const updateBrowser = useBrowserStore((state) => state.updateBrowser);
  const setBrowserViewport = useBrowserStore((state) => state.setBrowserViewport);
  const setBrowserDevice = useBrowserStore((state) => state.setBrowserDevice);
  const setBrowserRoutingMode = useBrowserStore((state) => state.setBrowserRoutingMode);
  // Amble: private previews and the app-only viewer are never routed through the workspace computer.
  const { keepsLocalSession, profileSlug } = resolvePaneSessionProfile(
    browser,
    Boolean(renderAppControls),
  );
  const proxyState = useHostBrowserProxy({
    serverId,
    routingMode: keepsLocalSession ? "local" : browser?.routingMode,
    profileSlug,
  });
  // Each route has its own partition for a named profile; only this computer's is the saved one.
  const routedThroughHost = proxyState.effectiveRoutingMode === "host";
  const activePartition = proxyState.kind === "ready" ? proxyState.partition : null;
  // Fullscreen changes the available space, not the selected device layout.
  const browserViewport = appViewport(renderAppControls, browser);

  const { selectedDeviceSizeId, iosSafeArea, contentBrowserViewport } = resolveDeviceViewport(
    browserViewport,
    fitToPane,
  );
  const { narrowChrome, handleChromeLayout } = useBrowserChromeLayout(fitToPane, expanded);
  // A fold only applies at the device's own size; a pane-filling preview is not that device.
  const foldLayout = fitToPane ? null : foldLayoutForViewport(browserViewport);
  const browserViewportRef = useRef(contentBrowserViewport);
  const fitToPaneRef = useRef(fitToPane);
  fitToPaneRef.current = fitToPane;
  browserViewportRef.current = contentBrowserViewport;
  const isPresented = useRetainedPanelActive();
  const isPresentedRef = useRef(isPresented);
  isPresentedRef.current = isPresented;
  const webviewRef = useRef<ElectronWebview | null>(null);
  const [guestRevision, setGuestRevision] = useState(0);
  const [guestReadyRevision, setGuestReadyRevision] = useState(0);
  const [profilesOpen, setProfilesOpen] = useState(false);
  const webviewHostRef = useRef<HTMLDivElement | null>(null);
  const webviewClipRef = useRef<HTMLElement | null>(null);
  const urlInputRef = useRef<EditingTextInputHandle | null>(null);
  const appControlsRef = useRef<HTMLDivElement | null>(null);
  const appModeRef = useRef(Boolean(renderAppControls));
  appModeRef.current = Boolean(renderAppControls);
  const initialUrlRef = useRef(browser?.url ?? "about:blank");
  initialUrlRef.current = browser?.url ?? "about:blank";
  const browserIdRef = useRef(browserId);
  browserIdRef.current = browserId;
  const browserRef = useRef(browser);
  browserRef.current = browser;
  const previewHostLocal = isLocalPreviewHost(useHostRuntimeSnapshot(serverId));
  const previewScopeRef = useRef({ serverId, workspaceId, browserId, cwd, hostLocal: false });
  previewScopeRef.current = { serverId, workspaceId, browserId, cwd, hostLocal: previewHostLocal };
  const serverIdRef = useRef(serverId);
  serverIdRef.current = serverId;
  const pendingNavigationUrlRef = useRef<string | null>(null);
  const queuedNavigationUrlRef = useRef<string | null>(null);
  const navigateRef = useRef<(nextUrl: string) => void>(() => {});
  const annotationMarkersRef = useRef<BrowserAnnotationMarker[]>([]);
  const [selectorMode, setSelectorMode] = useState<"annotate" | "screenshot" | null>(null);
  const selectorControllerRef = useRef<ReturnType<typeof createElementSelectorController> | null>(
    null,
  );
  if (!selectorControllerRef.current) {
    selectorControllerRef.current = createElementSelectorController();
  }
  const selectorActive = selectorMode !== null;
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [pendingSelection, setPendingSelection] = useState<BrowserElementSelection | null>(null);
  const [visualControlsOpen, setVisualControlsOpen] = useState(false);
  // Retained separately from `pendingSelection`: the annotation card clears its
  // selection on submit/cancel, but the last picked element stays available as
  // the visual-controls target until another one is picked.
  const [visualControlsElement, setVisualControlsElement] = useState<ElementTarget | null>(null);
  const sourceSelectionRef = useRef<Promise<GuestSelection | null>>(Promise.resolve(null));
  const [sourceEditModel, setSourceEditModel] = useState<SourceEditModel | null>(null);
  const sourceScopeRef = useRef({
    client,
    cwd,
    serverId,
    workspaceId,
    browserId,
    element: visualControlsElement,
    presented: isPresented,
    privateRemote: isSourcePreviewPrivate(sourceHostLocal, browser),
  });
  sourceScopeRef.current = {
    client,
    cwd,
    serverId,
    workspaceId,
    browserId,
    element: visualControlsElement,
    presented: isPresented,
    privateRemote: isSourcePreviewPrivate(sourceHostLocal, browser),
  };
  useEffect(() => () => sourceEditModel?.dispose(), [sourceEditModel]);
  useEffect(() => {
    if (sourceEditModel && !sourceEditModel.isCurrentScope()) {
      sourceEditModel.dispose();
      setSourceEditModel(null);
    }
  }, [
    sourceEditModel,
    client,
    cwd,
    serverId,
    workspaceId,
    browserId,
    visualControlsElement,
    isPresented,
    sourceHostLocal,
    browser?.profilePartition,
  ]);
  // Screenshot is captured at selection time (overlay already torn down, no
  // scroll drift) and reused when the annotation card is submitted.
  const pendingScreenshotRef = useRef<AttachmentMetadata | undefined>(undefined);
  const releaseScreenshotRef = useRef<(() => void) | undefined>(undefined);
  // The URL bar owns what is typed in it. The tab's URL replaces that text only when it changes.
  const urlBarText = browser?.url === "about:blank" ? "" : (browser?.url ?? "");
  const workspaceAttachmentScopeKey = useMemo(
    () => buildBrowserAttachmentScopeKey({ cwd, serverId, workspaceId }),
    [cwd, serverId, workspaceId],
  );
  const workspaceAttachments = useWorkspaceAttachments(workspaceAttachmentScopeKey ?? "");
  const setWorkspaceAttachments = useWorkspaceAttachmentsStore(
    (state) => state.setWorkspaceAttachments,
  );
  const titleStyle = useMemo(
    () => [styles.unavailableTitle, { color: theme.colors.foreground }],
    [theme.colors.foreground],
  );
  const subtitleStyle = useMemo(
    () => [styles.unavailableSubtitle, { color: theme.colors.foregroundMuted }],
    [theme.colors.foregroundMuted],
  );
  const urlInputStyle = useMemo(
    () => [
      styles.urlInput,
      {
        color: theme.colors.foreground,
        outlineStyle: "none",
      } as object,
    ],
    [theme.colors.foreground],
  );
  const errorTextStyle = useMemo(
    () => [styles.metaError, { color: theme.colors.palette.red[500] }],
    [theme.colors.palette.red],
  );
  const browserErrorLabels = useMemo(
    () => ({
      failedToLoad: t("workspace.browser.errors.failedToLoad"),
      invalidUrl: t("workspace.browser.errors.invalidUrl"),
      unsupportedProtocol: (protocol: string) =>
        t("workspace.browser.errors.unsupportedProtocol", { protocol }),
    }),
    [t],
  );
  const browserErrorLabelsRef = useRef(browserErrorLabels);
  browserErrorLabelsRef.current = browserErrorLabels;

  const updateBrowserRef = useRef(updateBrowser);
  updateBrowserRef.current = updateBrowser;

  const selectUrlBar = useCallback(() => {
    window.setTimeout(() => {
      getTextInputNativeElement(urlInputRef.current)?.select();
    }, 0);
  }, []);

  const handleUrlBarFocus = useCallback(() => {
    selectUrlBar();
  }, [selectUrlBar]);

  const focusUrlBar = useCallback(() => {
    if (appControlsRef.current) {
      appControlsRef.current.querySelector<HTMLElement>('[role="button"],button')?.focus();
      return;
    }
    urlInputRef.current?.focus();
    selectUrlBar();
  }, [selectUrlBar]);

  const syncNavigationState = useCallback((input?: { syncUrl?: boolean }) => {
    const webview = webviewRef.current;
    if (!webview) {
      return;
    }

    try {
      const currentUrl = webview.getURL?.() ?? webview.getAttribute("src") ?? "";
      const patch = {
        canGoBack: webview.canGoBack?.() ?? false,
        canGoForward: webview.canGoForward?.() ?? false,
        ...(input?.syncUrl === false || !currentUrl
          ? {}
          : { url: normalizeWorkspaceBrowserUrl(pendingNavigationUrlRef.current ?? currentUrl) }),
      };
      updateBrowserRef.current(browserIdRef.current, patch);
    } catch {
      // webview not yet attached
    }
  }, []);

  useEffect(() => {
    if (!isElectronRuntime()) {
      return;
    }

    const host = webviewHostRef.current;
    const clip = webviewClipRef.current;
    if (!activePartition) {
      host?.replaceChildren();
      removeResidentBrowserWebview(browserId);
      webviewRef.current = null;
      return;
    }

    if (!host || !clip) {
      return;
    }

    let cancelled = false;
    let cleanupGuest = () => {};
    const initializeGuest = async () => {
      const resolvedPartition = await resolveSavedPartition(browserRef.current, routedThroughHost);
      if (cancelled) return;
      host.replaceChildren();

      const currentUrl = browserRef.current?.url ?? initialUrlRef.current;
      const initialUnsafeNavigationMessage = getUnsafeNavigationMessage(
        currentUrl,
        browserErrorLabelsRef.current,
      );
      const webview = acquirePartitionedWebview({
        browserId,
        serverId,
        workspaceId,
        partition: resolvedPartition ?? activePartition,
        initialUrl: initialUnsafeNavigationMessage ? "about:blank" : currentUrl,
      });
      webviewRef.current = webview;
      const onRegistered = () => {
        if (webview.dataset.registeredPartition && queuedNavigationUrlRef.current) {
          const queuedUrl = queuedNavigationUrlRef.current;
          queuedNavigationUrlRef.current = null;
          navigateRef.current(queuedUrl);
        }
      };
      onRegistered();
      webview.addEventListener("paseo-profile-registered", onRegistered);
      releaseResidentBrowserWebview(browserId, webview);
      if (isPresentedRef.current) {
        presentBrowserWebview(
          browserId,
          webview,
          host,
          clip,
          browserViewportRef.current,
          fitToPaneRef.current,
        );
      } else {
        applyInactiveBrowserWebviewViewport(browserId, webview, browserViewportRef.current);
      }
      const sizeObserver =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(() => {
              if (!isPresentedRef.current) {
                return;
              }
              presentBrowserWebview(
                browserIdRef.current,
                webview,
                host,
                clip,
                browserViewportRef.current,
                fitToPaneRef.current,
              );
              rememberResolvedBrowserWebviewSize(browserIdRef.current, webview);
            });

      const handleStartLoading = () => {
        selectorControllerRef.current?.stopForWebview(webview);
        updateBrowser(browserId, { isLoading: true, lastError: null });
        syncNavigationState({ syncUrl: false });
      };
      const handleStopLoading = () => {
        updateBrowser(browserId, { isLoading: false });
        syncNavigationState();
      };
      const handleNavigate = (event: Event) => {
        if (
          !webview.isConnected ||
          (event as Event & { isMainFrame?: boolean }).isMainFrame === false
        )
          return;
        const nextUrl =
          typeof (event as Event & { url?: unknown }).url === "string"
            ? ((event as Event & { url?: string }).url ?? "")
            : (webview.getURL?.() ?? webview.getAttribute("src") ?? "");
        const normalized = normalizeWorkspaceBrowserUrl(nextUrl);
        const previousUrl = browserRef.current?.url ?? initialUrlRef.current;
        pendingNavigationUrlRef.current = null;
        updateBrowser(browserIdRef.current, {
          url: normalized,
          ...(normalized !== previousUrl ? { faviconUrl: null } : {}),
          lastError: null,
        });
        // A retained element belongs to the document being left; keep visual
        // controls from targeting a stale selector on the next page.
        setVisualControlsElement(null);
        syncNavigationState();
      };
      const handleWillNavigate = (event: Event) => {
        const nextUrl =
          typeof (event as Event & { url?: unknown }).url === "string"
            ? ((event as Event & { url?: string }).url ?? "")
            : "";
        if (!nextUrl) {
          return;
        }
        const normalized = normalizeWorkspaceBrowserUrl(nextUrl);
        pendingNavigationUrlRef.current = normalized;
        updateBrowserRef.current(browserIdRef.current, {
          url: normalized,
          ...(normalized !== browserRef.current?.url ? { faviconUrl: null } : {}),
          lastError: null,
        });
        setVisualControlsElement(null);
      };
      const handleTitleUpdated = (event: Event) => {
        const title =
          typeof (event as Event & { title?: unknown }).title === "string"
            ? ((event as Event & { title?: string }).title ?? "")
            : "";
        updateBrowserRef.current(browserIdRef.current, { title });
      };
      const handleFaviconUpdated = (event: Event) => {
        const favicons = Array.isArray((event as Event & { favicons?: unknown[] }).favicons)
          ? ((event as Event & { favicons?: string[] }).favicons ?? [])
          : [];
        updateBrowserRef.current(browserIdRef.current, { faviconUrl: favicons[0] ?? null });
      };
      const handleLoadFailed = (event: Event) => {
        const message = getWebviewLoadErrorMessage(
          event,
          browserErrorLabelsRef.current.failedToLoad,
        );
        if (!message) {
          return;
        }
        updateBrowserRef.current(browserIdRef.current, {
          isLoading: false,
          lastError: message,
        });
      };
      const handleDomReady = () => {
        syncNavigationState();
        // The previous page's overlay is gone after a load; re-apply markers for
        // the freshly loaded document.
        const markers = annotationMarkersRef.current;
        if (markers.length > 0) {
          applyAnnotationMarkers(webview, markers);
        }
      };
      const handleWebviewFocus = () => {
        if (!isPresentedRef.current || isAgentInputMovingFocus(browserIdRef.current)) {
          return;
        }
        onFocusPane?.();
        webview.focus?.();
        const focusBrowser = getDesktopHost()?.browser?.focus;
        if (typeof focusBrowser === "function") {
          void focusBrowser(browserIdRef.current).catch((error) => {
            console.error("[browser-webview] focus failed", error);
          });
        }
      };

      webview.addEventListener("did-start-loading", handleStartLoading);
      webview.addEventListener("did-stop-loading", handleStopLoading);
      webview.addEventListener("will-navigate", handleWillNavigate);
      webview.addEventListener("did-navigate", handleNavigate);
      webview.addEventListener("did-navigate-in-page", handleNavigate);
      webview.addEventListener("page-title-updated", handleTitleUpdated);
      webview.addEventListener("page-favicon-updated", handleFaviconUpdated);
      webview.addEventListener("did-fail-load", handleLoadFailed);
      webview.addEventListener("dom-ready", handleDomReady);
      webview.addEventListener("focus", handleWebviewFocus);
      webview.addEventListener("mousedown", handleWebviewFocus);

      if (isPresentedRef.current) {
        rememberResolvedBrowserWebviewSize(browserId, webview);
      }
      sizeObserver?.observe(host);
      sizeObserver?.observe(clip);
      if (initialUnsafeNavigationMessage) {
        updateBrowserRef.current(browserIdRef.current, {
          isLoading: false,
          lastError: initialUnsafeNavigationMessage,
        });
      }
      setGuestReadyRevision((value) => value + 1);

      cleanupGuest = () => {
        webview.removeEventListener("paseo-profile-registered", onRegistered);
        sizeObserver?.disconnect();
        webview.removeEventListener("did-start-loading", handleStartLoading);
        webview.removeEventListener("did-stop-loading", handleStopLoading);
        webview.removeEventListener("will-navigate", handleWillNavigate);
        webview.removeEventListener("did-navigate", handleNavigate);
        webview.removeEventListener("did-navigate-in-page", handleNavigate);
        webview.removeEventListener("page-title-updated", handleTitleUpdated);
        webview.removeEventListener("page-favicon-updated", handleFaviconUpdated);
        webview.removeEventListener("did-fail-load", handleLoadFailed);
        webview.removeEventListener("dom-ready", handleDomReady);
        webview.removeEventListener("focus", handleWebviewFocus);
        webview.removeEventListener("mousedown", handleWebviewFocus);
        const browserStillExists = Boolean(
          useBrowserStore.getState().browsersById[browserIdRef.current],
        );
        // An app viewer unmounts on recovery/revocation. Dispose its guest instead of
        // parking a live page behind the notice. Desktop switching retains the pane.
        if (getResidentBrowserWebview(browserId) !== webview) {
          webview.remove();
        } else if (browserStillExists && !appModeRef.current) {
          releaseResidentBrowserWebview(browserIdRef.current, webview);
        } else {
          removeResidentBrowserWebview(browserIdRef.current);
        }
        selectorControllerRef.current?.stopForWebview(webview);
        if (webviewRef.current === webview) {
          webviewRef.current = null;
        }
      };
    };
    void initializeGuest().catch(() => {
      if (!cancelled)
        updateBrowser(browserId, {
          isLoading: false,
          lastError:
            "The saved browser profile is unavailable. Choose a profile to reopen this tab. (BROWSER_PROFILE_UNAVAILABLE)",
        });
    });
    return () => {
      cancelled = true;
      cleanupGuest();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePartition, browserId, onFocusPane, serverId, workspaceId, guestRevision]);

  useEffect(() => {
    const guest = webviewRef.current;
    if (!cwd || !guest || !isElectronRuntime()) return;
    const collector = attachPreviewErrorEvidence(
      guest,
      { serverId, workspaceId, browserId, cwd },
      () => ({
        presented: isPresentedRef.current,
        url: browserRef.current?.url ?? null,
        privateRemote:
          !previewScopeRef.current.hostLocal ||
          Boolean(browserRef.current?.profilePartition) ||
          previewScopeRef.current.serverId !== serverId ||
          previewScopeRef.current.workspaceId !== workspaceId ||
          previewScopeRef.current.browserId !== browserId ||
          previewScopeRef.current.cwd !== cwd,
        projectBound:
          appModeRef.current ||
          Boolean(
            serviceForUrl(
              browserRef.current?.url ?? "",
              useSessionStore.getState().sessions[serverId]?.workspaces.get(workspaceId)?.scripts ??
                [],
              "running",
            ),
          ),
      }),
    );
    const refresh = () => collector.refresh();
    guest.addEventListener("did-navigate", refresh);
    guest.addEventListener("did-navigate-in-page", refresh);
    return () => {
      collector.dispose();
      guest.removeEventListener("did-navigate", refresh);
      guest.removeEventListener("did-navigate-in-page", refresh);
    };
  }, [
    cwd,
    serverId,
    workspaceId,
    browserId,
    isPresented,
    onFocusPane,
    previewHostLocal,
    guestReadyRevision,
  ]);

  useEffect(() => {
    const webview = webviewRef.current;
    if (!webview) {
      return;
    }
    if (!isPresented) {
      releaseResidentBrowserWebview(browserId, webview);
      return;
    }
    const host = webviewHostRef.current;
    const clip = webviewClipRef.current;
    if (host && clip) {
      presentBrowserWebview(browserId, webview, host, clip, browserViewport, fitToPaneRef.current);
    }
    if (browserViewport.mode === "fixed") {
      rememberBrowserWebviewSize({
        browserId,
        width: browserViewport.width,
        height: browserViewport.height,
      });
    } else {
      rememberResolvedBrowserWebviewSize(browserId, webview);
    }
  }, [browserId, browserViewport, isPresented, guestReadyRevision]);

  useDisplayFeature({
    browserId,
    layout: foldLayout,
    viewport: browserViewport.mode === "fixed" ? browserViewport : null,
    guestReadyRevision,
    enabled: isPresented,
  });
  useDeviceEmulation({
    browserId,
    deviceId: browser?.deviceEmulationId ?? null,
    viewport: contentBrowserViewport.mode === "fixed" ? contentBrowserViewport : null,
    guestReadyRevision,
    enabled: isPresented,
    foldActive: foldLayout !== null,
  });

  const find = useFindInPage({
    guestRef: webviewRef,
    guestReadyRevision,
    presented: isPresented,
  });
  const openFind = find.openFind;
  const { percent: pageZoom, change: changeZoom } = usePageZoom({
    guestRef: webviewRef,
    guestReadyRevision,
    presented: isPresented,
    url: browser?.url ?? "",
    profileId:
      browser?.profileId && browser.profileId !== "default"
        ? browser.profileId
        : browser?.profileSlug,
    profilePartition: browser?.profilePartition,
  });
  const access = useBrowserSignIn({
    guestRef: webviewRef,
    guestReadyRevision,
    presented: isPresented,
  });

  useRecordVisits({
    guestRef: webviewRef,
    guestReadyRevision,
    profile: addressProfile(browser),
    record: !browser?.profilePartition && !browser?.createdByAgentId,
  });

  const navigate = useCallback(
    (nextUrl: string) => {
      if (!nextUrl.trim()) {
        return;
      }
      const normalizedUrl = normalizeWorkspaceBrowserUrl(nextUrl);
      const unsafeNavigationMessage = getUnsafeNavigationMessage(normalizedUrl, browserErrorLabels);
      const previousUrl = browserRef.current?.url ?? initialUrlRef.current;
      if (unsafeNavigationMessage) {
        updateBrowserRef.current(browserIdRef.current, {
          isLoading: false,
          lastError: unsafeNavigationMessage,
        });
        return;
      }
      const webview = webviewRef.current;
      if (!webview?.isConnected || !webview.dataset.registeredPartition) {
        // Queue navigation submitted before did-attach finishes registering the guest.
        queuedNavigationUrlRef.current = normalizedUrl;
        updateBrowserRef.current(browserIdRef.current, {
          url: normalizedUrl,
          isLoading: true,
          lastError: null,
        });
        return;
      }
      queuedNavigationUrlRef.current = null;
      pendingNavigationUrlRef.current = normalizedUrl;
      updateBrowserRef.current(browserIdRef.current, {
        url: normalizedUrl,
        isLoading: true,
        ...(normalizedUrl !== previousUrl ? { faviconUrl: null } : {}),
        lastError: null,
      });
      if (webview?.loadURL) {
        void webview.loadURL(normalizedUrl).catch((error: unknown) => {
          const message = getLoadUrlRejectionMessage(error, browserErrorLabels.failedToLoad);
          if (!message) {
            return;
          }
          updateBrowserRef.current(browserIdRef.current, {
            isLoading: false,
            lastError: message,
          });
        });
        return;
      }
      if (webview) {
        webview.setAttribute("src", normalizedUrl);
      }
    },
    [browserErrorLabels],
  );
  navigateRef.current = navigate;

  const handleBack = useCallback(() => {
    webviewRef.current?.goBack?.();
    syncNavigationState();
  }, [syncNavigationState]);

  const handleForward = useCallback(() => {
    webviewRef.current?.goForward?.();
    syncNavigationState();
  }, [syncNavigationState]);

  useEffect(() => {
    return () => {
      serviceReloadRef.current?.abort();
      if (serviceReloadRef.current) updateBrowser(browserId, { isLoading: false });
      serviceReloadRef.current = null;
    };
  }, [browserId, serverId, workspaceId, client, updateBrowser]);

  useEffect(() => {
    if (!client) return;
    const shouldKeepAlive = createServiceKeepAliveThrottle();
    return getDesktopHost()?.browser?.onUserInteraction?.((event) => {
      if (event.browserId !== browserId || event.workspaceId !== workspaceId) return;
      const scripts =
        useSessionStore.getState().sessions[serverIdRef.current]?.workspaces.get(workspaceId)
          ?.scripts ?? [];
      const scriptName = serviceForUrl(browserRef.current?.url ?? "", scripts, "running");
      if (!scriptName || !shouldKeepAlive(scriptName)) return;
      void client.keepWorkspaceScriptRunning(workspaceId, scriptName).catch(() => {});
    });
  }, [browserId, workspaceId, client]);

  const handleRefresh = useCallback(() => {
    if (serviceReloadRef.current) return;
    if (browser?.isLoading) {
      webviewRef.current?.stop?.();
      updateBrowser(browserId, { isLoading: false });
      return;
    }
    const getScripts = () =>
      useSessionStore.getState().sessions[serverId]?.workspaces.get(workspaceId)?.scripts ?? [];
    const currentUrl = browserRef.current?.url ?? "";
    const scriptName = stoppedServiceForReload(currentUrl, getScripts());
    if (!scriptName) {
      webviewRef.current?.reload?.();
      return;
    }
    const attempt = new AbortController();
    const webview = webviewRef.current;
    serviceReloadRef.current = attempt;
    updateBrowser(browserId, { isLoading: true, lastError: null });
    const isActive = () =>
      !attempt.signal.aborted &&
      webviewRef.current === webview &&
      browserRef.current?.url === currentUrl;
    void (async () => {
      try {
        if (!client) throw new Error("Client unavailable");
        const result = await client.startWorkspaceScript(workspaceId, scriptName);
        if (result.error) throw new Error("Service start failed");
        if (!isActive()) return;
        await waitForReloadService(
          getScripts,
          useSessionStore.subscribe,
          scriptName,
          attempt.signal,
        );
        if (!isActive()) return;
        updateBrowser(browserId, { isLoading: false });
        webview?.reload?.();
      } catch {
        if (isActive()) {
          updateBrowser(browserId, {
            isLoading: false,
            lastError: `PREVIEW_START_FAILED: ${t("workspace.scripts.states.startFailed", { scriptName })}`,
          });
        }
      } finally {
        if (serviceReloadRef.current === attempt) {
          serviceReloadRef.current = null;
        }
      }
    })();
  }, [browser?.isLoading, browserId, serverId, workspaceId, client, updateBrowser, t]);

  useEffect(() => {
    if (!isElectronRuntime() || !isInteractive) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!appModeRef.current && isFindShortcut(event, findShortcutPlatform())) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        openFind();
        return;
      }
      if (isBrowserShortcutKey(event, "l")) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        focusUrlBar();
        return;
      }
      if (isBrowserShortcutKey(event, "r")) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        handleRefresh();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [focusUrlBar, handleRefresh, isInteractive, openFind]);

  useEffect(() => {
    if (!isElectronRuntime()) {
      return;
    }
    const unsubscribe = getDesktopHost()?.events?.on?.("browser-shortcut", (payload) => {
      if (!isDesktopBrowserShortcutEvent(payload)) {
        return;
      }
      if (payload.browserId ? payload.browserId !== browserIdRef.current : !isInteractive) {
        return;
      }
      if (payload.action === "focus-url") focusUrlBar();
      else if (appModeRef.current) return;
      else if (payload.action === "find") openFind();
      else if (payload.action !== "new-tab") changeZoom(payload.action);
    });

    if (typeof unsubscribe === "function") {
      return unsubscribe;
    }
    return () => {
      void unsubscribe?.then((dispose) => dispose());
    };
  }, [changeZoom, focusUrlBar, isInteractive, openFind]);

  const addElementAttachment = useCallback(
    (
      selection: BrowserElementSelection,
      annotation: BrowserElementAnnotation,
      screenshot?: AttachmentMetadata,
    ) => {
      if (!workspaceAttachmentScopeKey) {
        return;
      }
      setWorkspaceAttachments({
        scopeKey: workspaceAttachmentScopeKey,
        attachments: [
          ...workspaceAttachments,
          {
            kind: "browser_element",
            attachment: buildBrowserElementAttachment(selection, annotation, screenshot),
          },
        ],
      });
    },
    [setWorkspaceAttachments, workspaceAttachmentScopeKey, workspaceAttachments],
  );

  const addPageAttachment = useCallback(
    (input: Parameters<typeof buildBrowserPageAttachment>[0]) => {
      const page = buildBrowserPageAttachment(input);
      if (!workspaceAttachmentScopeKey || !page) {
        return;
      }
      setWorkspaceAttachments({
        scopeKey: workspaceAttachmentScopeKey,
        // One page at a time: what was asked about last is what goes with the message.
        attachments: [
          ...workspaceAttachments.filter((attachment) => attachment.kind !== "browser_page"),
          { kind: "browser_page", attachment: page },
        ],
      });
    },
    [setWorkspaceAttachments, workspaceAttachmentScopeKey, workspaceAttachments],
  );

  const handleAttachPage = useCallback(() => {
    const webview = webviewRef.current;
    if (!webview) {
      return;
    }
    const url = webview.getURL?.();
    const title = webview.getTitle?.();
    // A page that will not answer still goes, without a selection.
    void Promise.resolve(webview.executeJavaScript?.(READ_SELECTION_SCRIPT))
      .catch(() => "")
      .then((selection) => addPageAttachment({ url, title, selection }));
  }, [addPageAttachment]);

  const handleBrowserAsk = useStableEvent((payload: unknown) => {
    const ask = payload as { browserId?: unknown } & Parameters<
      typeof buildBrowserPageAttachment
    >[0];
    if (ask?.browserId === browserIdRef.current) {
      addPageAttachment(ask);
    }
  });

  useEffect(() => {
    if (!isElectronRuntime()) {
      return;
    }
    const unsubscribe = getDesktopHost()?.events?.on?.("browser-ask", handleBrowserAsk);
    if (typeof unsubscribe === "function") {
      return unsubscribe;
    }
    return () => {
      void unsubscribe?.then((dispose) => dispose());
    };
  }, [handleBrowserAsk]);

  const captureElementScreenshot = useCallback(
    async (selection: BrowserElementSelection): Promise<AttachmentMetadata | undefined> => {
      const captureElement = getDesktopHost()?.browser?.captureElement;
      if (typeof captureElement !== "function") {
        return undefined;
      }
      const { x, y, width, height } = selection.boundingRect;
      if (width <= 0 || height <= 0) {
        return undefined;
      }
      try {
        const dataUrl = await captureElement(browserIdRef.current, { x, y, width, height });
        if (!dataUrl) {
          return undefined;
        }
        return await persistAttachmentFromDataUrl({
          dataUrl,
          mimeType: "image/png",
          fileName: `element-${selection.tag}.png`,
        });
      } catch (error) {
        console.warn("[browser-pane] captureElement failed", error);
        return undefined;
      }
    },
    [],
  );

  const screenshotElementToClipboard = useCallback(
    async (selection: BrowserElementSelection) => {
      const text = formatElementAttachment(selection);
      const copyElement = getDesktopHost()?.browser?.copyElement;
      const captureElement = getDesktopHost()?.browser?.captureElement;
      const { x, y, width, height } = selection.boundingRect;

      let imageDataUrl: string | undefined;
      if (typeof captureElement === "function" && width > 0 && height > 0) {
        try {
          const dataUrl = await captureElement(browserIdRef.current, { x, y, width, height });
          imageDataUrl = dataUrl ?? undefined;
        } catch (error) {
          console.warn("[browser-pane] capture element for screenshot failed", error);
        }
      }

      const copiedMessage = imageDataUrl
        ? t("workspace.browser.controls.screenshotCopied")
        : t("workspace.browser.controls.elementCopied");

      // Copy via the main process; the renderer's navigator.clipboard rejects
      // with NotAllowedError because focus is inside the guest <webview>.
      if (typeof copyElement === "function") {
        try {
          const ok = await copyElement({ text, imageDataUrl });
          if (ok) {
            toastRef.current?.show(copiedMessage, { variant: "success" });
          } else {
            toastRef.current?.error(t("workspace.browser.controls.screenshotFailed"));
          }
          return;
        } catch (error) {
          console.warn("[browser-pane] copyElement bridge failed", error);
        }
      }

      // Fallback to expo-clipboard (text only) when the bridge is unavailable.
      try {
        await Clipboard.setStringAsync(text);
        toastRef.current?.show(t("workspace.browser.controls.elementCopied"), {
          variant: "success",
        });
      } catch (error) {
        console.warn("[browser-pane] clipboard fallback failed", error);
        toastRef.current?.error(t("workspace.browser.controls.screenshotFailed"));
      }
    },
    [t],
  );

  const handleSelectorResult = useCallback(
    (selection: BrowserElementSelection, mode: "annotate" | "screenshot") => {
      if (mode === "screenshot") {
        void screenshotElementToClipboard(selection);
        return;
      }
      pendingScreenshotRef.current = undefined;
      releaseScreenshotRef.current?.();
      setPendingSelection(selection);
      void captureElementScreenshot(selection).then((screenshot) => {
        pendingScreenshotRef.current = screenshot;
        // Nothing refers to the picture until the annotation is submitted.
        releaseScreenshotRef.current =
          screenshot && retainAttachmentForGarbageCollection(screenshot.id);
        return undefined;
      });
    },
    [captureElementScreenshot, screenshotElementToClipboard],
  );

  const submitAnnotation = useCallback(
    (annotation: BrowserElementAnnotation) => {
      const selection = pendingSelection;
      const screenshot = pendingScreenshotRef.current;
      pendingScreenshotRef.current = undefined;
      setPendingSelection(null);
      if (!selection) {
        return;
      }
      addElementAttachment(selection, annotation, screenshot);
      releaseScreenshotRef.current?.();
    },
    [addElementAttachment, pendingSelection],
  );

  const cancelAnnotation = useCallback(() => {
    pendingScreenshotRef.current = undefined;
    releaseScreenshotRef.current?.();
    setPendingSelection(null);
  }, []);

  const showSelectorFailure = useCallback(
    (reason: "loading" | "timeout" | "unavailable") => {
      const message =
        reason === "loading"
          ? t("workspace.browser.controls.selectorLoading")
          : t("workspace.browser.controls.selectorFailed");
      toastRef.current?.error(message);
    },
    [t],
  );

  const handleElementSelectorOutcome = useCallback(
    (outcome: ElementSelectorOutcome) => {
      setSelectorMode(null);
      if (outcome.type === "selected") {
        const { selection } = outcome;
        const guest = webviewRef.current;
        sourceSelectionRef.current =
          guest?.executeJavaScript && !browserRef.current?.profilePartition
            ? captureSourceSelection(
                { executeJavaScript: (script) => guest.executeJavaScript!(script) },
                selection.selector,
              ).catch(() => null)
            : Promise.resolve(null);
        const elementText = truncateText(selection.text.trim().replace(/\s+/g, " "), 60);
        setVisualControlsElement(
          elementTarget(
            selection.selector,
            elementText ? `${selection.tag} · ${elementText}` : selection.tag,
            selection.parentChain.length > 0 ? selection.parentChain.join(" > ") : undefined,
          ),
        );
        handleSelectorResult(selection, outcome.mode);
      } else if (outcome.type === "failed") {
        showSelectorFailure(outcome.reason);
      }
    },
    [handleSelectorResult, showSelectorFailure],
  );

  const startElementSelector = useCallback(
    (mode: "annotate" | "screenshot") => {
      if (mode === "annotate" && !workspaceAttachmentScopeKey) {
        showSelectorFailure("unavailable");
        return;
      }
      const webview = webviewRef.current;
      const support = resolveElementInspectorSupport({
        runtime: "electron",
        hasGuest: Boolean(webview),
        privateRemote: Boolean(browserRef.current?.profilePartition),
      });
      if (!support.supported) {
        toastRef.current?.error(ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE);
        return;
      }
      const controller = selectorControllerRef.current;
      if (!webview || !controller) {
        showSelectorFailure("unavailable");
        return;
      }

      const startResult = controller.start({
        webview,
        mode,
        onFinish: handleElementSelectorOutcome,
      });
      if (startResult !== "started") {
        showSelectorFailure(startResult);
        return;
      }

      closeControls();
      pendingScreenshotRef.current = undefined;
      setPendingSelection(null);
      setSelectorMode(mode);
    },
    [closeControls, handleElementSelectorOutcome, showSelectorFailure, workspaceAttachmentScopeKey],
  );

  const cancelElementSelector = useCallback(() => {
    selectorControllerRef.current?.cancel();
    setSelectorMode(null);
  }, []);

  const currentPageUrl = browser?.url ?? null;
  const annotationMarkers = useMemo<BrowserAnnotationMarker[]>(() => {
    if (!currentPageUrl) {
      return [];
    }
    const normalizedCurrent = normalizeWorkspaceBrowserUrl(currentPageUrl);
    const markers: BrowserAnnotationMarker[] = [];
    let index = 0;
    for (const attachment of workspaceAttachments) {
      if (attachment.kind !== "browser_element") {
        continue;
      }
      index += 1;
      if (normalizeWorkspaceBrowserUrl(attachment.attachment.url) !== normalizedCurrent) {
        continue;
      }
      markers.push({ index, selector: attachment.attachment.selector });
    }
    return markers;
  }, [currentPageUrl, workspaceAttachments]);

  const markersKey = useMemo(() => JSON.stringify(annotationMarkers), [annotationMarkers]);
  annotationMarkersRef.current = annotationMarkers;

  useEffect(() => {
    if (!isElectronRuntime()) {
      return;
    }
    const webview = webviewRef.current;
    if (!webview) {
      return;
    }
    if (annotationMarkers.length === 0) {
      clearAnnotationMarkers(webview);
      return;
    }
    applyAnnotationMarkers(webview, annotationMarkers);
    // markersKey captures the marker contents; re-run when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markersKey, currentPageUrl]);

  const handleToggleElementSelector = useCallback(() => {
    if (selectorActive) {
      cancelElementSelector();
      return;
    }
    startElementSelector("annotate");
  }, [cancelElementSelector, selectorActive, startElementSelector]);

  const handleToggleScreenshot = useCallback(() => {
    if (selectorActive) {
      cancelElementSelector();
      return;
    }
    startElementSelector("screenshot");
  }, [cancelElementSelector, selectorActive, startElementSelector]);

  const handleOpenDevTools = useCallback(() => {
    const currentBrowserId = browserIdRef.current;
    const openDevTools = getDesktopHost()?.browser?.openDevTools;
    if (typeof openDevTools !== "function") {
      console.warn("[browser-pane] openDevTools bridge missing", { browserId: currentBrowserId });
      return;
    }
    void openDevTools(currentBrowserId)
      .then((result) => {
        console.info("[browser-pane] openDevTools result", {
          browserId: currentBrowserId,
          result,
        });
        return undefined;
      })
      .catch((error: unknown) => {
        console.warn("[browser-pane] openDevTools failed", { browserId: currentBrowserId, error });
      });
  }, []);

  const visualControlsTokens = useMemo(() => visualTokensFromTheme(theme), [theme]);
  const elementPreviewUnavailableReason = t(
    "workspace.browser.controls.visualControlsElementUnavailable",
  );
  const visualControlsTarget = useMemo<VisualTarget>(
    () =>
      visualControlsElement ??
      surfaceTarget(
        VISUAL_CONTROLS_SURFACE_ID,
        t("workspace.browser.controls.visualControlsSurface"),
      ),
    [visualControlsElement, t],
  );
  // The feature's document transport can only reach elements in this renderer's
  // document. A guest element selector can't be resolved here, so the host
  // surfaces the feature's explicit export-only reason instead of no-oping.
  const visualControlsTransport = useMemo<PreviewStyleTransport>(
    () =>
      visualControlsElement
        ? createInertPreviewTransport(elementPreviewUnavailableReason)
        : createPreviewTransport(),
    [elementPreviewUnavailableReason, visualControlsElement],
  );
  const handleOpenVisualControls = useCallback(() => setVisualControlsOpen(true), []);
  const handleCloseVisualControls = useCallback(() => setVisualControlsOpen(false), []);
  const sourceEditingHost = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceFileEditing === true,
  );
  const supportsSourceEdit = canReviewSource({
    localHost: sourceHostLocal,
    editingHost: sourceEditingHost,
    cwd,
    client,
    element: visualControlsElement,
    browser,
  });
  const reviewVisualSource = useCallback(
    (changeSet: VisualChangeSet) => {
      const guest = webviewRef.current;
      if (
        !sourceHostLocal ||
        !sourceEditingHost ||
        !cwd ||
        !client ||
        !guest?.executeJavaScript ||
        !visualControlsElement ||
        browser?.profilePartition
      )
        return;
      const scope = sourceScopeRef.current;
      sourceEditModel?.dispose();
      const model = new SourceEditModel({
        client,
        cwd,
        changeSet,
        tokens: visualControlsTokens,
        guest: { executeJavaScript: (script) => guest.executeJavaScript!(script) },
        selection: sourceSelectionRef.current,
        checkpoints:
          useSessionStore.getState().sessions[serverId]?.serverInfo?.features
            ?.workspaceFileCheckpoints === true,
        isCurrent: () => {
          const current = sourceScopeRef.current;
          return (
            current.cwd === scope.cwd &&
            current.client === scope.client &&
            current.serverId === scope.serverId &&
            current.workspaceId === scope.workspaceId &&
            current.browserId === scope.browserId &&
            current.element === scope.element &&
            current.presented &&
            !current.privateRemote &&
            webviewRef.current === guest
          );
        },
      });
      setSourceEditModel(model);
      setVisualControlsOpen(false);
    },
    [
      sourceHostLocal,
      sourceEditingHost,
      cwd,
      client,
      visualControlsElement,
      browser?.profilePartition,
      sourceEditModel,
      visualControlsTokens,
      serverId,
    ],
  );
  const closeSourceEdit = useCallback(() => {
    sourceEditModel?.dispose();
    setSourceEditModel(null);
  }, [sourceEditModel]);
  const copyVisualChangeSet = useCallback(
    async (changeSet: VisualChangeSet) => {
      const text = changeSet.diff || changeSet.cssText;
      try {
        await Clipboard.setStringAsync(text);
        toastRef.current?.show(t("workspace.browser.controls.visualControlsCopied"), {
          variant: "success",
        });
      } catch (error) {
        console.warn("[browser-pane] copy visual change set failed", error);
      }
    },
    [t],
  );

  const visualApply = sourceApplyAction(
    supportsSourceEdit,
    reviewVisualSource,
    copyVisualChangeSet,
  );
  const baseIconButtonStyle = useCallback(
    ({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [
      styles.iconButton,
      (hovered || pressed) && styles.iconButtonHovered,
    ],
    [],
  );
  const backIconButtonStyle = useCallback(
    ({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [
      styles.iconButton,
      (hovered || pressed) && styles.iconButtonHovered,
      !browser?.canGoBack && styles.iconButtonDisabled,
    ],
    [browser?.canGoBack],
  );
  const forwardIconButtonStyle = useCallback(
    ({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [
      styles.iconButton,
      (hovered || pressed) && styles.iconButtonHovered,
      !browser?.canGoForward && styles.iconButtonDisabled,
    ],
    [browser?.canGoForward],
  );
  const { rememberedPresetId, rememberSize, handleSelectCustomSize } = usePreviewSizeMemory({
    browserId,
    scope: previewSize,
  });
  const handleViewportChange = useCallback(
    (viewport: BrowserViewport) => {
      setBrowserViewport(browserId, viewport);
      rememberSize(viewport);
    },
    [browserId, setBrowserViewport, rememberSize],
  );
  const isResponsiveDevice = browserViewport.mode === "responsive";

  const handleSelectDeviceSize = useCallback(
    (deviceSizeId: string) => {
      // A named phone or tablet also emulates pixel ratio, touch and user agent.
      const device = findBrowserDevicePreset(deviceSizeId);
      if (device) {
        setBrowserDevice(browserId, device);
        rememberSize(createFixedBrowserViewport(device.width, device.height), device.id);
        return;
      }
      const preset =
        DEVICE_SIZE_PRESETS.find((candidate) => candidate.id === deviceSizeId) ??
        DEVICE_SIZE_PRESETS[0];
      const viewport =
        preset.width === null || preset.height === null
          ? RESPONSIVE_BROWSER_VIEWPORT
          : createFixedBrowserViewport(preset.width, preset.height);
      setBrowserViewport(browserId, viewport);
      rememberSize(viewport, preset.id);
    },
    [browserId, setBrowserDevice, setBrowserViewport, rememberSize],
  );

  const webviewHostStyle = useMemo<CSSProperties>(
    () =>
      isResponsiveDevice || fitToPane
        ? {
            display: "flex",
            flex: 1,
            width: "100%",
            height: "100%",
            minHeight: 0,
            background: fitToPane ? "transparent" : theme.colors.surface0,
          }
        : {
            // Fixed-size device frame, centered within webviewWrap (see styles).
            display: "flex",
            width: browserViewport.width,
            height: browserViewport.height,
            minHeight: 0,
            background: theme.colors.surface0,
            boxShadow: "0 2px 16px rgba(0,0,0,0.25)",
          },
    [browserViewport, isResponsiveDevice, theme.colors.surface0, fitToPane],
  );

  const webviewWrapStyle = useMemo(
    () => [styles.webviewWrap, !isResponsiveDevice && styles.webviewWrapDeviceFrame],
    [isResponsiveDevice],
  );

  const handleToggleRoutingMode = useCallback(() => {
    if (!proxyState.isRemoteHost) {
      return;
    }
    const nextMode = proxyState.effectiveRoutingMode === "host" ? "local" : "host";
    setBrowserRoutingMode(browserId, nextMode);
  }, [browserId, proxyState.effectiveRoutingMode, proxyState.isRemoteHost, setBrowserRoutingMode]);

  const handleBrowseLocally = useCallback(() => {
    setBrowserRoutingMode(browserId, "local");
  }, [browserId, setBrowserRoutingMode]);

  const setWebviewHostNode = useCallback((node: HTMLDivElement | null) => {
    webviewHostRef.current = node;
  }, []);

  const setWebviewClipNode = useCallback((node: unknown) => {
    webviewClipRef.current = node instanceof HTMLElement ? node : null;
  }, []);

  const navigationHeader = useMemo(
    () => (
      <PreviewNavigationHeader
        browserId={browserId}
        browser={browser}
        viewport={browserViewport}
        selectedDeviceSizeId={selectedDeviceSizeId}
        handleSelectDeviceSize={handleSelectDeviceSize}
        handleViewportChange={handleViewportChange}
        rememberedPresetId={rememberedPresetId}
        handleSelectCustomSize={handleSelectCustomSize}
        handleBack={handleBack}
        handleForward={handleForward}
        backIconButtonStyle={backIconButtonStyle}
        forwardIconButtonStyle={forwardIconButtonStyle}
      />
    ),
    [
      browserId,
      browser,
      browserViewport,
      selectedDeviceSizeId,
      handleSelectDeviceSize,
      handleViewportChange,
      rememberedPresetId,
      handleSelectCustomSize,
      handleBack,
      handleForward,
      backIconButtonStyle,
      forwardIconButtonStyle,
    ],
  );
  const openProfiles = useCallback(() => setProfilesOpen(true), []);
  const closeProfiles = useCallback(() => setProfilesOpen(false), []);
  const profileSwitchTarget = useMemo<BrowserProfileSwitchTarget>(
    () => ({
      browserId,
      currentProfileId: browser?.profileId ?? "default",
      isCurrent: () =>
        isPresentedRef.current &&
        browserIdRef.current === browserId &&
        serverIdRef.current === serverId &&
        previewScopeRef.current.workspaceId === workspaceId &&
        !appModeRef.current &&
        !browserRef.current?.profilePartition &&
        Boolean(useBrowserStore.getState().browsersById[browserId]) &&
        useBrowserStore.getState().browsersById[browserId]?.profileId === browser?.profileId,
      replaceGuest: async (profile: BrowserIdentity, isCurrent) => {
        // Through the workspace computer the tab reopens in that computer's session for the profile.
        if (proxyState.effectiveRoutingMode === "host") {
          updateBrowser(browserId, { profileId: profile.id, lastError: null });
          return;
        }
        await replaceResidentBrowserProfile({
          browserId,
          serverId,
          workspaceId,
          url: browserRef.current?.url ?? initialUrlRef.current,
          profile,
          isCurrent,
          onPublish: (candidate) => {
            setSelectorMode(null);
            setVisualControlsElement(null);
            webviewRef.current = candidate as ElectronWebview;
            setGuestRevision((value) => value + 1);
          },
        });
      },
    }),
    [browserId, serverId, workspaceId, browser, proxyState.effectiveRoutingMode, updateBrowser],
  );
  const proxyStatus = useMemo(
    () =>
      proxyState.kind === "ready" ? null : (
        <BrowserProxyStatusPanel state={proxyState} onBrowseLocally={handleBrowseLocally} />
      ),
    [proxyState, handleBrowseLocally],
  );
  const profilePicker = useMemo(
    () => (
      <BrowserProfilesToolbarAction
        browser={browser}
        appControls={renderAppControls}
        onOpen={openProfiles}
        style={baseIconButtonStyle}
        switchTarget={profileSwitchTarget}
      />
    ),
    [browser, renderAppControls, openProfiles, baseIconButtonStyle, profileSwitchTarget],
  );
  if (!isElectronRuntime()) {
    return (
      <View style={styles.unavailableState}>
        <Text style={titleStyle}>{t("workspace.browser.unavailable.title")}</Text>
        <Text style={subtitleStyle}>{t("workspace.browser.unavailable.subtitle")}</Text>
      </View>
    );
  }

  const chrome = (
    <BrowserPaneChrome
      browserId={browserId}
      active={isPresented && isInteractive === true}
      viewport={browserViewport}
      browser={browser}
      handleChromeLayout={handleChromeLayout}
      fitToPane={fitToPane}
      compact={compact}
      narrowChrome={narrowChrome}
      selectedDeviceSizeId={selectedDeviceSizeId}
      handleSelectDeviceSize={handleSelectDeviceSize}
      handleViewportChange={handleViewportChange}
      rememberedPresetId={rememberedPresetId}
      handleSelectCustomSize={handleSelectCustomSize}
      baseIconButtonStyle={baseIconButtonStyle}
      backIconButtonStyle={backIconButtonStyle}
      forwardIconButtonStyle={forwardIconButtonStyle}
      profilePicker={profilePicker}
      toolbarActions={
        <>
          {proxyState.isRemoteHost && !keepsLocalSession ? (
            <BrowserRoutingButton
              serverId={serverId}
              state={proxyState}
              style={baseIconButtonStyle}
              onToggle={handleToggleRoutingMode}
            />
          ) : null}
          {toolbarActions}
        </>
      }
      serverId={serverId}
      workspaceId={workspaceId}
      handleBack={handleBack}
      handleForward={handleForward}
      handleRefresh={handleRefresh}
      handleUrlBarFocus={handleUrlBarFocus}
      navigate={navigate}
      urlInputRef={urlInputRef}
      urlInputStyle={urlInputStyle}
      urlBarText={urlBarText}
      handleOpenDevTools={handleOpenDevTools}
      handleToggleElementSelector={handleToggleElementSelector}
      handleToggleScreenshot={handleToggleScreenshot}
      handleOpenVisualControls={handleOpenVisualControls}
      handleAttachPage={handleAttachPage}
      selectorMode={selectorMode}
      handleOpenFind={openFind}
      pageZoom={pageZoom}
      handleZoom={changeZoom}
    />
  );

  return (
    <>
      <BrowserProfilesModal
        browser={browser}
        appControls={renderAppControls}
        open={profilesOpen}
        presented={isPresented}
        onClose={closeProfiles}
        scopeKey={`${serverId}:${workspaceId}:${browserId}`}
        switchTarget={profileSwitchTarget}
      />
      <BrowserPanePresentation
        appControlsRef={appControlsRef}
        appControls={renderViewerControls(renderAppControls, browser, {
          reload: handleRefresh,
          back: handleBack,
          forward: handleForward,
        })}
        browser={browser}
        compact={compact}
        expanded={expanded}
        fitToPane={fitToPane}
        errorTextStyle={errorTextStyle}
        find={find}
        access={access}
        setWebviewClipNode={setWebviewClipNode}
        webviewWrapStyle={webviewWrapStyle}
        browserId={browserId}
        navigationHeader={navigationHeader}
        setWebviewHostNode={setWebviewHostNode}
        webviewHostStyle={webviewHostStyle}
        proxyStatus={proxyStatus}
        iosSafeArea={iosSafeArea}
        foldLayout={foldLayout}
        pendingSelection={pendingSelection}
        webviewClipRef={webviewClipRef}
        submitAnnotation={submitAnnotation}
        cancelAnnotation={cancelAnnotation}
      >
        {chrome}
      </BrowserPanePresentation>
      {visualControlsOpen ? (
        <VisualControlsSheet
          visible
          title={t("workspace.browser.controls.visualControls")}
          onClose={handleCloseVisualControls}
          target={visualControlsTarget}
          tokens={visualControlsTokens}
          transport={visualControlsTransport}
          onExport={copyVisualChangeSet}
          onApply={visualApply.onApply}
          applyLabel={visualApply.label}
          testID="browser-visual-controls"
        />
      ) : null}
      <SourceEditHost model={sourceEditModel} onClose={closeSourceEdit} />
    </>
  );
}

function BrowserElementAnnotationCard({
  anchor,
  selection,
  onSubmit,
  onCancel,
}: {
  anchor: HTMLElement | null;
  selection: BrowserElementSelection;
  onSubmit: (annotation: BrowserElementAnnotation) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const bounds = useElementBounds(anchor);
  const [comment, setComment] = useState("");
  const commentRef = useRef(comment);
  commentRef.current = comment;

  const handleSubmit = useCallback(() => {
    onSubmit({ comment: commentRef.current });
  }, [onSubmit]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        handleSubmit();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [handleSubmit, onCancel]);

  const elementText = truncateText(selection.text.trim().replace(/\s+/g, " "), 60);
  const elementLabel = elementText ? `${selection.tag} · ${elementText}` : selection.tag;

  if (!bounds) {
    return null;
  }

  return createPortal(
    <View style={[styles.annotationOverlay, bounds]} pointerEvents="box-none">
      <View style={styles.annotationCard}>
        <View style={styles.annotationHeader}>
          <Text numberOfLines={1} style={styles.annotationTitle}>
            {t("workspace.browser.annotate.title")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("workspace.browser.annotate.cancel")}
            onPress={onCancel}
            style={styles.annotationCloseButton}
          >
            <ThemedCloseIcon size={16} uniProps={iconForegroundMutedMapping} />
          </Pressable>
        </View>
        <Text numberOfLines={1} style={styles.annotationElement}>
          {elementLabel}
        </Text>
        <FormTextInput
          accessibilityLabel={t("workspace.browser.annotate.placeholder")}
          autoFocus
          multiline
          numberOfLines={3}
          onChangeText={setComment}
          placeholder={t("workspace.browser.annotate.placeholder")}
          initialValue={comment}
        />
        <View style={styles.annotationActions}>
          <Button variant="ghost" onPress={onCancel}>
            {t("workspace.browser.annotate.cancel")}
          </Button>
          <Button variant="default" onPress={handleSubmit}>
            {t("workspace.browser.annotate.submit")}
          </Button>
        </View>
      </View>
    </View>,
    getOverlayRoot(),
  );
}

const ThemedCloseIcon = withUnistyles(X);
const iconForegroundMutedMapping = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surface0,
  },
  chromeRow: {
    flexWrap: "wrap",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  // The URL-bar toolbar uses Paseo's spacing between its groups.
  urlChrome: { gap: theme.spacing[2] },
  // The expanded Studio preview chrome has no URL bar, so it centers its whole control
  // group on the row instead of pinning the device picker left and the actions right.
  previewChrome: { minHeight: 44, flexWrap: "wrap", justifyContent: "center" },
  previewDevice: {
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  chromeLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 0,
  },
  chromeRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 0,
  },
  compactChrome: { flexWrap: "wrap" },
  compactChromeRight: { flexWrap: "wrap", flexShrink: 1, minWidth: 0 },
  iconButton: {
    width: PREVIEW_TOOLBAR_CONTROL_HEIGHT,
    height: PREVIEW_TOOLBAR_CONTROL_HEIGHT,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomChip: {
    height: PREVIEW_TOOLBAR_CONTROL_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  zoomChipText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  menuTriggerSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  selectorActiveButton: {
    backgroundColor: `${String(theme.colors.accent)}20`,
  },
  iconButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
  iconButtonDisabled: {
    opacity: 0.45,
  },
  urlBarWrap: {
    flex: 1,
    minWidth: 168,
    height: 28,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[2],
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  urlInput: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  metaError: {
    flex: 1,
    fontSize: theme.fontSize.sm,
  },
  webviewWrap: {
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
  },
  // When a fixed device size is active, center the framed webview both axes over
  // a muted backdrop instead of left-aligning it.
  webviewWrapDeviceFrame: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[3],
  },
  deviceTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  toolbarTooltipText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.popoverForeground,
  },
  annotationOverlay: {
    position: "absolute",
    zIndex: 1,
    padding: theme.spacing[3],
    alignItems: "center",
    justifyContent: "flex-end",
  },
  annotationCard: {
    width: "100%",
    maxWidth: 420,
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  annotationHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  annotationTitle: {
    flex: 1,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
    color: theme.colors.foreground,
  },
  annotationCloseButton: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  annotationElement: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    marginBottom: theme.spacing[2],
  },
  annotationActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  unavailableState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  unavailableTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  unavailableSubtitle: {
    fontSize: theme.fontSize.sm,
  },
  routingIconFrame: {
    position: "relative",
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  routingDotHalo: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: STATUS_INDICATOR_FILLED_DOT_SIZE + 3,
    height: STATUS_INDICATOR_FILLED_DOT_SIZE + 3,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  routingDotHaloRest: {
    backgroundColor: theme.colors.surface0,
  },
  routingDotHaloHovered: {
    backgroundColor: theme.colors.surface2,
  },
  routingDot: {
    width: STATUS_INDICATOR_FILLED_DOT_SIZE,
    height: STATUS_INDICATOR_FILLED_DOT_SIZE,
    borderRadius: theme.borderRadius.full,
  },
  routingDotReady: {
    backgroundColor: theme.colors.statusDotSuccess,
  },
  routingDotPending: {
    backgroundColor: theme.colors.statusDotWarning,
  },
  routingDotError: {
    backgroundColor: theme.colors.statusDotDanger,
  },
  proxyStatusContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
    backgroundColor: theme.colors.surface0,
  },
  proxyConnectingCard: {
    alignItems: "center",
    gap: theme.spacing[3],
  },
  proxyConnectingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  proxyConnectingText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
  proxyAlertFrame: {
    width: "100%",
    maxWidth: 420,
  },
}));

function appViewport(
  render: RenderBrowserAppControls | undefined,
  browser: BrowserPaneChromeProps["browser"],
) {
  return render ? RESPONSIVE_BROWSER_VIEWPORT : (browser?.viewport ?? RESPONSIVE_BROWSER_VIEWPORT);
}

function renderViewerControls(
  render: RenderBrowserAppControls | undefined,
  browser: BrowserPaneChromeProps["browser"],
  navigation: BrowserAppNavigation,
) {
  return render?.({
    ...navigation,
    canGoBack: browser?.canGoBack ?? false,
    canGoForward: browser?.canGoForward ?? false,
  });
}
