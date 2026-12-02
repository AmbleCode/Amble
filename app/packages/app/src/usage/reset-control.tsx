import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import type { UsageResetAvailability } from "@getpaseo/protocol/usage-resets";
import { useUsageReset } from "./reset-query";
import { resetOutcomeCopy, type ResetOperationState } from "./reset-model";
import type { UsageReportEntry } from "./types";

const unavailableCopy = {
  unsupported:
    "Update Codex on this computer to check earned resets. API-key accounts do not support this option.",
  account_changed: null,
  account_unverified:
    "The Codex account could not be verified. Check its sign-in and update Codex on this computer.",
  token_only:
    "This account uses a supplied token. Manage its resets in the Codex app signed in to that account.",
  provider_unavailable:
    "Resets could not be checked. Check Codex on this computer, then try again.",
};

export function UsageResetControl({
  serverId,
  entry,
  availableOnly = false,
}: {
  serverId: string;
  entry: UsageReportEntry;
  /** Context details omit unverified external offers. Codex always requires available resets. */
  availableOnly?: boolean;
}) {
  if (entry.sourceId === "claude" || entry.sourceId === "zai") {
    if (availableOnly) return null;
    const claude = entry.sourceId === "claude";
    return <ExternalResetControl claude={claude} />;
  }
  if (entry.sourceId !== "codex") return null;
  return <CodexResetControl key={`${serverId}:${entry.id}`} serverId={serverId} entry={entry} />;
}

function ExternalResetControl({ claude }: { claude: boolean }) {
  const [linkFailed, setLinkFailed] = useState(false);
  const openOptions = useCallback(() => {
    void openExternalUrl(
      claude
        ? "https://claude.ai/settings/usage"
        : "https://zcode.z.ai/en/docs/usage-stats#quota-reset-cards",
    )
      .then(() => setLinkFailed(false))
      .catch(() => setLinkFailed(true));
  }, [claude]);
  // These providers document redemption in their own apps; opening help never means redeemed.
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{claude ? "Provider resets" : "Quota reset cards"}</Text>
      <Text style={styles.description}>
        {claude ? "Check available resets in Claude." : "Manage available cards in ZCode."}
      </Text>
      <Button variant="outline" size="sm" style={styles.button} onPress={openOptions}>
        {claude ? "Open Claude usage" : "View reset options"}
      </Button>
      {linkFailed ? (
        <Text style={styles.description}>The provider page could not open. Try again.</Text>
      ) : null}
    </View>
  );
}

function CodexResetControl({ serverId, entry }: { serverId: string; entry: UsageReportEntry }) {
  const reset = useUsageReset(serverId, entry.id);
  const { execute, hostLabel } = reset;
  const retry = reset.operation.status === "unknown";
  const useReset = useCallback(() => {
    void execute(() =>
      confirmDialog({
        title: retry ? "Check this reset?" : "Use one Codex reset?",
        message: `${entry.account.label ?? "This Codex account"} on ${hostLabel}. ${retry ? "This retries the same reset attempt. It will not spend another reset for an already completed attempt." : "Redeem one earned reset for the usage limits Codex considers eligible. This does not clear your conversations."}`,
        confirmLabel: retry ? "Check reset result" : "Use reset",
      }),
    );
  }, [execute, hostLabel, entry.account.label, retry]);
  if (!reset.visible) return null;
  return (
    <UsageResetPanel
      availability={reset.availability}
      operation={reset.operation}
      loading={reset.loading}
      checkFailed={reset.checkFailed}
      enabled={reset.enabled}
      onCheck={reset.check}
      onRecover={reset.recover}
      onUse={useReset}
    />
  );
}

interface UsageResetPanelProps {
  availability: UsageResetAvailability | undefined;
  operation: ResetOperationState;
  loading: boolean;
  checkFailed?: boolean;
  enabled: boolean;
  onCheck(): void;
  onRecover(): void;
  onUse(): void;
}

export function UsageResetPanel(props: UsageResetPanelProps) {
  const { availability, operation } = props;
  const redeemed =
    operation.status === "complete" &&
    (operation.outcome === "reset" || operation.outcome === "alreadyRedeemed");
  const count = availability?.status === "ready" ? availability.availableCount : undefined;
  if (
    !(count !== undefined && count > 0) &&
    (operation.status === "idle" || operation.status === "loading")
  )
    return null;
  return (
    <View style={styles.container} testID="usage-reset-control">
      <View style={styles.heading}>
        <Text style={styles.title}>Earned resets</Text>
        {redeemed ? <StatusBadge label="Reset applied" variant="success" /> : null}
        {count !== undefined ? (
          <StatusBadge label={`${count} available`} variant={count > 0 ? "success" : "muted"} />
        ) : null}
      </View>
      <UsageResetResult operation={operation} />
      <UsageResetAvailabilityInfo {...props} count={count} />
      <UsageResetActions {...props} count={count} />
    </View>
  );
}

function UsageResetResult({ operation }: Pick<UsageResetPanelProps, "operation">) {
  const complete = operation.status === "complete";
  const unknown = operation.status === "unknown";
  return (
    <>
      {complete ? (
        <Text style={styles.description} accessibilityLiveRegion="polite">
          {resetOutcomeCopy(operation.outcome)}
          {operation.refreshFailed
            ? " Usage could not be refreshed; the figures above may be from before this reset. Refresh Usage to check them."
            : ""}
        </Text>
      ) : null}
      {complete && operation.storageFailed ? (
        <Text style={styles.description}>
          The result is confirmed, but reset history could not be saved. Retry saving before using
          another reset.
        </Text>
      ) : null}
      {unknown ? (
        <Text style={styles.description} accessibilityLiveRegion="polite">
          The result is unconfirmed. Check the same attempt safely before using another reset.
        </Text>
      ) : null}
      {operation.status === "failed" ? (
        <Text style={styles.description}>{operation.message}</Text>
      ) : null}
    </>
  );
}

function UsageResetAvailabilityInfo({
  availability,
  operation,
  loading,
  checkFailed,
  enabled,
  count,
}: UsageResetPanelProps & { count?: number }) {
  const unknown = operation.status === "unknown";
  const unavailableMessage =
    availability?.status === "unavailable" ? unavailableCopy[availability.reason] : null;
  return (
    <>
      {!unknown && unavailableMessage ? (
        <Text style={styles.description}>{unavailableMessage}</Text>
      ) : null}
      {!unknown && !availability ? (
        <Text style={styles.description}>
          {loading ? "Checking available resets…" : "Available resets could not be checked."}
        </Text>
      ) : null}
      {!unknown && count === 0 ? (
        <Text style={styles.description}>
          No earned resets are available. Usage still renews on its normal schedule.
        </Text>
      ) : null}
      {!unknown && availability?.status === "ready" && availability.expiresAt ? (
        <Text style={styles.description}>
          Next known expiry: {new Date(availability.expiresAt).toLocaleString()}
        </Text>
      ) : null}
      {checkFailed ? (
        <Text style={styles.description}>
          Resets could not be checked. Any count shown may be outdated. Try Check resets again.
        </Text>
      ) : null}
      {!enabled ? (
        <Text style={styles.description}>
          Connect to this computer with Full Access to manage resets.
        </Text>
      ) : null}
    </>
  );
}

function UsageResetActions({
  operation,
  loading,
  enabled,
  onCheck,
  onUse,
  onRecover,
  count,
}: UsageResetPanelProps & { count?: number }) {
  const busy = ["loading", "confirming", "pending"].includes(operation.status);
  const complete = operation.status === "complete";
  const unknown = operation.status === "unknown";
  let useLabel = "Use reset";
  if (unknown) useLabel = "Check reset result";
  else if (operation.status === "pending") useLabel = "Using reset\u2026";
  return (
    <View style={styles.actions}>
      {complete && operation.storageFailed ? (
        <Button variant="outline" size="sm" onPress={onRecover}>
          Retry saving result
        </Button>
      ) : null}
      {operation.status === "failed" ? (
        <Button variant="outline" size="sm" onPress={onRecover}>
          Retry
        </Button>
      ) : null}
      {unknown || (count !== undefined && count > 0) ? (
        <Button
          variant="outline"
          size="sm"
          disabled={
            !enabled ||
            busy ||
            operation.status === "failed" ||
            (complete && operation.storageFailed)
          }
          loading={operation.status === "pending"}
          onPress={onUse}
        >
          {useLabel}
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" disabled={!enabled || busy || loading} onPress={onCheck}>
        {loading ? "Checking…" : "Check resets"}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    gap: theme.spacing[2],
  },
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    flexShrink: 1,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  button: { alignSelf: "flex-start" },
}));
