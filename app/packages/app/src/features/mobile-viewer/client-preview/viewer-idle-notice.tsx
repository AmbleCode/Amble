import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { ClientPreviewBridge } from "./contracts";
import type { createClientPreviewModel, ClientPreviewSnapshot } from "./model";

interface IdleProps {
  model: ReturnType<typeof createClientPreviewModel>;
  state: ClientPreviewSnapshot;
  bridge: ClientPreviewBridge;
}

function useViewerIdle({ model, state, bridge }: IdleProps) {
  const [now, setNow] = useState(Date.now());
  const [keepBusy, setKeepBusy] = useState(false);
  const [keepError, setKeepError] = useState(false);
  const [extended, setExtended] = useState<{ viewerId: string; deadlineAt: number } | null>(null);
  const keepPending = useRef<string | null>(null);
  const viewerId = state.viewer?.viewerId;
  useEffect(() => {
    keepPending.current = null;
    setKeepBusy(false);
    setKeepError(false);
    setExtended(null);
    setNow(Date.now());
  }, [viewerId]);
  const reportedDeadline = state.viewerState?.idleDeadlineAt;
  const idleStopFailed =
    state.viewerState?.idleStopFailed === true &&
    !(
      extended !== null &&
      extended.viewerId === viewerId &&
      extended.deadlineAt > (reportedDeadline ?? 0)
    );
  const idleDeadlineAt =
    extended && extended.viewerId === viewerId
      ? Math.max(reportedDeadline ?? 0, extended.deadlineAt)
      : reportedDeadline;
  useEffect(() => {
    if (!idleDeadlineAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [idleDeadlineAt]);
  const secondsLeft = idleDeadlineAt ? Math.max(0, Math.ceil((idleDeadlineAt - now) / 1000)) : null;
  const keepRunning = useCallback(async () => {
    if (!viewerId || !bridge.keepRunning || keepPending.current === viewerId) return;
    keepPending.current = viewerId;
    setKeepBusy(true);
    setKeepError(false);
    try {
      const value = await bridge.keepRunning({ viewerId });
      if (model.getState().viewer?.viewerId === viewerId)
        setExtended({ viewerId, deadlineAt: value.idleDeadlineAt });
    } catch {
      if (model.getState().viewer?.viewerId === viewerId) setKeepError(true);
    } finally {
      if (keepPending.current === viewerId) keepPending.current = null;
      if (model.getState().viewer?.viewerId === viewerId) setKeepBusy(false);
    }
  }, [bridge, model, viewerId]);
  return { idleStopFailed, secondsLeft, keepBusy, keepError, keepRunning };
}

function idleMessage(failed: boolean, seconds: number | null) {
  if (failed) return "Automatic app stop failed. Keep running to reset its idle timer.";
  if (seconds && seconds > 0) return `App stops in ${seconds}s`;
  return "Stopping idle app...";
}

export function ViewerIdleNotice(props: IdleProps) {
  const { state, bridge } = props;
  const { idleStopFailed, secondsLeft, keepBusy, keepError, keepRunning } = useViewerIdle(props);
  return state.viewerState?.state === "ready" &&
    (idleStopFailed || (secondsLeft !== null && secondsLeft <= 30)) ? (
    <View style={styles.idleWarning} testID="private-client-idle-warning">
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {idleMessage(idleStopFailed, secondsLeft)}
      </Text>
      {(idleStopFailed || (secondsLeft !== null && secondsLeft > 0)) && bridge.keepRunning ? (
        <Button loading={keepBusy} onPress={keepRunning}>
          Keep running
        </Button>
      ) : null}
      {keepError ? (
        <Text style={styles.text} accessibilityRole="alert">
          Could not keep the app running. Retry.
        </Text>
      ) : null}
    </View>
  ) : null;
}
const styles = StyleSheet.create((theme) => ({
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  idleWarning: {
    position: "absolute",
    bottom: theme.spacing[4],
    left: theme.spacing[4],
    right: theme.spacing[4],
    zIndex: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
}));
