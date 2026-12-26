import { useCallback } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Maximize from "lucide-react-native/icons/maximize";
import Pause from "lucide-react-native/icons/pause";
import Play from "lucide-react-native/icons/play";
import Volume2 from "lucide-react-native/icons/volume-2";
import VolumeX from "lucide-react-native/icons/volume-x";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

/** Formats a playback position as m:ss, or h:mm:ss past an hour. */
export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  const secondsText = String(remainder).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${secondsText}`;
  }
  return `${minutes}:${secondsText}`;
}

export interface VideoControlBarProps {
  playing: boolean;
  muted: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  onTogglePlay(): void;
  onToggleMute(): void;
  onVolumeChange(volume: number): void;
  onFullscreen(): void;
  onSeek?(position: number): void;
  testID?: string;
}

/**
 * Explicit web-video controls: play/pause, elapsed/duration, mute and volume, and
 * fullscreen. Native playback keeps the platform WebView controls.
 */
export function VideoControlBar({
  playing,
  muted,
  volume,
  currentTime,
  duration,
  onTogglePlay,
  onToggleMute,
  onVolumeChange,
  onFullscreen,
  onSeek,
  testID = "local-video-controls",
}: VideoControlBarProps) {
  const { t } = useTranslation();
  const handleVolumeInput = useCallback(
    (event: { currentTarget: { value: string } }) => {
      const next = Number.parseFloat(event.currentTarget.value);
      if (Number.isFinite(next)) {
        onVolumeChange(Math.min(1, Math.max(0, next)));
      }
    },
    [onVolumeChange],
  );
  const handleSeek = useCallback(
    (event: { currentTarget: { value: string } }) => {
      const next = Number(event.currentTarget.value);
      if (Number.isFinite(next)) onSeek?.(next);
    },
    [onSeek],
  );

  return (
    <View style={styles.bar} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? t("message.video.pause") : t("message.video.play")}
        onPress={onTogglePlay}
        style={styles.button}
        testID={`${testID}-play`}
      >
        {playing ? (
          <Pause size={16} color={styles.icon.color} />
        ) : (
          <Play size={16} color={styles.icon.color} />
        )}
      </Pressable>
      <Text style={styles.time} testID={`${testID}-time`}>
        {`${formatPlaybackTime(currentTime)} / ${formatPlaybackTime(duration)}`}
      </Text>
      {onSeek ? (
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={Math.min(currentTime, duration)}
          disabled={duration <= 0}
          aria-label={t("message.video.seek", { defaultValue: "Playback position" })}
          onChange={handleSeek}
          style={SEEK_INPUT_STYLE}
          data-testid={`${testID}-seek`}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={muted ? t("message.video.unmute") : t("message.video.mute")}
        onPress={onToggleMute}
        style={styles.button}
        testID={`${testID}-mute`}
      >
        {muted ? (
          <VolumeX size={16} color={styles.icon.color} />
        ) : (
          <Volume2 size={16} color={styles.icon.color} />
        )}
      </Pressable>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        aria-label={t("message.video.volume")}
        onChange={handleVolumeInput}
        style={VOLUME_INPUT_STYLE}
        data-testid={`${testID}-volume`}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("message.diagram.fullscreen")}
        onPress={onFullscreen}
        style={styles.button}
        testID={`${testID}-fullscreen`}
      >
        <Maximize size={16} color={styles.icon.color} />
      </Pressable>
    </View>
  );
}

const VOLUME_INPUT_STYLE = {
  width: 96,
  minWidth: 32,
  flexShrink: 1,
  accentColor: "#ffffff",
} as const;
const SEEK_INPUT_STYLE = { flex: 1, minWidth: 32, accentColor: "#ffffff" } as const;

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  button: {
    padding: theme.spacing[1],
  },
  time: {
    color: theme.colors.palette.white,
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
  },
  icon: {
    color: theme.colors.palette.white,
  },
}));
