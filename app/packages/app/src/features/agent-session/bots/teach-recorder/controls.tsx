import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SongLiveBrowserResult } from "@getpaseo/protocol/song-live-browser";
import { Button } from "@/components/ui/button";
import type { TeachRecorderStop } from "../computer/live-browser";
import { clearRecordedSteps, keepRecordedSteps, useRecordedSteps } from "./model";

const HOST_CODE = /^SONG_[A-Z_]+$/;
const codeOf = (error: unknown): string =>
  error instanceof Error && HOST_CODE.test(error.message) ? error.message : "SONG_LIVE_UNAVAILABLE";

export interface TeachRecorderPort {
  start(): Promise<void>;
  stop(): Promise<TeachRecorderStop>;
}

/**
 * Teach-by-recording controls for the Computer pane (ADR-0182). Shown only while this person holds
 * take control and the host offers the recorder. Starting is always one deliberate press; taking
 * control never starts it. The Recording indicator follows the host's own state (`result.recording`),
 * not a local flag, so it cannot claim a recording the host does not have. Nothing is sent from here:
 * the redacted steps are kept in memory for the Teach this Bot card.
 */
export function TeachRecorderControls({
  dotId,
  recorder,
  result,
  refresh,
}: {
  dotId: string;
  recorder: TeachRecorderPort | undefined;
  result: SongLiveBrowserResult | null;
  refresh(): unknown;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const kept = useRecordedSteps(dotId);
  const collecting = useRef(false);
  const recording = result?.recording;
  const holding = result?.heldByYou === true && result.state.holder === "human";

  const stop = useCallback(async () => {
    if (!recorder || collecting.current) return;
    collecting.current = true;
    setBusy(true);
    setErrorCode(null);
    try {
      const stopped = await recorder.stop();
      keepRecordedSteps(
        dotId,
        stopped.recorded.steps,
        stopped.recorded.truncated,
        stopped.draft?.id,
      );
    } catch (error) {
      setErrorCode(codeOf(error));
    } finally {
      collecting.current = false;
      setBusy(false);
      void refresh();
    }
  }, [dotId, recorder, refresh]);

  const start = useCallback(async () => {
    if (!recorder || busy) return;
    setBusy(true);
    setErrorCode(null);
    try {
      await recorder.start();
    } catch (error) {
      setErrorCode(codeOf(error));
    } finally {
      setBusy(false);
      void refresh();
    }
  }, [busy, recorder, refresh]);

  // A recording that ended with the hold (hand-back, interrupt) waits for this Owner: collect it once.
  const waiting = recording !== undefined && !recording.active;
  useEffect(() => {
    if (waiting && recorder) void stop();
  }, [waiting, recorder, stop]);

  const onStop = useCallback(() => void stop(), [stop]);
  const onStart = useCallback(() => void start(), [start]);
  const onDiscard = useCallback(() => clearRecordedSteps(dotId), [dotId]);
  if (!recorder || (!holding && !kept && !errorCode)) return null;
  const active = holding && recording?.active ? recording : null;
  return (
    <View style={styles.box} testID="teach-recorder">
      {active ? (
        <ActiveRecording steps={active.steps} busy={busy} onStop={onStop} />
      ) : (
        holding && <IdleRecording busy={busy} onStart={onStart} />
      )}
      {kept && !recording?.active && (
        <>
          <Text style={styles.muted} testID="teach-recorder-done">
            {t(kept.cut ? "botsTeach.recDoneCut" : "botsTeach.recDone", { count: kept.count })}
          </Text>
          <View style={styles.row}>
            <Button size="sm" variant="outline" onPress={onDiscard} testID="teach-recorder-discard">
              {t("botsTeach.recDiscard")}
            </Button>
          </View>
        </>
      )}
      {!!errorCode && (
        <Text style={styles.error} accessibilityRole="alert">
          {t("botsTeach.recFailed", { code: errorCode })}
        </Text>
      )}
    </View>
  );
}

function ActiveRecording({
  steps,
  busy,
  onStop,
}: {
  steps: number;
  busy: boolean;
  onStop(): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.row}>
        <View
          style={styles.indicator}
          accessible
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          testID="teach-recorder-indicator"
        >
          <View style={styles.dot} />
          <Text style={styles.indicatorText}>{t("botsTeach.recIndicator")}</Text>
        </View>
        <Text style={styles.muted}>{t("botsTeach.recCount", { count: steps })}</Text>
      </View>
      <View style={styles.row}>
        <Button
          size="sm"
          variant="default"
          disabled={busy}
          onPress={onStop}
          testID="teach-recorder-stop"
        >
          {t("botsTeach.recStop")}
        </Button>
      </View>
    </>
  );
}

function IdleRecording({ busy, onStart }: { busy: boolean; onStart(): void }) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.title}>
        {t("botsTeach.recTitle", { defaultValue: "Record a lesson" })}
      </Text>
      <Text style={styles.muted}>{t("botsTeach.recHint")}</Text>
      <View style={styles.row}>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onPress={onStart}
          testID="teach-recorder-start"
        >
          {t("botsTeach.recStart")}
        </Button>
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  box: {
    width: "100%",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  indicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.palette.red[600],
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.palette.red[600],
  },
  indicatorText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
