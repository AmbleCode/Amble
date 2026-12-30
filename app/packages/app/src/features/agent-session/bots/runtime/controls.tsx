import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Pause from "lucide-react-native/icons/pause";
import Play from "lucide-react-native/icons/play";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { OwnerApprovalsPanel, type OwnerApprovalPorts } from "../owner-approvals";
import type { BotsRuntimeHostState, BotsRuntimeModel } from "./model";
import { BotsRuntimePreflightError } from "./model";

const updatedAtFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

/** Empty when the host has never persisted a state (updatedAt 0). */
export function formatRuntimeUpdatedAt(updatedAt: number): string {
  return updatedAt > 0 ? updatedAtFormat.format(new Date(updatedAt)) : "";
}

function persistedState(host: BotsRuntimeHostState): "Paused" | "Running" | null {
  if (!host.result) return null;
  return host.result.paused ? "Paused" : "Running";
}

function notSent(state: "Paused" | "Running" | null): string {
  return state
    ? `${state} · not sent: a linked Bots conversation could not be re-enrolled`
    : "Change not sent: a linked Bots conversation could not be re-enrolled";
}

function hostStatus(host: BotsRuntimeHostState): string {
  if (!host.online) return "Offline · change not confirmed";
  if (!host.supported) return "Update this computer for Bots pause support";
  if (host.status === "loading") return "Checking…";
  const state = persistedState(host);
  const settled = host.status === "pending" || host.status === "failed";
  if (settled && host.failure === "enroll") return notSent(state);
  if (host.status === "pending" && host.error)
    return state
      ? `${state} · change not confirmed · retry available`
      : "Change not confirmed · retry available";
  if (host.status === "pending") return "Change not confirmed · retry available";
  if (host.status === "failed")
    return state ? `${state} · change failed · retry available` : "Unavailable · retry available";
  if (!host.result) return "Not checked";
  if (host.result.durability !== "confirmed") return "Change not saved · keep this computer open";
  if (host.result.cleanup.some((row) => row.outcome === "failed"))
    return host.result.paused
      ? "Paused · some actions need attention"
      : "Running · earlier cleanup needs attention";
  if (host.result.cleanup.some((row) => row.outcome === "stopping"))
    return host.result.paused
      ? "Paused · stopping active actions"
      : "Running · earlier actions still stopping";
  return host.result.paused ? "Paused" : "Running";
}

export function BotsRuntimeControls({
  model,
  active = true,
  approvalPorts,
}: {
  model: BotsRuntimeModel;
  active?: boolean;
  /** ADR-0108. Absent where the host wiring is not supplied; nothing is shown then. */
  approvalPorts?: OwnerApprovalPorts;
}) {
  const { t } = useTranslation();
  const parentActive = useRetainedPanelActive();
  const visible = active && parentActive;
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [failure, setFailure] = useState<{ code: string; preflight: boolean } | null>(null);
  useEffect(() => {
    if (visible) void model.refresh();
  }, [model, visible]);
  const change = useCallback(
    (paused: boolean) => {
      if (!visible) return;
      setFailure(null);
      void model.setPaused(paused).catch((error: unknown) => {
        setFailure({
          code: error instanceof Error && error.message ? error.message : "BOT_RUNTIME_UNAVAILABLE",
          preflight: error instanceof BotsRuntimePreflightError,
        });
      });
    },
    [model, visible],
  );
  // Offers Resume only when every computer that can be changed now is known to be paused;
  // otherwise Pause, the safe one.
  const reachable = snapshot.hosts.filter((host) => host.online && host.supported);
  const allPaused = reachable.length > 0 && reachable.every((host) => host.result?.paused === true);
  const toggle = useCallback(() => change(!allPaused), [allPaused, change]);
  const refresh = useCallback(() => {
    if (visible) void model.refresh();
  }, [model, visible]);
  const disabled =
    !visible || snapshot.busy || !snapshot.ready || snapshot.storageError || !snapshot.hosts.length;
  return (
    <View style={styles.root} testID="bot-runtime-controls">
      <Text style={styles.title}>{t("Bots activity")}</Text>
      <Text style={styles.muted}>
        {t("Pause turns, calls, tools and scheduled work. Interrupted work is kept for review.")}
      </Text>
      {!snapshot.hosts.length && (
        <Text style={styles.muted}>
          {t("Link a Bot conversation to a computer to manage its activity.")}
        </Text>
      )}
      {snapshot.hosts.map((host) => (
        <View key={host.hostId} style={styles.host}>
          <Text style={styles.name}>{host.name}</Text>
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {t(hostStatus(host))}
          </Text>
          {host.result && formatRuntimeUpdatedAt(host.result.updatedAt) ? (
            <Text style={styles.muted} accessibilityLiveRegion="polite">
              {t("Revision")} {host.result.revision}
              {` · ${t("Updated")} ${formatRuntimeUpdatedAt(host.result.updatedAt)}`}
            </Text>
          ) : null}
          {host.error && <Text style={styles.muted}>{host.error}</Text>}
        </View>
      ))}
      {approvalPorts && (
        <OwnerApprovalsPanel hosts={snapshot.hosts} ports={approvalPorts} active={visible} />
      )}
      {(failure || snapshot.storageError) && (
        <Text style={styles.error} accessibilityRole="alert">
          {failure?.preflight
            ? t(
                "Bots activity was not changed: a linked Bots conversation could not be re-enrolled before the request was sent.",
              )
            : t("Bots activity could not be saved. Retry before closing this device.")}{" "}
          ({failure?.code ?? "BOT_RUNTIME_UNAVAILABLE"})
        </Text>
      )}
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="secondary"
          leftIcon={allPaused ? Play : Pause}
          disabled={disabled}
          onPress={toggle}
          testID="bot-runtime-toggle"
        >
          {allPaused ? t("Resume Bots") : t("Pause Bots")}
        </Button>
        <Button size="sm" variant="ghost" disabled={!visible || snapshot.busy} onPress={refresh}>
          {t("Refresh activity")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  host: { gap: theme.spacing[1] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
