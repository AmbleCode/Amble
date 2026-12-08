import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  createWebRtcPeer,
  applyRemoteSignal,
  toStreamCandidate,
} from "@/features/remote-desktop/remote-app/signals";
import { attachPointerInput } from "@/features/remote-desktop/remote-app/pointer-input";
import { attachKeyboardInput } from "@/features/remote-desktop/remote-app/keyboard-input";
import type { AppStreamClient, AppStreamSession } from "./browser-channel";

/**
 * The browser half of an app-only shared app.
 *
 * A remote browser cannot use the loopback viewer URL an app-only share
 * normally returns, so a share the owner gave a stream source is watched as a
 * WebRTC stream instead. The lease, the credential and the grant all live on the
 * host; this component only answers the host's offer and renders what it sends.
 *
 * Every failure is reported as a real state rather than an empty stage, because
 * the difference between "the host is offline", "this share has no stream" and
 * "the network blocked the peer" is exactly what a person needs to be told.
 */

type Phase =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "ready"; softwareFallback: boolean; interactive: boolean }
  | { kind: "unavailable"; message: string }
  | { kind: "error"; message: string; code?: string };

export interface AppStreamViewerProps {
  client: AppStreamClient;
  connectionId: string;
  title?: string;
  onDisconnect?(): void;
  /** Test seam; production uses WebRTC. */
  createPeer?: typeof createWebRtcPeer;
}

function unavailableMessage(error: unknown): { message: string; code?: string } {
  const code = error instanceof Error ? error.message : undefined;
  if (code === "PREVIEW_CLIENT_UNAVAILABLE")
    return {
      code,
      message:
        "This share is set to view only inside Amble. Ask the person who shared it to include the live stream so you can use it here.",
    };
  if (code === "PREVIEW_ACCESS_DENIED" || code === "STREAM_ACCESS_DENIED")
    return { code, message: "You no longer have access to this app. Ask for a new invitation." };
  if (code === "STREAM_SIBLING_DENIED" || code === "STREAM_INPUT_DENIED")
    return { code, message: "This app is shared for a different purpose than this one." };
  if (code === "PREVIEW_SECURE_STORAGE_UNAVAILABLE")
    return { code, message: "This browser is blocking storage, so the app cannot be saved here." };
  if (code === "PREVIEW_DISCONNECTED" || code === "PREVIEW_CONNECTION_TIMEOUT")
    return { code, message: "Lost the connection to the computer running the app. Reconnecting…" };
  return { code, message: "This app is unavailable right now. Check that the computer is online." };
}

export function AppStreamViewer({
  client,
  connectionId,
  title = "Shared app",
  onDisconnect,
  createPeer = createWebRtcPeer,
}: AppStreamViewerProps) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [attempt, setAttempt] = useState(0);
  const containerRef = useRef<View | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<AppStreamSession | null>(null);
  const inputDetachRef = useRef<(() => void) | null>(null);

  /**
   * Control input for one admitted control lease. A refusal from the host means
   * the lease is not actually a control lease, so the viewer stops claiming to be
   * interactive rather than silently swallowing the rejection.
   */
  const attachInput = useCallback((session: AppStreamSession) => {
    const video = videoRef.current;
    if (!video) return;
    const detach = attachPointerInput(video, (event) => {
      void session.sendInput(event as never).catch((error: unknown) => {
        if (error instanceof Error && error.message === "STREAM_INPUT_DENIED")
          setPhase((current) =>
            current.kind === "ready" ? { ...current, interactive: false } : current,
          );
      });
    });
    const detachKeys = attachKeyboardInput(video, (event) => {
      void session.sendInput(event as never).catch(() => undefined);
    });
    inputDetachRef.current = () => {
      detach();
      detachKeys();
    };
  }, []);

  useEffect(() => {
    // A real <video> element owns the track; React Native Web renders the view.
    const node = containerRef.current as unknown as HTMLElement | null;
    if (!node || typeof document === "undefined") return;
    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    video.style.width = "100%";
    video.style.height = "100%";
    video.style.objectFit = "contain";
    video.style.background = "#000";
    node.appendChild(video);
    videoRef.current = video;
    return () => {
      videoRef.current = null;
      video.remove();
    };
  }, []);

  useEffect(() => {
    if (attempt < 0) return;
    let disposed = false;
    let grant: "view" | "control" = "view";
    const unsubscribes: (() => void)[] = [];
    setPhase({ kind: "connecting" });

    void (async () => {
      let session: AppStreamSession;
      try {
        session = await client.open(connectionId);
        grant = session.grant;
      } catch (error) {
        if (disposed) return;
        const { message, code } = unavailableMessage(error);
        setPhase(
          code === "PREVIEW_CLIENT_UNAVAILABLE"
            ? { kind: "unavailable", message }
            : { kind: "error", message, ...(code ? { code } : {}) },
        );
        return;
      }
      if (disposed) {
        void session.close();
        return;
      }
      sessionRef.current = session;
      // The peer is created after admission so the host's STUN/TURN servers apply
      // from the first ICE gathering pass.
      const peer = createPeer(session.iceServers as never);
      if (!peer) {
        if (!disposed)
          setPhase({ kind: "error", message: "This browser cannot open a live stream." });
        void session.close();
        return;
      }

      unsubscribes.push(
        session.onSignal((signal) => {
          if (disposed) return;
          void (async () => {
            try {
              const reply = await applyRemoteSignal(peer, signal);
              if (reply) await session.sendSignal(reply);
            } catch {
              if (!disposed)
                setPhase({
                  kind: "error",
                  message: "The live stream could not be negotiated on this network.",
                });
            }
          })();
        }),
      );
      peer.setIceCandidateHandler((event) => {
        if (!event.candidate) return;
        void session.sendSignal(toStreamCandidate(event.candidate)).catch(() => undefined);
      });
      peer.setConnectionStateHandler?.((state) => {
        // A dropped peer is not proof of revocation, so it reconnects rather
        // than declaring the app gone.
        if (!disposed && (state === "failed" || state === "disconnected"))
          setPhase({ kind: "connecting" });
      });
      peer.setTrackHandler((event) => {
        const stream = event.streams[0];
        const video = videoRef.current;
        if (video && stream) {
          video.srcObject = stream as MediaStream;
          void video.play().catch(() => undefined);
        }
        if (!disposed) {
          setPhase({
            kind: "ready",
            softwareFallback: session.softwareFallback,
            interactive: session.pointerSpace === "normalized" && grant === "control",
          });
          // Control is wired only when the host maps normalized coordinates for
          // this source; otherwise the viewer stays read-only rather than sending
          // input the host would place wrongly. A view-only lease refuses input
          // at the host, and the viewer drops back to read-only when it does.
          if (session.pointerSpace === "normalized" && grant === "control") attachInput(session);
        }
      });
    })();

    return () => {
      disposed = true;
      for (const off of unsubscribes.toReversed()) off();
      inputDetachRef.current?.();
      inputDetachRef.current = null;
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session) void session.close();
    };
  }, [attempt, client, connectionId, createPeer]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const disconnect = useCallback(() => {
    onDisconnect?.();
  }, [onDisconnect]);

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }} testID="app-stream-viewer">
      <View ref={containerRef} style={{ flex: 1 }} />
      {phase.kind === "connecting" ? (
        <Text testID="app-stream-connecting" style={{ color: "#fff", padding: 16 }}>
          {`Opening ${title}…`}
        </Text>
      ) : null}
      {phase.kind === "ready" && phase.softwareFallback ? (
        <Text testID="app-stream-software" style={{ color: "#fff", paddingHorizontal: 16 }}>
          Software encoding
        </Text>
      ) : null}
      {phase.kind === "unavailable" || phase.kind === "error" ? (
        <View style={{ padding: 16 }}>
          <Text
            testID={phase.kind === "unavailable" ? "app-stream-unavailable" : "app-stream-error"}
            accessibilityRole="alert"
            style={{ color: "#fff" }}
          >
            {phase.message}
          </Text>
          {phase.kind === "error" ? (
            <Text
              accessibilityRole="button"
              onPress={retry}
              testID="app-stream-retry"
              style={{ color: "#7aa2f7", paddingTop: 12 }}
            >
              Try again
            </Text>
          ) : null}
          <Text
            accessibilityRole="button"
            onPress={disconnect}
            testID="app-stream-back"
            style={{ color: "#7aa2f7", paddingTop: 12 }}
          >
            Back to your apps
          </Text>
        </View>
      ) : null}
    </View>
  );
}
