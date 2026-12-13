import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CloudWorkspaceMeter } from "@getpaseo/protocol/cloud-workspaces";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { getAccountSessionGeneration } from "@/features/account-billing/account";
import { settingsStyles } from "@/styles/settings";
import { UsageMeter } from "@/usage/meter";
import {
  formatAmount,
  formatHours,
  hasCloudUsage,
  runningPercent,
  windowDays,
  type CloudCoverage,
  type CloudUsageAccount,
} from "./presentation";
import { readCloudUsage } from "./read";
import { styles } from "./styles";

export interface CloudUsageSectionProps {
  account: CloudUsageAccount;
  /** Verified account id while signed in; usage is never read or shown without it. */
  accountIdentity: string | null;
  coverage: CloudCoverage;
  /** Opens Amble Cloud settings, which owns the computers and the spending limit. */
  onOpenCloud(): void;
  reader?: () => Promise<CloudWorkspaceMeter>;
}

function Note({ children, error = false }: { children: string; error?: boolean }) {
  return (
    <View style={styles.caption} accessibilityLiveRegion="polite">
      <Text style={error ? settingsStyles.rowError : styles.hint}>{children}</Text>
    </View>
  );
}

function RunningTime({ meter, coverage }: { meter: CloudWorkspaceMeter; coverage: CloudCoverage }) {
  const { t, i18n } = useTranslation();
  const percent = runningPercent(meter, coverage);
  const used = formatHours(meter.runningSeconds, i18n.language);
  const amount =
    percent === null
      ? t("cloudUsage.hours", { used })
      : t("cloudUsage.hoursOfIncluded", {
          used,
          included: formatHours(meter.allowance!.runningSecondsPerMonth, i18n.language),
        });
  const value = useMemo(
    () => ({ min: 0, max: 100, now: Math.floor(percent ?? 0), text: amount }),
    [percent, amount],
  );
  let tone: "ok" | "warning" | "danger" = "ok";
  if (percent !== null && percent >= 80) tone = percent >= 100 ? "danger" : "warning";
  return (
    <View style={styles.meter} testID="cloud-usage-running">
      <View style={styles.wrapRow}>
        <Text style={settingsStyles.rowTitle}>{t("cloudUsage.runningTime")}</Text>
        {percent === null ? null : (
          <Text style={styles.value}>
            {t("cloudUsage.percentUsed", { percent: formatAmount(percent, 0, i18n.language) })}
          </Text>
        )}
      </View>
      {percent === null ? null : (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("cloudUsage.runningTime")}
          accessibilityValue={value}
          aria-valuemin={value.min}
          aria-valuemax={value.max}
          aria-valuenow={value.now}
          aria-valuetext={value.text}
        >
          <UsageMeter percent={percent} tone={tone} style={styles.usageBar} />
        </View>
      )}
      <View style={styles.wrapRow}>
        <Text style={styles.hint}>{amount}</Text>
        <Text style={styles.hint}>{t("cloudUsage.lastDays", { days: windowDays(meter) })}</Text>
      </View>
    </View>
  );
}

function Storage({ meter, coverage }: { meter: CloudWorkspaceMeter; coverage: CloudCoverage }) {
  const { t, i18n } = useTranslation();
  const used = formatAmount(meter.retainedStorageGiB, 2, i18n.language);
  const included = coverage === "included" ? meter.allowance?.storageGiB : undefined;
  return (
    <View style={styles.meter} testID="cloud-usage-storage">
      <View style={styles.wrapRow}>
        <Text style={settingsStyles.rowTitle}>{t("cloudUsage.storage")}</Text>
        <Text style={styles.value}>
          {included === undefined
            ? t("cloudUsage.gib", { used })
            : t("cloudUsage.gibOfIncluded", {
                used,
                included: formatAmount(included, 2, i18n.language),
              })}
        </Text>
      </View>
      <Text style={styles.hint}>{t("cloudUsage.storageHint")}</Text>
    </View>
  );
}

function Report({ meter, coverage }: { meter: CloudWorkspaceMeter; coverage: CloudCoverage }) {
  const { t, i18n } = useTranslation();
  const used = hasCloudUsage(meter);
  const days = windowDays(meter);
  // Without Cloud in the plan and with nothing metered there are no amounts worth listing.
  if (coverage === "not-included" && !used)
    return (
      <>
        <Note>{t("cloudUsage.notIncluded")}</Note>
        <Note>{t("cloudUsage.noUsage", { days })}</Note>
      </>
    );
  const updated = new Date(meter.periodEnd).toLocaleString(i18n.language, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const exhausted = runningPercent(meter, coverage) === 100;
  return (
    <>
      {used ? null : <Note>{t("cloudUsage.noUsage", { days })}</Note>}
      {coverage === "not-included" ? <Note>{t("cloudUsage.notIncluded")}</Note> : null}
      <RunningTime meter={meter} coverage={coverage} />
      <Storage meter={meter} coverage={coverage} />
      <View style={styles.meter}>
        {exhausted ? (
          <Text style={settingsStyles.rowError}>{t("cloudUsage.exhausted")}</Text>
        ) : null}
        {meter.includesConservativeIntervals ? (
          <Text style={styles.hint}>{t("cloudUsage.unconfirmed")}</Text>
        ) : null}
        <Text style={styles.hint}>{t("cloudUsage.rollingWindow", { days })}</Text>
        <Text style={styles.hint}>{t("cloudUsage.updated", { time: updated })}</Text>
      </View>
    </>
  );
}

function failureKey(code: string | undefined, coverage: CloudCoverage, stale: boolean): string {
  if (code === "CLOUD_AUTH_REQUIRED") return "cloudUsage.signInAgain";
  if (code === "WEB_ACCESS_UNAVAILABLE") return "ambleCloud.webAccessHint";
  if (stale) return "cloudUsage.stale";
  return coverage === "not-included" ? "cloudUsage.notIncluded" : "cloudUsage.unavailable";
}

function SignedInUsage({
  accountIdentity,
  coverage,
  onOpenCloud,
  reader = readCloudUsage,
}: Omit<CloudUsageSectionProps, "account" | "accountIdentity"> & { accountIdentity: string }) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const query = useFetchQuery({
    queryKey: ["cloud-usage", accountIdentity, getAccountSessionGeneration()],
    dataShape: "value",
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
    enabled: active,
    refetchOnWindowFocus: "always",
    refetchInterval: active ? 5 * 60_000 : false,
    queryFn: () => reader(),
  });
  const { isFetching, refetch } = query;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const refreshButton = useMemo(
    () => (
      <Button
        variant="outline"
        size="sm"
        disabled={!active || isFetching}
        loading={isFetching}
        onPress={refresh}
        accessibilityLabel={t("cloudUsage.refreshLabel")}
        testID="cloud-usage-refresh"
      >
        {t("cloudUsage.refresh")}
      </Button>
    ),
    [active, isFetching, refresh, t],
  );
  const code = (query.error as { code?: string } | null)?.code;
  // A refused sign-in retires the previous figures; other failures keep them, labelled.
  const meter = code === "CLOUD_AUTH_REQUIRED" ? undefined : query.data;
  const failure = query.isError ? failureKey(code, coverage, !!meter) : null;
  return (
    <SettingsSection title={t("cloudUsage.title")} testID="cloud-usage" trailing={refreshButton}>
      <View style={settingsStyles.card}>
        {!meter && !failure ? <Note>{t("cloudUsage.loading")}</Note> : null}
        {failure ? <Note error={failure !== "cloudUsage.notIncluded"}>{t(failure)}</Note> : null}
        {meter ? <Report meter={meter} coverage={coverage} /> : null}
        <View style={styles.meter}>
          <View style={styles.wrapRow}>
            <Button variant="outline" size="sm" onPress={onOpenCloud} testID="cloud-usage-open">
              {t("cloudUsage.openCloud")}
            </Button>
          </View>
        </View>
      </View>
    </SettingsSection>
  );
}

const STATE_KEYS = {
  loading: "cloudUsage.loading",
  "signed-out": "cloudUsage.signedOut",
  unavailable: "cloudUsage.unavailable",
} as const;

/** Settings > Billing: the account's Amble Cloud usage, as the control service meters it. */
export function CloudUsageSection({ account, accountIdentity, ...props }: CloudUsageSectionProps) {
  const { t } = useTranslation();
  if (account === "signed-in" && accountIdentity)
    return <SignedInUsage accountIdentity={accountIdentity} {...props} />;
  const key = account === "signed-in" ? "loading" : account;
  return (
    <SettingsSection title={t("cloudUsage.title")} testID="cloud-usage">
      <View style={settingsStyles.card}>
        <Note>{t(STATE_KEYS[key])}</Note>
      </View>
    </SettingsSection>
  );
}
