import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSubTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { RemotePreviewToolbar, RemotePreviewNotice, previewStyles } from "./preview-toolbar";
import type { StreamEncoder, StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { attachPointerInput, type PointerInputElement } from "./pointer-input";
import { attachKeyboardInput } from "./keyboard-input";
import { applyRemoteSignal, createWebRtcPeer, toStreamCandidate, type RemotePeer } from "./signals";
import type { RemoteAppStatus } from "./status";
import { remoteAppStyles } from "./styles";
import { useRemoteViewingStatus } from "./viewing-store";
import { startStreamQualityMonitor, type StreamQualityUpdate } from "./stream-quality";
import { applyLocalStreamPlayback } from "./stream-playback";
import { AppQualityOptions, appCaptureLimits, type AppResolution } from "./app-quality-options";
import { AppSizePicker } from "./app-size-picker";
import { useAppSizeMetrics, useAppSizeSession } from "./app-size-session";

/**
 * In-app WebRTC viewer for a host `remote-app` source. Web/Electron only: it
 * opens a session on the host, answers the capture page's offer, and renders
 * the incoming track. Native clients render the same session through
 * `viewer.native.tsx` (platform WebView WebRTC); the base module fails closed.
 *
 * A session is daemon-leased (five minutes on the relay door); there is no
 * renew RPC, so a drop reopens a fresh session. The viewer reports that as
 * `reconnecting` and retries after a bounded delay while the host is
 * reachable. The daemon retires the session when the capture ends; this viewer
 * learns that when signaling stops (a failed signal send reopens too).
 */

export type { RemoteAppStatus } from "./status";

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
  /** Test seam: a fake peer factory; production uses WebRTC. */
  createPeer?: (iceServers?: readonly StreamIceServer[]) => RemotePeer | null;
  /** Return to the owning source chooser after this viewer disconnects. */
  onDisconnect?: () => void;
  viewingStatusId?: string;
}

const DEFAULT_RECONNECT_DELAY_MS = 1000;
const ROUTE_LABELS = { relay: "Relayed path", direct: "Direct path" };

/** One status word for the toolbar; kept out of the component to bound its complexity. */
function remoteAppStatusLabel(input: {
  live: boolean;
  paused: boolean;
  phase: RemoteAppStatus["phase"];
  control: boolean;
}): string {
  if (input.live) return input.control ? "Live · Control" : "Live · View only";
  if (input.paused) return "Disconnected";
  if (input.phase === "error") return "Unavailable";
  if (input.phase === "reconnecting") return "Reconnecting";
  return "Connecting";
}

/** Shared wording for an evidenced quality warning. */
function streamWarningText(warning: StreamQualityUpdate["warning"]): string {
  switch (warning) {
    case "packet-loss":
      return "Packet loss is affecting this stream.";
    case "high-jitter":
      return "Network jitter is affecting this stream.";
    case "high-latency":
      return "This connection has a high round trip time. Input may feel slow.";
    default:
      return "This device is decoding this stream slowly.";
  }
}

function AppFrameRateOption({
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
      {option === null ? "Automatic · up to 30 fps" : `Up to ${option} fps`}
    </DropdownMenuItem>
  );
}

interface AppViewerOptionPageProps {
  viewOnly: boolean;
  toggleControl(): void;
  fit: "contain" | "cover";
  toggleFit(): void;
  openAppSize(): void;
  showStats: boolean;
  toggleStats(): void;
  showWarnings: boolean;
  toggleWarnings(): void;
  resolution: AppResolution;
  setResolution(value: AppResolution): void;
  bitrate: number | null;
  setBitrate(value: number | null): void;
  hostMaxFrameRate: number | null;
  frameRate: number | null;
  setFrameRate(value: number | null): void;
  hasRemoteAudio: boolean;
  muteWhenInactive: boolean;
  toggleMuteWhenInactive(): void;
}

function appViewerOptionPages({
  viewOnly,
  toggleControl,
  fit,
  toggleFit,
  openAppSize,
  showStats,
  toggleStats,
  showWarnings,
  toggleWarnings,
  resolution,
  setResolution,
  bitrate,
  setBitrate,
  hostMaxFrameRate,
  frameRate,
  setFrameRate,
  hasRemoteAudio,
  muteWhenInactive,
  toggleMuteWhenInactive,
}: AppViewerOptionPageProps): readonly MenuPageDefinition[] {
  return [
    {
      id: "app-interaction",
      title: "Interaction",
      content: (
        <>
          <DropdownMenuItem selected={!viewOnly} onSelect={!viewOnly ? undefined : toggleControl}>
            Control
          </DropdownMenuItem>
          <DropdownMenuItem selected={viewOnly} onSelect={viewOnly ? undefined : toggleControl}>
            View only
          </DropdownMenuItem>
        </>
      ),
    },
    {
      id: "app-display",
      title: "Display",
      content: (
        <>
          <DropdownMenuItem
            selected={fit === "contain"}
            onSelect={fit === "contain" ? undefined : toggleFit}
          >
            Fit whole image
          </DropdownMenuItem>
          <DropdownMenuItem
            selected={fit === "cover"}
            onSelect={fit === "cover" ? undefined : toggleFit}
          >
            Fill pane (crop edges)
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openAppSize}>App size</DropdownMenuItem>
        </>
      ),
    },
    {
      id: "app-connection",
      title: "Connection",
      content: (
        <>
          <DropdownMenuItem selected={showStats} onSelect={toggleStats}>
            Show performance stats
          </DropdownMenuItem>
          <DropdownMenuItem selected={showWarnings} onSelect={toggleWarnings}>
            Connection quality warnings
          </DropdownMenuItem>
        </>
      ),
    },
    {
      id: "app-video-quality",
      title: "Video quality",
      content: (
        <AppQualityOptions
          resolution={resolution}
          onResolution={setResolution}
          bitrate={bitrate}
          onBitrate={setBitrate}
        />
      ),
    },
    ...(hostMaxFrameRate !== null
      ? [
          {
            id: "app-quality",
            title: "Frame rate",
            content: (
              <>
                <DropdownMenuLabel>Frame rate ceiling · Reconnects this view</DropdownMenuLabel>
                {([null, 30, 60, 120] as const)
                  .filter((option) => option === null || option <= hostMaxFrameRate)
                  .map((option) => (
                    <AppFrameRateOption
                      key={option ?? "auto"}
                      option={option}
                      selected={frameRate === option}
                      onChoose={setFrameRate}
                    />
                  ))}
                <DropdownMenuLabel>
                  Actual frame rate depends on the computer and connection.
                </DropdownMenuLabel>
              </>
            ),
          },
        ]
      : []),
    {
      id: "app-audio",
      title: "Audio",
      content: hasRemoteAudio ? (
        <DropdownMenuItem selected={muteWhenInactive} onSelect={toggleMuteWhenInactive}>
          Mute stream when client is inactive
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuLabel>Host audio is unavailable in this stream.</DropdownMenuLabel>
          <DropdownMenuLabel>
            Host speaker mute and stereo selection are unavailable.
          </DropdownMenuLabel>
        </>
      ),
    },
  ];
}

interface AppViewerOptionsProps {
  grant: "view" | "control";
  viewOnly: boolean;
  fit: "contain" | "cover";
  resolution: AppResolution;
  hostMaxFrameRate: number | null;
  frameRate: number | null;
  hasRemoteAudio: boolean;
  fullscreenActive: boolean;
  effectiveGrant: "view" | "control";
  pointerLocked: boolean;
}

function AppViewerOptions({
  grant,
  viewOnly,
  fit,
  resolution,
  hostMaxFrameRate,
  frameRate,
  hasRemoteAudio,
  fullscreenActive,
  effectiveGrant,
  pointerLocked,
}: AppViewerOptionsProps) {
  return (
    <>
      {grant === "control" ? (
        <DropdownMenuSubTrigger id="app-interaction" value={viewOnly ? "View only" : "Control"}>
          Interaction
        </DropdownMenuSubTrigger>
      ) : null}
      <DropdownMenuSubTrigger id="app-display" value={fit === "cover" ? "Fill" : "Fit"}>
        Display
      </DropdownMenuSubTrigger>
      <DropdownMenuSubTrigger id="app-connection">Connection</DropdownMenuSubTrigger>
      <DropdownMenuSubTrigger
        id="app-video-quality"
        value={resolution === "native" ? "Native" : resolution}
      >
        Video quality
      </DropdownMenuSubTrigger>
      {hostMaxFrameRate !== null && (
        <DropdownMenuSubTrigger
          id="app-quality"
          value={frameRate === null ? "Auto" : `${frameRate} fps`}
        >
          Frame rate
        </DropdownMenuSubTrigger>
      )}
      <DropdownMenuSubTrigger id="app-audio" value={hasRemoteAudio ? "On" : "Unavailable"}>
        Audio
      </DropdownMenuSubTrigger>
      <DropdownMenuLabel>
        {fullscreenActive && effectiveGrant === "control" && !pointerLocked
          ? "Click the view to capture the mouse. Escape releases it."
          : "This preview shares only the selected app."}
      </DropdownMenuLabel>
    </>
  );
}

function streamQualitySummary(update: StreamQualityUpdate | null): string {
  const metrics = update?.metrics;
  if (update?.availability !== "measured" || !metrics) return "Performance data unavailable";
  return (
    [
      metrics.width && metrics.height ? `${metrics.width}×${metrics.height}` : null,
      metrics.decodedFps !== undefined ? `${metrics.decodedFps} fps` : null,
      metrics.bitrateKbps !== undefined ? `${metrics.bitrateKbps} kbps` : null,
      metrics.packetLossPercent !== undefined ? `${metrics.packetLossPercent}% loss` : null,
      metrics.jitterMs !== undefined ? `${metrics.jitterMs} ms jitter` : null,
      metrics.roundTripTimeMs !== undefined ? `${metrics.roundTripTimeMs} ms round trip` : null,
      metrics.route ? ROUTE_LABELS[metrics.route] : null,
      metrics.codec ? metrics.codec.toUpperCase() : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Performance data unavailable"
  );
}

function AppViewerQualityOverlay({
  live,
  showStats,
  showWarnings,
  qualityUpdate,
}: {
  live: boolean;
  showStats: boolean;
  showWarnings: boolean;
  qualityUpdate: StreamQualityUpdate | null;
}) {
  if (!live || !(showStats || (showWarnings && qualityUpdate?.warning))) return null;
  return (
    <View style={remoteAppStyles.qualityOverlay} pointerEvents="none">
      {showStats && (
        <Text style={remoteAppStyles.qualityText}>{streamQualitySummary(qualityUpdate)}</Text>
      )}
      {showWarnings && qualityUpdate?.warning && (
        <Text style={remoteAppStyles.qualityText}>{streamWarningText(qualityUpdate.warning)}</Text>
      )}
    </View>
  );
}

function AppViewerNotice({
  paused,
  status,
  title,
  retry,
}: {
  paused: boolean;
  status: RemoteAppStatus;
  title: string | undefined;
  retry(): void;
}) {
  return (
    <>
      {paused && (
        <RemotePreviewNotice
          title="Preview disconnected"
          message="Connect again to view this app."
          onRetry={retry}
          retryLabel="Connect"
        />
      )}
      {!paused && status.phase === "connecting" && (
        <RemotePreviewNotice
          title="Opening app preview"
          message={`Connecting to ${title ?? "your app"}...`}
        />
      )}
      {!paused && status.phase === "reconnecting" && (
        <RemotePreviewNotice
          title="Restoring your connection"
          message={`Reconnecting to ${title ?? "your app"}...`}
          testID="remote-app-reconnecting"
        />
      )}
      {!paused && status.phase === "error" && (
        <RemotePreviewNotice
          title="App preview unavailable"
          message="Check that the computer is online and this app is still shared with you."
          detail={status.code}
          onRetry={retry}
          testID="remote-app-retry"
        />
      )}
    </>
  );
}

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
  createPeer,
  onDisconnect,
  viewingStatusId,
}: RemoteAppViewerProps) {
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const [status, setStatus] = useState<RemoteAppStatus>({ phase: "connecting" });
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [qualityUpdate, setQualityUpdate] = useState<StreamQualityUpdate | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showWarnings, setShowWarnings] = useState(true);
  const [muteWhenInactive, setMuteWhenInactive] = useState(true);
  const [clientActive, setClientActive] = useState(true);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);
  const [hostMaxFrameRate, setHostMaxFrameRate] = useState<number | null>(null);
  const [resolution, setResolution] = useState<AppResolution>("native");
  const [bitrate, setBitrate] = useState<number | null>(null);
  const {
    maxWidth: captureWidth,
    maxHeight: captureHeight,
    maxBitrateKbps: captureBitrate,
  } = appCaptureLimits(resolution, bitrate, { maxWidth, maxHeight, maxBitrateKbps });
  const [frameRate, setFrameRate] = useState<number | null>(null);
  const selectedMaxFrameRate =
    hostMaxFrameRate !== null && frameRate !== null ? Math.min(frameRate, hostMaxFrameRate) : null;
  const effectiveGrant = grant === "control" && !viewOnly ? "control" : "view";
  const appSize = useAppSizeSession({
    serverId,
    sourceId,
    client,
    control: effectiveGrant === "control",
    ready: isConnected && !paused && status.phase === "ready",
  });
  const { bindSession: bindSizeSession, clearSession: clearSizeSession } = appSize;
  const sizeMetrics = useAppSizeMetrics();
  const rootRef = useRef<View | null>(null);
  const containerRef = useRef<View | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const clientActiveRef = useRef(clientActive);
  const muteWhenInactiveRef = useRef(muteWhenInactive);
  clientActiveRef.current = clientActive;
  muteWhenInactiveRef.current = muteWhenInactive;
  const controlInputReady = useRef(false);
  const stopOwnedSession = useRef<() => Promise<void>>(async () => {});
  const stopBeforeOpen = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!client || !isConnected) {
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
  }, [client, isConnected]);
  useEffect(() => {
    const update = () => {
      const active = document.fullscreenElement === (rootRef.current as unknown as HTMLElement);
      setFullscreenActive(active);
      if (!active && document.pointerLockElement === videoRef.current) document.exitPointerLock?.();
    };
    const updatePointer = () => setPointerLocked(document.pointerLockElement === videoRef.current);
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("pointerlockchange", updatePointer);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("pointerlockchange", updatePointer);
      if (document.pointerLockElement === videoRef.current) document.exitPointerLock?.();
    };
  }, []);

  // Web-only module: attach a real <video> to the RN Web view's DOM node.
  useEffect(() => {
    const node = containerRef.current as unknown as HTMLElement | null;
    if (!node || typeof document === "undefined") return;
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.tabIndex = 0;
    video.style.width = "100%";
    video.style.height = "100%";
    video.style.objectFit = fitRef.current;
    video.style.background = "#000";
    node.appendChild(video);
    videoRef.current = video;
    return () => {
      videoRef.current = null;
      video.remove();
    };
  }, []);

  useEffect(() => {
    videoRef.current?.setAttribute("aria-label", `${title ?? "Shared app"} preview`);
  }, [title]);
  useEffect(() => {
    if (videoRef.current) videoRef.current.style.objectFit = fit;
  }, [fit]);
  useEffect(() => {
    const update = () =>
      setClientActive(document.visibilityState === "visible" && document.hasFocus());
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    if (videoRef.current)
      applyLocalStreamPlayback(videoRef.current, {
        active: clientActive || !muteWhenInactive,
        muted: false,
        volume: 1,
      });
  }, [clientActive, muteWhenInactive]);

  useEffect(() => {
    if (!client || paused) return;
    if (!isConnected) {
      // The daemon session cannot outlive its transport. Reopening when the
      // runtime returns is the lease refresh this door offers.
      setStatus((current) => (current.phase === "error" ? current : { phase: "reconnecting" }));
      return;
    }
    setStatus({ phase: "connecting" });
    let disposed = false;
    let sessionId: string | null = null;
    let mediaConnected = true;
    let peer: RemotePeer | null = null;
    let offSignal: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let detachInput: (() => void) | null = null;
    let stopQuality = () => {};
    let startPromise: Promise<void> | null = null;
    let stopPromise: Promise<void> | null = null;
    const priorStop = stopBeforeOpen.current;
    const stopSession = (): Promise<void> => {
      if (stopPromise) return stopPromise;
      disposed = true;
      clearSizeSession(sessionId);
      if (retryTimer) clearTimeout(retryTimer);
      detachInput?.();
      stopQuality();
      setQualityUpdate(null);
      setHasRemoteAudio(false);
      controlInputReady.current = false;
      if (document.pointerLockElement === videoRef.current) document.exitPointerLock?.();
      offSignal?.();
      peer?.close();
      if (videoRef.current) videoRef.current.srcObject = null;
      stopPromise = (async () => {
        await startPromise;
        if (sessionId) await client.stopStreamSession(sessionId).catch(() => undefined);
      })();
      return stopPromise;
    };
    stopOwnedSession.current = stopSession;
    const fail = (code: string) => {
      if (!disposed) {
        stopQuality();
        setStatus({ phase: "error", code });
      }
    };
    const reconnect = () => {
      if (disposed || retryTimer) return;
      setStatus({ phase: "reconnecting" });
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!disposed) setAttempt((value) => value + 1);
      }, reconnectDelayMs);
    };

    const start = async () => {
      await priorStop;
      if (disposed) return;
      const response = await client.openStreamSession({
        sourceId,
        grant: effectiveGrant,
        ...(requestedEncoder !== undefined ? { requestedEncoder } : {}),
        ...(captureWidth !== undefined ? { maxWidth: captureWidth } : {}),
        ...(captureHeight !== undefined ? { maxHeight: captureHeight } : {}),
        ...(captureBitrate !== undefined ? { maxBitrateKbps: captureBitrate } : {}),
        ...(selectedMaxFrameRate !== null ? { maxFrameRate: selectedMaxFrameRate } : {}),
      });
      if (disposed) {
        if (response.result.status === "opened") sessionId = response.result.sessionId;
        return;
      }
      if (response.result.status !== "opened") {
        fail(response.result.code);
        return;
      }
      const opened = response.result;
      sessionId = opened.sessionId;
      bindSizeSession(opened.sessionId, opened.windowResize === true);
      // The peer is created after admission so the host's STUN/TURN servers
      // apply from the first ICE gathering pass.
      peer = (createPeer ?? createWebRtcPeer)(opened.iceServers ?? []);
      if (!peer) {
        fail("STREAM_UNAVAILABLE");
        return;
      }
      const activePeer = peer;
      // A hidden document measures nothing: a still background tab decodes no
      // frames, and reading its stats would describe an idle tab as a stall.
      // The monitor keeps its own state, so returning to view resumes measuring
      // the same session rather than starting a new one.
      stopQuality = startStreamQualityMonitor({
        readStats: async () => {
          if (
            disposed ||
            document.visibilityState !== "visible" ||
            !clientActiveRef.current ||
            !mediaConnected
          )
            return [];
          return (await activePeer.getStats?.()) ?? [];
        },
        onUpdate: (update) => {
          if (!disposed) setQualityUpdate(update);
        },
      });
      // Pointer input is only sent when the host can map normalized
      // coordinates into the captured window; otherwise it stays unwired.
      if (effectiveGrant === "control" && opened.pointerSpace === "normalized") {
        controlInputReady.current = true;
        const video = videoRef.current;
        const detachPointer = attachPointerInput(
          video as PointerInputElement | null,
          (event) => {
            void client.sendStreamInput(opened.sessionId, event).catch(() => undefined);
          },
          () => fitRef.current,
          () => document.pointerLockElement === video,
        );
        const requestPointerLock = () => {
          if (document.fullscreenElement === (rootRef.current as unknown as HTMLElement))
            void Promise.resolve(video?.requestPointerLock?.()).catch(() => undefined);
        };
        video?.addEventListener("click", requestPointerLock);
        const detachKeyboard = attachKeyboardInput(
          video,
          (event) => {
            void client.sendStreamInput(opened.sessionId, event).catch(() => undefined);
          },
          () => {
            if (document.fullscreenElement !== (rootRef.current as unknown as HTMLElement))
              return false;
            void document.exitFullscreen().catch(() => undefined);
            return true;
          },
        );
        detachInput = () => {
          video?.removeEventListener("click", requestPointerLock);
          detachPointer();
          detachKeyboard();
        };
      }
      offSignal = client.on("stream.session.signal", (message) => {
        if (message.payload.sessionId !== opened.sessionId) return;
        void (async () => {
          try {
            const reply = await applyRemoteSignal(activePeer, message.payload.signal);
            if (reply && !disposed) {
              const accepted = await client.sendStreamSignal(opened.sessionId, reply);
              // A refused signal means the daemon retired the session
              // (capture ended, revoked, lease expired): reopen it.
              if (!accepted) reconnect();
            }
          } catch {
            fail("STREAM_UNAVAILABLE");
          }
        })();
      });
      activePeer.setIceCandidateHandler((event) => {
        if (!event.candidate || !sessionId) return;
        void client
          .sendStreamSignal(sessionId, toStreamCandidate(event.candidate))
          .catch(() => undefined);
      });
      activePeer.setConnectionStateHandler?.((state) => {
        if (state === "connected") mediaConnected = true;
        if (state === "failed" || state === "disconnected") mediaConnected = false;
        if (state === "failed" || state === "disconnected") reconnect();
      });
      activePeer.setTrackHandler((event) => {
        const video = videoRef.current;
        const stream = event.streams[0];
        if (video && stream) {
          video.srcObject = stream as MediaStream;
          setHasRemoteAudio(
            applyLocalStreamPlayback(video, {
              active: clientActiveRef.current || !muteWhenInactiveRef.current,
              muted: false,
              volume: 1,
            }).hasAudio,
          );
          void video.play().catch(() => undefined);
        }
        if (!disposed)
          setStatus({
            phase: "ready",
            encoder: opened.encoder,
            softwareFallback: opened.softwareFallback === true,
          });
      });
    };

    startPromise = start().catch(() => fail("STREAM_UNAVAILABLE"));

    return () => {
      if (stopOwnedSession.current === stopSession) stopOwnedSession.current = async () => {};
      stopBeforeOpen.current = stopSession();
    };
  }, [
    attempt,
    bindSizeSession,
    clearSizeSession,
    client,
    createPeer,
    effectiveGrant,
    paused,
    isConnected,
    captureBitrate,
    captureHeight,
    captureWidth,
    selectedMaxFrameRate,
    reconnectDelayMs,
    requestedEncoder,
    sourceId,
  ]);

  const retry = useCallback(() => {
    setPaused(false);
    setAttempt((value) => value + 1);
  }, []);
  const disconnect = useCallback(() => {
    setPaused(true);
    void stopOwnedSession.current().then(() => onDisconnect?.());
  }, [onDisconnect]);
  const toggleControl = useCallback(() => setViewOnly((value) => !value), []);
  const toggleFit = useCallback(
    () => setFit((value) => (value === "contain" ? "cover" : "contain")),
    [],
  );
  const toggleStats = useCallback(() => setShowStats((value) => !value), []);
  const toggleWarnings = useCallback(() => setShowWarnings((value) => !value), []);
  const toggleMuteWhenInactive = useCallback(() => setMuteWhenInactive((value) => !value), []);
  const fullscreen = useCallback(() => {
    if (document.fullscreenElement === (rootRef.current as unknown as HTMLElement)) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void (rootRef.current as unknown as HTMLElement)
      ?.requestFullscreen?.()
      .then(() => {
        if (controlInputReady.current)
          void Promise.resolve(videoRef.current?.requestPointerLock?.()).catch(() => undefined);
        return undefined;
      })
      .catch(() => undefined);
  }, []);
  const disconnectAndExitFullscreen = useCallback(() => {
    if (document.pointerLockElement === videoRef.current) document.exitPointerLock?.();
    if (document.fullscreenElement === (rootRef.current as unknown as HTMLElement))
      void document.exitFullscreen().catch(() => undefined);
    disconnect();
  }, [disconnect]);

  // Publish a live "Remote viewing" note to the sidebar while a session is
  // ready (App Review 2.5.14). Removed on teardown or phase change.
  const startViewing = useRemoteViewingStatus((state) => state.start);
  const stopViewing = useRemoteViewingStatus((state) => state.stop);
  const viewingKey = viewingStatusId ?? serverId;
  useEffect(() => {
    if (paused || status.phase !== "ready") return;
    startViewing({ serverId: viewingKey, label: title ?? sourceId, role: "viewer" });
    return () => stopViewing(viewingKey);
  }, [viewingKey, sourceId, startViewing, status.phase, stopViewing, title, paused]);

  const live = !paused && status.phase === "ready";
  const stateLabel = remoteAppStatusLabel({
    live,
    paused,
    phase: status.phase,
    control: effectiveGrant === "control",
  });
  const softwareFallback = status.phase === "ready" && status.softwareFallback === true;
  const viewerOptions = useMemo(
    () => (
      <AppViewerOptions
        grant={grant}
        viewOnly={viewOnly}
        fit={fit}
        resolution={resolution}
        hostMaxFrameRate={hostMaxFrameRate}
        frameRate={frameRate}
        hasRemoteAudio={hasRemoteAudio}
        fullscreenActive={fullscreenActive}
        effectiveGrant={effectiveGrant}
        pointerLocked={pointerLocked}
      />
    ),
    [
      grant,
      viewOnly,
      fit,
      resolution,
      hostMaxFrameRate,
      frameRate,
      hasRemoteAudio,
      fullscreenActive,
      effectiveGrant,
      pointerLocked,
    ],
  );
  return (
    <View ref={rootRef} style={remoteAppStyles.root} testID="remote-app-viewer">
      <RemotePreviewToolbar
        title={title ?? "Shared app"}
        status={stateLabel}
        live={live}
        onFullscreen={fullscreen}
        fullscreenActive={fullscreenActive}
        onDisconnect={disconnectAndExitFullscreen}
        statusDetail={softwareFallback ? "Software encoding" : undefined}
        statusDetailTestID="remote-app-software-fallback"
        optionPages={appViewerOptionPages({
          viewOnly,
          toggleControl,
          fit,
          toggleFit,
          openAppSize: appSize.open,
          showStats,
          toggleStats,
          showWarnings,
          toggleWarnings,
          resolution,
          setResolution,
          bitrate,
          setBitrate,
          hostMaxFrameRate,
          frameRate,
          setFrameRate,
          hasRemoteAudio,
          muteWhenInactive,
          toggleMuteWhenInactive,
        })}
        options={viewerOptions}
      />
      <AppSizePicker
        {...appSize.picker}
        safeSize={sizeMetrics.safeSize}
        fullSize={sizeMetrics.fullSize}
      />
      <View style={previewStyles.stage} onLayout={sizeMetrics.onLayout}>
        <View ref={containerRef} style={remoteAppStyles.surface} />
        <AppViewerQualityOverlay
          live={live}
          showStats={showStats}
          showWarnings={showWarnings}
          qualityUpdate={qualityUpdate}
        />
        <AppViewerNotice paused={paused} status={status} title={title} retry={retry} />
      </View>
    </View>
  );
}
