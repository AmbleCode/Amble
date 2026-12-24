// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createElement, type ReactNode, useCallback, useMemo, useRef } from "react";
import type { RenderBrowserAppControls } from "./app-controls";
export type { BrowserAppNavigation, RenderBrowserAppControls } from "./app-controls";
import type { PreviewSizeScope } from "@/desktop/browser/store";
import { useBrowserStore } from "@/desktop/browser/store";
import {
  getStudioPreviewBridge,
  HostedRenderedViewer,
  type RenderedPreviewInput,
} from "@/features/app-development/app-preview";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, useUnistyles } from "react-native-unistyles";

interface BrowserPaneProps {
  previewBridge?: {
    attachFrame?(input: { viewerId: string; frame: HTMLIFrameElement | null }): void;
    state(input: { viewerId: string }): Promise<{ state: string }>;
  };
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
  /** Used by the desktop pane, the only one with a size picker. */
  previewSize?: PreviewSizeScope;
}

// allow-same-origin is required for app cookies/storage; allow-popups (+ escape) lets an OAuth
// "Continue with …" popup open instead of being silently dropped by the sandbox.
const PRIVATE_PREVIEW_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox";

function RenderedBrowserPane({
  viewerId,
  toolbarActions,
  renderAppControls,
}: {
  viewerId: string;
  toolbarActions?: ReactNode;
  renderAppControls?: RenderBrowserAppControls;
}) {
  const bridge = getStudioPreviewBridge();
  const frame = useCallback(() => {
    if (!bridge?.renderedFrame) return Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
    return bridge.renderedFrame({ viewerId }).catch((error) => {
      void bridge.close({ viewerId }).catch(() => undefined);
      throw error;
    });
  }, [bridge, viewerId]);
  const input = useCallback(
    (event: RenderedPreviewInput) => {
      if (!bridge?.renderedInput) return Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
      return bridge.renderedInput({ viewerId, event }).catch((error) => {
        void bridge.close({ viewerId }).catch(() => undefined);
        throw error;
      });
    },
    [bridge, viewerId],
  );
  const onFailure = useCallback(() => {
    void bridge?.close({ viewerId }).catch(() => undefined);
  }, [bridge, viewerId]);
  return (
    <View style={styles.privateContainer}>
      {renderAppControls?.({})}
      {toolbarActions}
      <HostedRenderedViewer
        width={1280}
        height={720}
        frame={frame}
        frameDelayMs={bridge?.renderedFrameDelayMs?.(viewerId)}
        videoStream={bridge?.renderedVideoStream?.(viewerId)}
        input={input}
        onFailure={onFailure}
      />
    </View>
  );
}

export function BrowserPane({
  browserId,
  toolbarActions,
  renderAppControls,
  previewBridge,
}: BrowserPaneProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const browser = useBrowserStore((state) => state.browsersById[browserId]);
  const renderedViewerId = useMemo(() => {
    if (browser?.url !== "about:blank") return null;
    const match = /^amble-rendered-([a-f0-9]{32})$/.exec(browser?.profilePartition ?? "");
    return match?.[1] ?? null;
  }, [browser?.url, browser?.profilePartition]);
  const privateUrl = useMemo(() => {
    if (!browser?.profilePartition?.startsWith("amble-private-")) return null;
    try {
      const url = new URL(browser.url);
      const localhost =
        url.protocol === "http:" &&
        /^[a-f0-9]{48}\.localhost$/.test(url.hostname) &&
        Boolean(url.port);
      const hosted =
        url.protocol === "https:" &&
        !url.port &&
        /^[a-f0-9]{32}\.preview\.lyrestudio\.net$/.test(url.hostname) &&
        url.pathname === "/__amble/broker" &&
        browser.profilePartition === `amble-private-${url.hostname.slice(0, 32)}`;
      return (localhost || hosted) && url.origin !== window.location.origin ? url.href : null;
    } catch {
      return null;
    }
  }, [browser?.url, browser?.profilePartition]);
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const titleStyle = useMemo(
    () => [styles.title, { color: theme.colors.foreground }],
    [theme.colors.foreground],
  );
  const subtitleStyle = useMemo(
    () => [styles.subtitle, { color: theme.colors.foregroundMuted }],
    [theme.colors.foregroundMuted],
  );

  if (renderedViewerId)
    return (
      <RenderedBrowserPane
        viewerId={renderedViewerId}
        toolbarActions={toolbarActions}
        renderAppControls={renderAppControls}
      />
    );

  if (privateUrl)
    return (
      <View style={styles.privateContainer}>
        {renderAppControls?.({
          reload: () => {
            const frame = frameRef.current;
            if (frame) frame.src = privateUrl;
          },
        })}
        {toolbarActions}
        {createElement("iframe", {
          key: privateUrl,
          title: "Running app",
          src: privateUrl,
          ref: (frame: HTMLIFrameElement | null) => {
            frameRef.current = frame;
            if (!browser.profilePartition) return;
            const viewerId = browser.profilePartition.slice("amble-private-".length);
            (previewBridge ?? getStudioPreviewBridge())?.attachFrame?.({ viewerId, frame });
          },
          // The validated random localhost origin differs from the parent; scripts cannot access
          // the parent DOM to remove this sandbox. Same-origin is needed for app cookies/storage.
          // allow-popups (+ escape) lets an OAuth "Continue with ..." popup open as a real window
          // instead of being silently dropped, which left the viewport blank.
          // oxlint-disable-next-line react/iframe-missing-sandbox
          sandbox: PRIVATE_PREVIEW_SANDBOX,
          referrerPolicy: "no-referrer",
          style: { border: 0, width: "100%", flex: 1, minHeight: 0 },
          onLoad: () => {
            const viewerId = browser.profilePartition!.slice("amble-private-".length);
            void (previewBridge ?? getStudioPreviewBridge())
              ?.state({ viewerId })
              .then((state) => {
                if (useBrowserStore.getState().browsersById[browserId]?.url !== browser.url)
                  return undefined;
                useBrowserStore.getState().updateBrowser(browserId, {
                  isLoading: false,
                  lastError: state.state === "ready" ? null : "PREVIEW_DISCONNECTED",
                });
                return undefined;
              })
              .catch(() => {
                if (useBrowserStore.getState().browsersById[browserId]?.url !== browser.url) return;
                useBrowserStore.getState().updateBrowser(browserId, {
                  isLoading: false,
                  lastError: "PREVIEW_DISCONNECTED",
                });
              });
          },
          onError: () =>
            useBrowserStore
              .getState()
              .updateBrowser(browserId, { isLoading: false, lastError: "PREVIEW_DISCONNECTED" }),
        })}
      </View>
    );
  return (
    <View style={styles.container}>
      {renderAppControls?.({})}
      <Text style={titleStyle}>{t("workspace.browser.unavailable.title")}</Text>
      <Text style={subtitleStyle}>{t("workspace.browser.unavailable.subtitle")}</Text>
      <Text style={subtitleStyle}>{t("workspace.browser.session", { browserId })}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  privateContainer: { flex: 1, minHeight: 0, width: "100%" },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
  },
}));
