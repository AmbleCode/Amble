import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { VideoControlBar } from "./controls";
import { VIDEO_PLAYBACK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

const VIDEO_STYLE: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "contain",
  backgroundColor: "#000",
};
const FRAME_STYLE: CSSProperties = { ...VIDEO_STYLE, border: 0 };

interface AppleVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?(): void;
  webkitExitFullscreen?(): void;
  webkitDisplayingFullscreen?: boolean;
}

export function LocalVideoViewer({ uri, label }: { uri: string; label: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const workerPlayer =
    typeof location !== "undefined" && uri.startsWith(`${location.origin}/__lyre/media/player/`);
  const playerLoaded = useCallback((event: SyntheticEvent<HTMLIFrameElement>) => {
    const frame = event.currentTarget;
    const document = frame.contentDocument;
    const video = document?.querySelector("video");
    video?.addEventListener(
      "error",
      () => {
        if (frameRef.current === frame && frame.contentDocument === document) setFailed(true);
      },
      { once: true },
    );
    if (video?.error) setFailed(true);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    setFailed(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    if (!video) {
      return;
    }
    const syncVolume = () => {
      setMuted(video.muted);
      setVolume(video.volume);
    };
    const syncTime = () => setCurrentTime(video.currentTime);
    const syncDuration = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    const handlePlay = () => setPlaying(true);
    const handlePause = () => setPlaying(false);
    const handleError = () => setFailed(true);

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("ended", handlePause);
    video.addEventListener("timeupdate", syncTime);
    video.addEventListener("loadedmetadata", syncDuration);
    video.addEventListener("durationchange", syncDuration);
    video.addEventListener("volumechange", syncVolume);
    video.addEventListener("error", handleError);
    syncVolume();

    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("ended", handlePause);
      video.removeEventListener("timeupdate", syncTime);
      video.removeEventListener("loadedmetadata", syncDuration);
      video.removeEventListener("durationchange", syncDuration);
      video.removeEventListener("volumechange", syncVolume);
      video.removeEventListener("error", handleError);
      // Closing the viewer must stop playback; the element is about to unmount.
      try {
        video.pause();
        // React may already have committed the next URI to this retained element.
        if (video.getAttribute("src") === uri) {
          video.removeAttribute("src");
          video.load();
        }
      } catch {
        // Some test environments do not implement media seeking.
      }
    };
  }, [uri]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (video.paused) {
      try {
        void Promise.resolve(video.play()).catch(() => {});
      } catch {
        // jsdom and restrictive autoplay policies can reject play().
      }
      return;
    }
    video.pause();
  }, []);

  const seek = useCallback((position: number) => {
    const video = videoRef.current;
    if (video && Number.isFinite(position)) video.currentTime = position;
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const changeVolume = useCallback((next: number) => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.volume = next;
    video.muted = next === 0;
    setVolume(next);
    setMuted(video.muted);
  }, []);

  const enterFullscreen = useCallback(() => {
    const video = videoRef.current as AppleVideoElement | null;
    if (!video) {
      return;
    }
    if (document.fullscreenElement) {
      const exit = document.exitFullscreen?.();
      if (exit) {
        void exit.catch(() => {});
      }
      return;
    }
    if (video.webkitDisplayingFullscreen) {
      try {
        video.webkitExitFullscreen?.();
      } catch {
        /* Safari may retire native playback first. */
      }
      return;
    }
    const container = video.parentElement ?? video;
    if (!container.requestFullscreen) {
      try {
        video.webkitEnterFullscreen?.();
      } catch {
        /* Safari requires loaded media for fullscreen. */
      }
      return;
    }
    const request = container.requestFullscreen();
    if (request) {
      void request.catch(() => {});
    }
  }, []);

  return (
    <View style={styles.container} testID="local-video-viewer">
      {workerPlayer ? (
        <iframe
          ref={frameRef}
          src={uri}
          title={label}
          allow="fullscreen"
          // WebKit skips worker navigation when scripts are disabled before the response.
          // The worker response applies CSP sandbox allow-same-origin and default-src 'none',
          // preserving the script denial after navigation on every browser.
          // The static iframe rule cannot inspect that required response sandbox.
          // oxlint-disable-next-line react/iframe-missing-sandbox
          sandbox="allow-same-origin allow-scripts"
          onLoad={playerLoaded}
          style={FRAME_STYLE}
        />
      ) : (
        <video
          ref={videoRef}
          src={uri}
          aria-label={label}
          playsInline
          preload="metadata"
          style={VIDEO_STYLE}
        />
      )}
      {failed ? (
        <View style={styles.failure}>
          <Text style={styles.failureText} accessibilityRole="alert">
            Could not play this video. Reopen it to reconnect, or download it to use another player.
            ({VIDEO_PLAYBACK_DIAGNOSTIC_CODES.FAILED})
          </Text>
        </View>
      ) : null}
      {!failed && !workerPlayer ? (
        <View style={styles.controls}>
          <VideoControlBar
            playing={playing}
            muted={muted}
            volume={volume}
            currentTime={currentTime}
            duration={duration}
            onTogglePlay={togglePlay}
            onToggleMute={toggleMute}
            onVolumeChange={changeVolume}
            onFullscreen={enterFullscreen}
            onSeek={seek}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "#000",
  },
  controls: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  failure: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface0,
  },
  failureText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
