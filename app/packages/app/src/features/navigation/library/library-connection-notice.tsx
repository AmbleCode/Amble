import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
// The catalogue is imported directly, the same narrow path the low-level emitters use, so a
// notice does not pull the whole error-history UI (and its native dependencies) into the graph.
import { describeErrorCode } from "@/features/diagnostics/error-history/catalogue";
// Narrow paths for the same reason: the wake card's setup UI and sender stay out of this graph.
import { isHostWakeEnabled } from "@/features/host-presence/host-wake/build-policy";
import { useHostWakeAction } from "@/features/host-presence/host-wake/use-host-wake";
import {
  useHostRuntimeConnectionStatus,
  useHostRuntimeIsInitialConnectionPending,
  useHostRuntimeLastError,
} from "@/runtime/host-runtime";

export interface LibraryConnectionHost {
  serverId: string;
  label: string;
}

export interface LibraryConnectionNoticesProps {
  /** Computers in the Library's current scope, in the order they should be reported. */
  hosts: readonly LibraryConnectionHost[];
  /** Runs the existing host probe cycle; the runtime snapshot carries the real outcome. */
  onRetry: (serverId: string) => void;
  /** Opens the existing connection/access owner for this computer. */
  onReview: (serverId: string) => void;
  /** Opens the existing host details surface. */
  onOpenDetails: (serverId: string) => void;
  /** Computers whose probe cycle is currently running. */
  retryingServerIds?: ReadonlySet<string>;
}

/**
 * One compact notice per computer that actually has a connection problem. The notice names the
 * computer, repeats the bounded failure message, states the impact on its projects, and offers
 * the recovery the existing error catalogue allows for that code. A computer that is connecting
 * or online renders nothing, so no notice appears without a real issue.
 */
export function LibraryConnectionNotices({
  hosts,
  onRetry,
  onReview,
  onOpenDetails,
  retryingServerIds,
}: LibraryConnectionNoticesProps) {
  return (
    <>
      {hosts.map((host) => (
        <LibraryConnectionNotice
          key={host.serverId}
          host={host}
          onRetry={onRetry}
          onReview={onReview}
          onOpenDetails={onOpenDetails}
          isRetrying={retryingServerIds?.has(host.serverId) ?? false}
        />
      ))}
    </>
  );
}

/** One computer's notice; exported for focused tests of each failure shape. */
export function LibraryConnectionNotice({
  host,
  onRetry,
  onReview,
  onOpenDetails,
  isRetrying,
}: {
  host: LibraryConnectionHost;
  onRetry: (serverId: string) => void;
  onReview: (serverId: string) => void;
  onOpenDetails: (serverId: string) => void;
  isRetrying: boolean;
}) {
  const { t } = useTranslation();
  const status = useHostRuntimeConnectionStatus(host.serverId);
  const lastError = useHostRuntimeLastError(host.serverId);
  const isInitialConnectionPending = useHostRuntimeIsInitialConnectionPending(host.serverId);

  const handleRetry = useCallback(() => onRetry(host.serverId), [host.serverId, onRetry]);
  const handleReview = useCallback(() => onReview(host.serverId), [host.serverId, onReview]);
  const handleDetails = useCallback(
    () => onOpenDetails(host.serverId),
    [host.serverId, onOpenDetails],
  );

  const failure = lastError?.trim() ? describeErrorCode(lastError) : null;
  const description = useMemo(
    () => (
      <View style={styles.description}>
        {failure ? <Text style={styles.message}>{failure.userMessage}</Text> : null}
        <Text style={styles.impact}>{t("library.connection.offlineDescription")}</Text>
      </View>
    ),
    [failure, t],
  );

  // Initial failures remain quiet while the runtime tries the saved routes.
  if (isInitialConnectionPending || (status !== "offline" && status !== "error")) return null;

  // The action comes from the existing catalogue, so a pairing/access problem offers the
  // connection owner and a transport problem offers a real retry. Copy-only failures offer
  // details alone; no action is invented.
  const allowsRegrant = failure?.allowedActions.includes("regrant") ?? false;
  const allowsRestart = failure?.allowedActions.includes("restart") ?? false;
  const allowsRetry = failure?.allowedActions.includes("retry") ?? false;
  const showReview = allowsRegrant || allowsRestart;
  const showRetry = !showReview && (allowsRetry || failure === null);

  return (
    <Alert
      variant="warning"
      testID={`library-connection-notice-${host.serverId}`}
      title={t("library.connection.noticeTitle", { host: host.label })}
      description={description}
    >
      <View style={styles.actions}>
        {isHostWakeEnabled() ? (
          <HostWakeButton serverId={host.serverId} label={host.label} />
        ) : null}
        {showReview ? (
          <Button
            variant="outline"
            size="sm"
            onPress={handleReview}
            testID={`library-connection-review-${host.serverId}`}
          >
            {t("library.connection.review")}
          </Button>
        ) : null}
        {showRetry ? (
          <Button
            variant="outline"
            size="sm"
            loading={isRetrying}
            onPress={handleRetry}
            testID={`library-connection-retry-${host.serverId}`}
          >
            {isRetrying ? t("library.connection.retrying") : t("library.connection.retry")}
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          onPress={handleDetails}
          testID={`library-connection-details-${host.serverId}`}
        >
          {t("library.connection.details")}
        </Button>
      </View>
    </Alert>
  );
}

/**
 * Wake for a computer that is offline. The trigger reads only the cached sign-in snapshot and
 * the last synced grant, so no connection is opened and nothing is asked of the sleeping host.
 * Builds without remote wake never render this, so the action cannot appear where it cannot send.
 */
function HostWakeButton({ serverId, label }: { serverId: string; label: string }) {
  const { t } = useTranslation();
  const { status, wake } = useHostWakeAction(serverId);
  const isWaking = status.status === "waking";
  const handleWake = useCallback(() => {
    void wake();
  }, [wake]);
  return (
    <Button
      variant="outline"
      size="sm"
      loading={isWaking}
      onPress={handleWake}
      accessibilityLabel={`Wake ${label}`}
      testID={`library-connection-wake-${serverId}`}
    >
      {t("settings.host.wake.title")}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  description: { gap: theme.spacing[1] },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  impact: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
