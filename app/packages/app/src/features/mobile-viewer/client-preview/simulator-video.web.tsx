import { createElement, useEffect, useRef } from "react";
import type { SimulatorVideoProps } from "./simulator-video";

/** Only renders an admitted stream. It neither opens a peer nor grants input. */
export function SimulatorVideo({ stream, poster, onReady, onUnavailable }: SimulatorVideoProps) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const callbacks = useRef({ onReady, onUnavailable });
  callbacks.current = { onReady, onUnavailable };
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastProgressAt = Date.now();
    let lastTime = element.currentTime;
    let playingNow = false;
    const watchdog = setInterval(() => {
      if (disposed || document.visibilityState === "hidden") {
        lastProgressAt = Date.now();
        return;
      }
      if (tracks.some((track) => track.readyState === "ended")) {
        unavailable();
        return;
      }
      if (element.currentTime !== lastTime) {
        lastTime = element.currentTime;
        lastProgressAt = Date.now();
      }
      if (playingNow && Date.now() - lastProgressAt > 5000) unavailable();
    }, 500);
    const unavailable = () => {
      if (!disposed) callbacks.current.onUnavailable();
    };
    const playing = () => {
      clearTimeout(timer);
      playingNow = true;
      lastProgressAt = Date.now();
      if (!disposed) callbacks.current.onReady();
    };
    const tracks = stream.getVideoTracks();
    element.addEventListener("playing", playing);
    element.addEventListener("error", unavailable);
    for (const track of tracks) track.addEventListener("ended", unavailable);
    element.srcObject = stream;
    if (tracks.length === 0 || tracks.some((track) => track.readyState === "ended")) unavailable();
    else {
      timer = setTimeout(unavailable, 3000);
      void element.play().catch(unavailable);
    }
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(watchdog);
      element.removeEventListener("playing", playing);
      element.removeEventListener("error", unavailable);
      for (const track of tracks) track.removeEventListener("ended", unavailable);
      element.pause();
      element.srcObject = null;
      // The admitted channel owns tracks and peer cleanup, not presentation.
    };
  }, [stream]);
  return createElement("video", {
    ref,
    poster,
    autoPlay: true,
    muted: true,
    playsInline: true,
    "aria-label": "Simulator app video",
    "data-testid": "simulator-video",
    style: { width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" },
  });
}
