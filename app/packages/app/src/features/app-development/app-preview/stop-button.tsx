import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Square from "lucide-react-native/icons/square";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePaneContext } from "@/panels/pane-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useToast } from "@/contexts/toast-context";
import { runningPreviewServices, stopPreviewServices } from "./preview-stop";

/**
 * Stops the running app services for the toolbar's workspace through the
 * supervised `workspace.script.stop` lifecycle. Enabled only when a service is
 * running, disabled and labelled while stopping, and it stays in that state
 * until the host confirms the service stopped or the stop fails — never an
 * instant success.
 */
export function PreviewStopButton({
  onStopped,
  scriptName,
}: {
  onStopped?: () => void;
  scriptName?: string;
}) {
  const { workspace: ref } = usePaneContext();
  const { serverId, workspaceId } = ref;
  const client = useHostRuntimeClient(serverId);
  const workspace = useWorkspace(serverId, workspaceId);
  const toast = useToast();
  const scope = `${serverId}/${workspaceId}/${scriptName ?? "*"}`;
  const current = useRef(scope);
  current.current = scope;
  const mounted = useRef(true);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [now, setNow] = useState(Date.now());
  const pendingKeep = useRef(false);
  const workspaceScripts = workspace?.scripts;
  const scripts = useMemo(
    () =>
      scriptName === undefined
        ? (workspaceScripts ?? [])
        : (workspaceScripts ?? []).filter((script) => script.scriptName === scriptName),
    [workspaceScripts, scriptName],
  );
  const running = runningPreviewServices(scripts);
  const expiring = running
    .filter((script) => script.idleDeadlineAt)
    .sort((a, b) => (a.idleDeadlineAt ?? 0) - (b.idleDeadlineAt ?? 0))[0];
  const secondsLeft = expiring?.idleDeadlineAt
    ? Math.max(0, Math.ceil((expiring.idleDeadlineAt - now) / 1000))
    : null;
  useEffect(() => {
    if (!expiring?.idleDeadlineAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiring?.idleDeadlineAt]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    // A different host/workspace owns this control now. Drop the previous
    // scope's stop state so an in-flight stop cannot gate the new preview.
    pending.current = false;
    pendingKeep.current = false;
    setBusy(false);
    setKeeping(false);
  }, [scope]);
  const stop = useCallback(async () => {
    if (pending.current || !client || !running.length) return;
    const operationScope = scope;
    const isActive = () => mounted.current && current.current === operationScope;
    pending.current = true;
    setBusy(true);
    let stopped = false;
    try {
      await stopPreviewServices({ client, workspaceId, scripts });
      stopped = true;
    } catch (error) {
      if (isActive()) toast.error(error instanceof Error ? error.message : "PREVIEW_STOP_FAILED");
    } finally {
      if (isActive()) {
        pending.current = false;
        setBusy(false);
      }
    }
    if (stopped && isActive()) {
      toast.show("App stopped.");
      try {
        onStopped?.();
      } catch {
        toast.error("App stopped, but the preview did not update. Reopen it to start again.");
      }
    }
  }, [client, onStopped, running.length, scope, workspaceId, scripts, toast]);
  const handlePress = useCallback(() => {
    void stop();
  }, [stop]);
  const keepRunning = useCallback(async () => {
    if (!client || !expiring || pendingKeep.current || pending.current) return;
    const operationScope = scope;
    pendingKeep.current = true;
    setKeeping(true);
    try {
      const response = await client.keepWorkspaceScriptRunning(workspaceId, expiring.scriptName);
      if (response.error || response.script?.lifecycle !== "running")
        throw new Error("PREVIEW_KEEP_RUNNING_DENIED");
    } catch {
      if (mounted.current && current.current === operationScope)
        toast.error("Could not keep the app running. Start it again if it stops.");
    } finally {
      if (mounted.current && current.current === operationScope) {
        pendingKeep.current = false;
        setKeeping(false);
      }
    }
  }, [client, expiring, scope, toast, workspaceId]);
  const label = busy ? "Stopping app..." : "Stop app";
  return (
    <View style={styles.controls}>
      {secondsLeft !== null && secondsLeft <= 30 ? (
        <Text accessibilityLiveRegion="polite" style={styles.warning}>
          {expiring?.idleStopFailed
            ? "Automatic stop failed. Stop the app or keep it running."
            : secondsLeft > 0
              ? `App stops in ${secondsLeft}s`
              : "Stopping idle app..."}
        </Text>
      ) : null}
      {secondsLeft !== null &&
      (secondsLeft > 0 || expiring?.idleStopFailed) &&
      secondsLeft <= 30 ? (
        <Button
          variant="outline"
          size="sm"
          disabled={keeping || busy}
          loading={keeping}
          accessibilityLabel="Keep app running"
          onPress={() => void keepRunning()}
        >
          Keep running
        </Button>
      ) : null}
      <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={Square}
            loading={busy}
            disabled={busy || !client || running.length === 0}
            accessibilityLabel={label}
            testID="studio-stop-preview"
            onPress={handlePress}
          >
            {label}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <Text style={styles.hint}>Stop app</Text>
        </TooltipContent>
      </Tooltip>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  warning: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
