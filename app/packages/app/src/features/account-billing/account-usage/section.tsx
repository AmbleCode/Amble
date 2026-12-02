import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { readAccountUsage } from "./transport";
import {
  formatUsageInstant,
  freeUsageInfo,
  usageInfo,
  usageLabels,
  visibleUsageMeters,
} from "./presentation";
import { useAccountUsage } from "./query";
import { UsageRow } from "./usage-row";
import { styles } from "./styles";

function refreshedLabel(fetching: boolean, failed: boolean, report?: AccountUsage): string {
  if (fetching) return report ? "Refreshing…" : "Loading usage…";
  if (!report) return "";
  return `${failed ? "Last known · " : "Updated "}${formatUsageInstant(report.fetchedAt)}`;
}
function ErrorNotice({ denied, stale }: { denied: boolean; stale: boolean }) {
  let message = "Usage unavailable. Refresh to retry.";
  if (stale) message = "Refresh failed. Showing last-known usage.";
  if (denied) message = "Sign in again to view usage.";
  return (
    <View style={styles.caption} accessibilityLiveRegion="polite">
      <Text style={settingsStyles.rowError}>{message}</Text>
    </View>
  );
}
function UsageReport({
  report,
  onProviderUsage,
}: {
  report: AccountUsage;
  onProviderUsage?: () => void;
}) {
  const meters = visibleUsageMeters(report);
  const excluded = meters.filter((meter) => meter.state === "not-included");
  return (
    <>
      {meters.map((meter) =>
        meter.state === "not-included" ? null : (
          <UsageRow key={meter.id} meter={meter} timeRemaining={report.tier === "free"} />
        ),
      )}
      {excluded.length > 0 ? (
        <View style={styles.caption}>
          <Text style={styles.hint}>
            Not included: {excluded.map((meter) => usageLabels[meter.id]).join(", ")}.
          </Text>
        </View>
      ) : null}
      {onProviderUsage ? (
        <View style={styles.caption}>
          <View style={styles.wrapRow}>
            <Button variant="outline" size="sm" onPress={onProviderUsage}>
              Provider usage
            </Button>
          </View>
        </View>
      ) : null}
    </>
  );
}
/** Account identity comes from the existing Account section, never the selected host. */
export function AccountUsageSection({
  accountIdentity,
  reader = readAccountUsage,
  onProviderUsage,
}: {
  accountIdentity: string | null;
  reader?: (userId: string, signal?: AbortSignal) => Promise<AccountUsage>;
  onProviderUsage?(): void;
}) {
  const active = useRetainedPanelActive();
  const query = useAccountUsage(accountIdentity, reader);
  const { isFetching, refetch } = query;
  const refresh = useCallback(() => {
    if (!isFetching) void refetch();
  }, [isFetching, refetch]);
  const refreshButton = useMemo(
    () => (
      <Button
        variant="outline"
        size="sm"
        disabled={!active || query.isFetching}
        loading={query.isFetching}
        onPress={refresh}
        accessibilityLabel="Refresh account usage"
      >
        {query.isFetching ? "Refreshing…" : "Refresh"}
      </Button>
    ),
    [active, query.isFetching, refresh],
  );
  if (!accountIdentity) return null;
  const denied = query.error?.message === "ACCOUNT_AUTH_REQUIRED";
  const report = !denied && query.data?.userId === accountIdentity ? query.data : undefined;
  return (
    <SettingsSection
      title="Hosted Usage"
      testID="account-usage-section"
      info={report?.tier === "free" ? freeUsageInfo : usageInfo}
      trailing={refreshButton}
    >
      <View style={settingsStyles.card}>
        <View style={styles.caption}>
          <Text style={styles.hint}>{refreshedLabel(query.isFetching, query.isError, report)}</Text>
        </View>
        {query.isError ? <ErrorNotice denied={denied} stale={!!report} /> : null}
        {report ? <UsageReport report={report} onProviderUsage={onProviderUsage} /> : null}
      </View>
    </SettingsSection>
  );
}
