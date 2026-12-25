import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, Ref } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  WebView as NativeWebViewComponent,
  type WebViewMessageEvent,
  type WebViewProps,
} from "react-native-webview";
import type {
  StreamEncoder,
  StreamIceServer,
  StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { useRemoteDesktopConsent } from "./consent";
import {
  encodeNativePeerIce,
  encodeNativePeerSignal,
  nativePeerPage,
  parseNativePeerMessage,
} from "./native-peer";
import {
  REMOTE_APP_LAN_ONLY_ON_APPLE,
  REMOTE_APP_LAN_REQUIRED_MESSAGE,
  REMOTE_APP_IOS_V1_DISABLED,
  REMOTE_APP_IOS_V1_MESSAGE,
  isLanActiveConnection,
} from "./policy";
import type { RemoteAppStatus } from "./status";
import { remoteAppStyles } from "./styles";
import { useRemoteViewingStatus } from "./viewing-store";
import { Button } from "@/components/ui/button";
import { AppSizePicker } from "./app-size-picker";
import { useAppSizeMetrics, useAppSizeSession } from "./app-size-session";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle";
import { useStableEvent } from "@/hooks/use-stable-event";
import { usePreviewRating } from "@/features/navigation/product-help/rating-prompt/index";
import { remoteAppRatingOutcome } from "./rating-outcome";
import { i18n } from "@/i18n/i18next";

/**
 * `react-native-webview` declares its component with a defaulted generic that
 * collapses JSX props to `never` under this repo's React types, so the two
 * pieces this viewer uses are declared explicitly.
 */
interface NativeWebViewHandle {
  injectJavaScript(script: string): void;
}

const WebView = NativeWebViewComponent as unknown as ComponentType<
  WebViewProps & { ref?: Ref<NativeWebViewHandle> }
>;

function NativeFrameRateOption({
  option,
  selected,
  onChoose,
}: {
  option: number | null;
  selected: boolean;
  onChoose(value: number | null): void;
}) {
  const choose = useCallback(() => onChoose(option), [onChoose, option]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {option === null ? "Auto · up to 30 fps" : `Up to ${option} fps`}
    </DropdownMenuItem>
  );
}

/**
 * Native (Android/iOS) viewer for a host `remote-app` source. The platform
 * WebView owns the `RTCPeerConnection` (ADR-0030: the viewer ships with the
 * app, no third-party WebRTC binary), and this module owns the session:
 * open, signal relay, input relay, reconnect, teardown.
 *
 * Store policy: an explicit consent prompt precedes the first session and a
 * live indicator shows while it runs (App Review 2.5.14). iOS V1 refuses
 * specific-app sessions entirely, including direct links; see `./policy`.
 *
 * The host offers absolute screen coordinates for pointer input and does not
 * publish the captured window's rectangle, so control here is keyboard and
 * scroll until the host exposes a pointer mapping.
 */

export interface RemoteAppViewerProps {
  serverId: string;
  sourceId: string;
  grant?: "view" | "control";
  title?: string;
  /** Encoder negotiation: the host honors the request or denies it. */
  requestedEncoder?: StreamEncoder;
  /** Per-session caps; the host clamps them to its advertised maximum. */
  maxWidth?: number;
  maxHeight?: number;
  maxBitrateKbps?: number;
  /** Delay before a reconnect attempt. Tests shrink it. */
  reconnectDelayMs?: number;
  /** Policy override seam; production reads the platform constant. */
  appleLanOnly?: boolean;
}

const DEFAULT_RECONNECT_DELAY_MS = 1000;
const MAX_PENDING_SIGNALS = 64;
const NATIVE_PEER_ORIGIN_WHITELIST = ["*"];

export function RemoteAppViewer({
  serverId,
  sourceId,
  grant = "view",
  title,
  requestedEncoder,
  maxWidth,
  maxHeight,
  maxBitrateKbps,
  reconnectDelayMs = DEFAULT_RECONNECT_DELAY_MS,
  appleLanOnly,
}: RemoteAppViewerProps) {
  const previewActivity = useStableEvent(usePreviewActivity());
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const activeConnection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  const acceptedServerIds = useRemoteDesktopConsent((state) => state.acceptedServerIds);
  const acceptRemoteDesktop = useRemoteDesktopConsent((state) => state.accept);
  const consentGranted = acceptedServerIds.includes(serverId);
  const lanOnly = appleLanOnly ?? REMOTE_APP_LAN_ONLY_ON_APPLE;
  const lanRequired = lanOnly && !isLanActiveConnection(activeConnection);
  const gated = REMOTE_APP_IOS_V1_DISABLED || lanRequired || !consentGranted;
  const [status, setStatus] = useState<RemoteAppStatus>({ phase: "connecting" });
  const [attempt, setAttempt] = useState(0);
  usePreviewRating(remoteAppRatingOutcome(status));
  const appSize = useAppSizeSession({
    serverId,
    sourceId,
    client,
    control: grant === "control",
    ready: !gated && isConnected && status.phase === "ready",
  });
  const { bindSession: bindSizeSession, clearSession: clearSizeSession } = appSize;
  const sizeMetrics = useAppSizeMetrics();
  const [hostMaxFrameRate, setHostMaxFrameRate] = useState<number | null>(null);
  const [frameRate, setFrameRate] = useState<number | null>(null);
  const selectedMaxFrameRate =
    hostMaxFrameRate !== null && frameRate !== null ? Math.min(frameRate, hostMaxFrameRate) : null;
  const webViewRef = useRef<NativeWebViewHandle>(null);
  const loadedRef = useRef(false);
  const pendingSignalsRef = useRef<StreamSignal[]>([]);
  const pendingIceRef = useRef<readonly StreamIceServer[] | null>(null);
  const flushRef = useRef<() => void>(() => {});
  const messageHandlerRef = useRef<((event: WebViewMessageEvent) => void) | null>(null);

  const page = useMemo(() => nativePeerPage({ control: grant === "control" }), [grant]);
  const pageSource = useMemo(() => ({ html: page }), [page]);

  useEffect(() => {
    if (!client || !isConnected || gated) {
      setHostMaxFrameRate(null);
      return;
    }
    let disposed = false;
    void (async () => {
      try {
        const result = await client.listStreamApps();
        if (!disposed) setHostMaxFrameRate(result.maxFrameRate ?? null);
      } catch {
        if (!disposed) setHostMaxFrameRate(null);
      }
    })();
    return () => {
      disposed = true;
    };
  }, [client, gated, isConnected]);

  useEffect(() => {
    loadedRef.current = false;
    pendingSignalsRef.current = [];
    pendingIceRef.current = null;
    // Store policy gates: a LAN-required platform or an ungranted consent must
    // never open a session. The overlays below own the explanation.
    if (gated) return;
    if (!client) return;
    if (!isConnected) {
      setStatus((current) => (current.phase === "error" ? current : { phase: "reconnecting" }));
      return;
    }
    setStatus({ phase: "connecting" });
    let disposed = false;
    let sessionId: string | null = null;
    let offSignal: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let opened: { encoder: StreamEncoder; softwareFallback: boolean } | null = null;
    let readyReported = false;
    const fail = (code: string) => {
      if (!disposed) setStatus({ phase: "error", code });
    };
    const reconnect = () => {
      if (disposed || retryTimer) return;
      setStatus({ phase: "reconnecting" });
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!disposed) setAttempt((value) => value + 1);
      }, reconnectDelayMs);
    };
    const injectNow = (signal: StreamSignal) => {
      webViewRef.current?.injectJavaScript(encodeNativePeerSignal(signal));
    };
    const inject = (signal: StreamSignal) => {
      if (loadedRef.current) {
        injectNow(signal);
        return;
      }
      if (pendingSignalsRef.current.length < MAX_PENDING_SIGNALS)
        pendingSignalsRef.current.push(signal);
    };
    const injectIce = (servers: readonly StreamIceServer[]) => {
      if (loadedRef.current && webViewRef.current) {
        webViewRef.current.injectJavaScript(encodeNativePeerIce(servers));
        return;
      }
      pendingIceRef.current = servers;
    };
    flushRef.current = () => {
      // ICE must reach the page before the offer that creates the peer.
      if (pendingIceRef.current) {
        webViewRef.current?.injectJavaScript(encodeNativePeerIce(pendingIceRef.current));
        pendingIceRef.current = null;
      }
      for (const signal of pendingSignalsRef.current.splice(0)) injectNow(signal);
    };
    const reportReady = () => {
      readyReported = true;
      if (opened)
        setStatus({
          phase: "ready",
          encoder: opened.encoder,
          softwareFallback: opened.softwareFallback,
        });
    };

    const start = async () => {
      const response = await client.openStreamSession({
        sourceId,
        grant,
        ...(requestedEncoder !== undefined ? { requestedEncoder } : {}),
        ...(maxWidth !== undefined ? { maxWidth } : {}),
        ...(maxHeight !== undefined ? { maxHeight } : {}),
        ...(maxBitrateKbps !== undefined ? { maxBitrateKbps } : {}),
        ...(selectedMaxFrameRate !== null ? { maxFrameRate: selectedMaxFrameRate } : {}),
      });
      if (disposed) return;
      if (response.result.status !== "opened") {
        fail(response.result.code);
        return;
      }
      const result = response.result;
      sessionId = result.sessionId;
      bindSizeSession(result.sessionId, result.windowResize === true);
      opened = { encoder: result.encoder, softwareFallback: result.softwareFallback === true };
      // A LAN-only platform must not use STUN/TURN: media stays on the LAN.
      injectIce(lanOnly ? [] : (result.iceServers ?? []));
      offSignal = client.on("stream.session.signal", (message) => {
        if (message.payload.sessionId !== result.sessionId) return;
        inject(message.payload.signal);
      });
      if (readyReported) reportReady();
    };

    void start().catch((error) => {
      fail(error instanceof Error ? error.message : "STREAM_UNAVAILABLE");
    });

    messageHandlerRef.current = (event: WebViewMessageEvent) => {
      const message = parseNativePeerMessage(event.nativeEvent.data);
      if (!message || disposed) return;
      if (message.type === "answer" || message.type === "candidate") {
        const current = sessionId;
        if (!current) return;
        void client
          .sendStreamSignal(current, message.signal)
          .then((accepted) => {
            if (!accepted) reconnect();
            return undefined;
          })
          .catch(() => undefined);
        return;
      }
      if (message.type === "input") {
        previewActivity();
        const current = sessionId;
        if (!current || grant !== "control") return;
        void client.sendStreamInput(current, message.event).catch(() => undefined);
        return;
      }
      if (message.type === "ready") {
        reportReady();
        return;
      }
      if (message.type === "state") {
        if (message.state === "failed" || message.state === "disconnected") reconnect();
        return;
      }
      if (message.type !== "error") return;
      fail(message.code);
    };

    return () => {
      disposed = true;
      clearSizeSession(sessionId);
      messageHandlerRef.current = null;
      flushRef.current = () => {};
      if (retryTimer) clearTimeout(retryTimer);
      offSignal?.();
      pendingSignalsRef.current = [];
      if (sessionId) void client.stopStreamSession(sessionId).catch(() => undefined);
    };
  }, [
    attempt,
    bindSizeSession,
    clearSizeSession,
    client,
    gated,
    grant,
    isConnected,
    lanOnly,
    maxBitrateKbps,
    maxHeight,
    maxWidth,
    reconnectDelayMs,
    requestedEncoder,
    selectedMaxFrameRate,
    sourceId,
    previewActivity,
  ]);

  // Publish a live "Remote viewing" note to the sidebar while a session is
  // ready (App Review 2.5.14). Removed on teardown or phase change.
  const startViewing = useRemoteViewingStatus((state) => state.start);
  const stopViewing = useRemoteViewingStatus((state) => state.stop);
  useEffect(() => {
    if (status.phase !== "ready") return;
    startViewing({ serverId, label: title ?? sourceId, role: "viewer" });
    return () => stopViewing(serverId);
  }, [serverId, sourceId, startViewing, status.phase, stopViewing, title]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    messageHandlerRef.current?.(event);
  }, []);
  const handleLoadEnd = useCallback(() => {
    loadedRef.current = true;
    flushRef.current();
  }, []);
  const handleError = useCallback(() => {
    if (!loadedRef.current) setStatus({ phase: "error", code: "STREAM_UNAVAILABLE" });
  }, []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const grantConsent = useCallback(
    () => acceptRemoteDesktop(serverId),
    [acceptRemoteDesktop, serverId],
  );
  const chooseFrameRate = useCallback((value: number | null) => {
    setFrameRate(value);
    setAttempt((current) => current + 1);
  }, []);

  return (
    <View style={remoteAppStyles.root} testID="remote-app-viewer">
      {!gated && (
        <View style={remoteAppStyles.appSizeActions}>
          <Button variant="secondary" onPress={appSize.open} accessibilityLabel="App size">
            App size
          </Button>
        </View>
      )}
      <AppSizePicker
        {...appSize.picker}
        safeSize={sizeMetrics.safeSize}
        fullSize={sizeMetrics.fullSize}
      />
      <View style={remoteAppStyles.surface} onLayout={sizeMetrics.onLayout}>
        {!gated && (
          <WebView
            key={attempt}
            ref={webViewRef}
            source={pageSource}
            originWhitelist={NATIVE_PEER_ORIGIN_WHITELIST}
            javaScriptEnabled
            domStorageEnabled={false}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onMessage={handleMessage}
            onLoadEnd={handleLoadEnd}
            onError={handleError}
            style={remoteAppStyles.surface}
            testID="remote-app-native-surface"
          />
        )}
        {!gated && hostMaxFrameRate !== null && (
          <DropdownMenu compactMode="sheet">
            <DropdownMenuTrigger
              style={remoteAppStyles.frameRateTrigger}
              accessibilityRole="button"
              accessibilityLabel="Frame rate options"
            >
              <Text style={remoteAppStyles.badgeText}>
                {frameRate === null ? "Auto · 30 fps" : `${frameRate} fps`}
              </Text>
            </DropdownMenuTrigger>
            <DropdownMenuContent sheetTitle="Frame rate">
              {([null, 30, 60, 120] as const)
                .filter((option) => option === null || option <= hostMaxFrameRate)
                .map((option) => (
                  <NativeFrameRateOption
                    key={option ?? "auto"}
                    option={option}
                    selected={frameRate === option}
                    onChoose={chooseFrameRate}
                  />
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <NativeViewerStatus
          gated={gated}
          lanRequired={lanRequired}
          status={status}
          title={title ?? sourceId}
          grantConsent={grantConsent}
          retry={retry}
        />
      </View>
    </View>
  );
}

function NativeViewerGate({
  lanRequired,
  grantConsent,
}: {
  lanRequired: boolean;
  grantConsent(): void;
}) {
  if (REMOTE_APP_IOS_V1_DISABLED || lanRequired) {
    const message = REMOTE_APP_IOS_V1_DISABLED
      ? REMOTE_APP_IOS_V1_MESSAGE
      : REMOTE_APP_LAN_REQUIRED_MESSAGE;
    return (
      <Text style={remoteAppStyles.overlayText} accessibilityRole="alert">
        {message}
      </Text>
    );
  }
  return (
    <>
      <Text style={remoteAppStyles.overlayText}>
        {i18n.t("remoteDesktopSession.consent.title")}
      </Text>
      <Text style={remoteAppStyles.overlayText}>{i18n.t("remoteDesktopSession.consent.body")}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={grantConsent}
        style={remoteAppStyles.retry}
        testID="remote-app-consent-accept"
      >
        <Text style={remoteAppStyles.retryText}>
          {i18n.t("remoteDesktopSession.consent.action")}
        </Text>
      </Pressable>
    </>
  );
}

/** Presentation only; the viewer above retains admission, input and teardown. */
function NativeViewerStatus({
  gated,
  lanRequired,
  status,
  title,
  grantConsent,
  retry,
}: {
  gated: boolean;
  lanRequired: boolean;
  status: RemoteAppStatus;
  title: string;
  grantConsent(): void;
  retry(): void;
}) {
  if (gated)
    return (
      <View style={remoteAppStyles.overlay} testID="remote-app-gate">
        <NativeViewerGate lanRequired={lanRequired} grantConsent={grantConsent} />
      </View>
    );
  return (
    <>
      {status.phase === "ready" && status.softwareFallback ? (
        <View style={remoteAppStyles.badge} testID="remote-app-software-fallback">
          <Text style={remoteAppStyles.badgeText}>Software encoding</Text>
        </View>
      ) : null}
      {status.phase === "ready" ? (
        <View
          style={remoteAppStyles.liveIndicator}
          accessibilityRole="text"
          accessibilityLabel={i18n.t("remoteDesktopSession.consent.sharingActive")}
          testID="remote-app-live-indicator"
        >
          <View style={remoteAppStyles.liveDot} />
          <Text style={remoteAppStyles.liveText}>
            {i18n.t("remoteDesktopSession.consent.live")}
          </Text>
        </View>
      ) : null}
      {status.phase === "connecting" ? (
        <View style={remoteAppStyles.overlay}>
          <Text style={remoteAppStyles.overlayText}>Connecting to {title}...</Text>
        </View>
      ) : null}
      {status.phase === "reconnecting" ? (
        <View style={remoteAppStyles.overlay}>
          <Text style={remoteAppStyles.overlayText} testID="remote-app-reconnecting">
            Reconnecting to {title}...
          </Text>
        </View>
      ) : null}
      {status.phase === "error" ? (
        <View style={remoteAppStyles.overlay}>
          <Text style={remoteAppStyles.overlayText} accessibilityRole="alert">
            {status.code}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={remoteAppStyles.retry}
            testID="remote-app-retry"
          >
            <Text style={remoteAppStyles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}
