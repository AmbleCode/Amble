import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { RenderedPreviewKeyboard } from "./rendered-preview-keyboard";

export type RenderedPreviewInput =
  | {
      kind: "pointer";
      action: "move" | "down" | "up";
      x: number;
      y: number;
      button?: "left" | "right";
    }
  | { kind: "scroll"; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: "text"; text: string }
  | { kind: "key"; action: "down" | "up"; key: string; code: string };

export interface HostedRenderedViewerProps {
  width: number;
  height: number;
  frame(): Promise<Uint8Array>;
  frameDelayMs?: number;
  videoStream?: MediaStream | null;
  input(event: RenderedPreviewInput): Promise<void>;
  onFailure?(reason?: unknown): void;
}

const FRAME_DELAY_MS = 50;
const MAX_FRAME_BYTES = 1024 * 1024;

export function renderedPreviewPoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  width: number,
  height: number,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) return null;
  const scale = Math.min(rect.width / width, rect.height / height);
  const shownWidth = width * scale;
  const shownHeight = height * scale;
  const left = rect.left + (rect.width - shownWidth) / 2;
  const top = rect.top + (rect.height - shownHeight) / 2;
  if (clientX < left || clientX > left + shownWidth || clientY < top || clientY > top + shownHeight)
    return null;
  return {
    x: Math.min(width, Math.max(0, Math.round((clientX - left) / scale))),
    y: Math.min(height, Math.max(0, Math.round((clientY - top) / scale))),
  };
}

/** Image-only browser viewer. App scripts, cookies and storage remain on the host. */
export function HostedRenderedViewer({
  width,
  height,
  frame,
  frameDelayMs = FRAME_DELAY_MS,
  videoStream,
  input,
  onFailure,
}: HostedRenderedViewerProps) {
  const imageRef = useRef<HTMLImageElement | HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoUnavailable, setVideoUnavailable] = useState(false);
  const activeVideo = videoUnavailable ? null : videoStream;
  useEffect(() => {
    setVideoReady(false);
    setVideoUnavailable(false);
    const ended = () => {
      setVideoReady(false);
      setVideoUnavailable(true);
    };
    const tracks = videoStream?.getVideoTracks() ?? [];
    for (const track of tracks) track.addEventListener("ended", ended);
    return () => {
      for (const track of tracks) track.removeEventListener("ended", ended);
    };
  }, [videoStream]);
  useEffect(() => {
    if (!activeVideo || videoReady) return;
    const timer = setTimeout(() => setVideoUnavailable(true), 3000);
    return () => clearTimeout(timer);
  }, [activeVideo, videoReady]);
  useEffect(() => {
    if (!activeVideo || !videoReady) return;
    const element = imageRef.current;
    if (!(element instanceof HTMLVideoElement)) return;
    let disposed = false;
    let callbackId: number | undefined;
    let lastFrameAt = Date.now();
    let lastPosition = element.currentTime;
    const recover = () => {
      if (disposed) return;
      setVideoReady(false);
      setVideoUnavailable(true);
    };
    const watchFrame = () => {
      if (disposed) return;
      lastFrameAt = Date.now();
      callbackId = element.requestVideoFrameCallback?.(watchFrame);
    };
    callbackId = element.requestVideoFrameCallback?.(watchFrame);
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") {
        lastFrameAt = Date.now();
        lastPosition = element.currentTime;
        return;
      }
      if (activeVideo.getVideoTracks().some((track) => track.readyState === "ended")) {
        recover();
        return;
      }
      if (element.currentTime > lastPosition + 0.01) lastFrameAt = Date.now();
      lastPosition = element.currentTime;
      if (
        element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        Date.now() - lastFrameAt > 6000
      )
        recover();
    }, 1000);
    return () => {
      disposed = true;
      clearInterval(timer);
      if (callbackId !== undefined) element.cancelVideoFrameCallback?.(callbackId);
    };
  }, [activeVideo, videoReady]);
  const keyboardRef = useRef<HTMLTextAreaElement | null>(null);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const rootStyle = useMemo(
    () => [styles.root, keyboardFocused && styles.focused],
    [keyboardFocused],
  );
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const activeButton = useRef<"left" | "right" | null>(null);
  const lastMoveAt = useRef(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const latestUrl = useRef<string | null>(null);
  const priorUrl = useRef<string | null>(null);
  const inputQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingInputs = useRef(0);
  const inputGeneration = useRef(0);
  const inputFailed = useRef(false);
  const queuedPointer = useRef<{ x: number; y: number } | null>(null);
  const pendingHover = useRef<Extract<RenderedPreviewInput, { kind: "pointer" }> | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;
  useEffect(
    () => () => {
      inputGeneration.current++;
      clearTimeout(hoverTimer.current);
      pendingHover.current = null;
    },
    [],
  );
  const fail = useCallback((reason?: unknown) => {
    if (inputFailed.current) return;
    inputFailed.current = true;
    setError(true);
    onFailureRef.current?.(reason);
  }, []);
  const queueInput = useCallback(
    (event: RenderedPreviewInput, finalMove = false) => {
      if (inputFailed.current) return;
      if (
        event.kind === "pointer" &&
        event.action === "move" &&
        pendingInputs.current >= 2 &&
        !finalMove
      )
        return;
      if (pendingInputs.current >= 32) {
        fail();
        return;
      }
      const generation = inputGeneration.current;
      if (event.kind === "pointer") queuedPointer.current = { x: event.x, y: event.y };
      pendingInputs.current++;
      // Each input uses a separate encrypted channel. Serialize delivery so a
      // relayed mouse-up cannot overtake the corresponding mouse-down.
      inputQueue.current = inputQueue.current
        .then(async () => {
          if (generation !== inputGeneration.current || inputFailed.current) return;
          return input(event);
        })
        .catch((reason: unknown) => {
          if (generation === inputGeneration.current) fail(reason);
        })
        .finally(() => {
          pendingInputs.current--;
        });
    },
    [fail, input],
  );
  const send = useCallback(
    (event: RenderedPreviewInput, finalMove = false) => {
      if (inputFailed.current) return;
      if (event.kind === "pointer" && event.action === "move" && !event.button && !finalMove) {
        // One frame lets an immediate press absorb its same-position hover move.
        // Hover still reaches the app when there is no press, without another
        // acknowledged input request in front of every click.
        pendingHover.current = event;
        if (hoverTimer.current === undefined)
          hoverTimer.current = setTimeout(() => {
            hoverTimer.current = undefined;
            const hover = pendingHover.current;
            pendingHover.current = null;
            if (hover) queueInput(hover);
          }, 16);
        return;
      }
      clearTimeout(hoverTimer.current);
      hoverTimer.current = undefined;
      const hover = pendingHover.current;
      pendingHover.current = null;
      if (
        hover &&
        !(
          event.kind === "pointer" &&
          event.action === "down" &&
          event.x === hover.x &&
          event.y === hover.y
        )
      )
        queueInput(hover);
      if (
        finalMove &&
        event.kind === "pointer" &&
        queuedPointer.current?.x === event.x &&
        queuedPointer.current.y === event.y
      )
        return;
      queueInput(event, finalMove);
    },
    [queueInput],
  );
  useEffect(() => {
    if (videoReady) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        if (document.visibilityState === "hidden") {
          timer = setTimeout(() => void poll(), 1000);
          return;
        }
        const bytes = await frame();
        if (disposed) return;
        if (bytes.byteLength === 0 || bytes.byteLength > MAX_FRAME_BYTES)
          throw new Error("PREVIEW_BUFFER_LIMIT");
        const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
        if (priorUrl.current) URL.revokeObjectURL(priorUrl.current);
        priorUrl.current = latestUrl.current;
        latestUrl.current = url;
        setImageUrl(url);
        timer = setTimeout(() => void poll(), frameDelayMs);
      } catch (reason) {
        if (!disposed) fail(reason);
      }
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (latestUrl.current) URL.revokeObjectURL(latestUrl.current);
      if (priorUrl.current) URL.revokeObjectURL(priorUrl.current);
      latestUrl.current = null;
      priorUrl.current = null;
    };
  }, [frame, frameDelayMs, fail, videoReady]);
  const point = (event: { clientX: number; clientY: number }) => {
    const element = imageRef.current;
    return element
      ? renderedPreviewPoint(
          event.clientX,
          event.clientY,
          element.getBoundingClientRect(),
          width,
          height,
        )
      : null;
  };
  if (error)
    return (
      <Text accessibilityRole="alert" style={styles.message}>
        App disconnected. Reopen the app to retry.
      </Text>
    );
  return (
    <View style={rootStyle}>
      {(imageUrl || activeVideo) && (
        <RenderedPreviewKeyboard ref={keyboardRef} send={send} onFocusChange={setKeyboardFocused} />
      )}
      {imageUrl || activeVideo ? (
        createElement(activeVideo ? "video" : "img", {
          ref: (element: HTMLImageElement | HTMLVideoElement | null) => {
            imageRef.current = element;
            if (
              element &&
              activeVideo &&
              "srcObject" in element &&
              element.srcObject !== activeVideo
            ) {
              element.srcObject = activeVideo;
              void element.play().catch(() => setVideoReady(false));
            }
          },
          ...(activeVideo
            ? {
                autoPlay: true,
                muted: true,
                playsInline: true,
                poster: imageUrl ?? undefined,
                "aria-label": "Interactive app preview",
                onPlaying: () => setVideoReady(true),
                onEmptied: () => setVideoReady(false),
                onError: () => {
                  setVideoReady(false);
                  setVideoUnavailable(true);
                },
              }
            : { src: imageUrl!, alt: "Interactive app preview" }),
          draggable: false,
          onClick: (event: MouseEvent<HTMLImageElement | HTMLVideoElement>) => {
            if (event.button !== 0 || !point(event)) return;
            // Focus synchronously in the user's click/tap gesture. Waiting for
            // the host's input acknowledgement loses mobile keyboard activation.
            // The ordered input queue still places typing after the host click.
            keyboardRef.current?.focus({ preventScroll: true });
          },
          style: {
            display: "block",
            width: "100%",
            height: 0,
            flex: "1 1 0%",
            minHeight: 0,
            objectFit: "contain",
            touchAction: "none",
          },
          onPointerMove: (event: PointerEvent<HTMLImageElement | HTMLVideoElement>) => {
            if (Date.now() - lastMoveAt.current < 60) return;
            const position = point(event);
            if (position) {
              lastPointer.current = position;
              lastMoveAt.current = Date.now();
              send({
                kind: "pointer",
                action: "move",
                ...position,
                ...(activeButton.current ? { button: activeButton.current } : {}),
              });
            }
          },
          onPointerDown: (event: PointerEvent<HTMLImageElement | HTMLVideoElement>) => {
            const position = point(event);
            if (!position) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            lastPointer.current = position;
            activeButton.current = event.button === 2 ? "right" : "left";
            send({ kind: "pointer", action: "down", ...position, button: activeButton.current });
          },
          onPointerUp: (event: PointerEvent<HTMLImageElement | HTMLVideoElement>) => {
            const position = point(event) ?? lastPointer.current;
            if (position) {
              const button = activeButton.current ?? (event.button === 2 ? "right" : "left");
              send({ kind: "pointer", action: "move", ...position, button }, true);
              send({ kind: "pointer", action: "up", ...position, button });
            }
            lastPointer.current = null;
            activeButton.current = null;
          },
          onPointerCancel: (event: PointerEvent<HTMLImageElement | HTMLVideoElement>) => {
            if (lastPointer.current) {
              const button = activeButton.current ?? (event.button === 2 ? "right" : "left");
              send({ kind: "pointer", action: "move", ...lastPointer.current, button }, true);
              send({ kind: "pointer", action: "up", ...lastPointer.current, button });
            }
            lastPointer.current = null;
            activeButton.current = null;
          },
          onWheel: (event: WheelEvent<HTMLImageElement | HTMLVideoElement>) => {
            const position = point(event);
            if (position)
              send({
                kind: "scroll",
                ...position,
                deltaX: Math.max(-4096, Math.min(4096, event.deltaX)),
                deltaY: Math.max(-4096, Math.min(4096, event.deltaY)),
              });
          },
          onContextMenu: (event: MouseEvent<HTMLImageElement | HTMLVideoElement>) =>
            event.preventDefault(),
          onLoad: () => {
            if (priorUrl.current) URL.revokeObjectURL(priorUrl.current);
            priorUrl.current = null;
          },
        })
      ) : (
        <Text style={styles.message}>Opening app preview…</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, width: "100%", backgroundColor: theme.colors.background },
  focused: { outlineStyle: "solid", outlineWidth: 1, outlineColor: theme.colors.borderAccent },
  message: { color: theme.colors.foreground, padding: theme.spacing[4] },
}));
