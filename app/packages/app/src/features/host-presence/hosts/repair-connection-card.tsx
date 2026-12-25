import Wrench from "lucide-react-native/icons/wrench";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  remainingHostRepairCooldownMs,
  repairHostConnection,
  type HostRepairOutcome,
} from "@/screens/settings/host-repair";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import type { HostProfile } from "@/types/host-connection";
import { formatLatency } from "@/utils/latency";

const ThemedRepair = withUnistyles(Wrench);
const repairIconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foreground,
});
const repairIcon = <ThemedRepair uniProps={repairIconProps} />;

export function RepairConnectionCard({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const [isRepairing, setIsRepairing] = useState(false);
  const [lastAttemptAt, setLastAttemptAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [outcome, setOutcome] = useState<HostRepairOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (isRepairing || lastAttemptAt === null) return;
    if (remainingHostRepairCooldownMs(lastAttemptAt) <= 0) return;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (remainingHostRepairCooldownMs(lastAttemptAt, current) <= 0) clearInterval(interval);
    }, 1_000);
    return () => clearInterval(interval);
  }, [isRepairing, lastAttemptAt]);

  const remainingMs = remainingHostRepairCooldownMs(lastAttemptAt, now);

  const handleRepair = useCallback(() => {
    if (isRepairing || remainingHostRepairCooldownMs(lastAttemptAt) > 0) return;
    const startedAt = Date.now();
    setLastAttemptAt(startedAt);
    setNow(startedAt);
    setIsRepairing(true);
    setOutcome(null);
    setError(null);
    void (async () => {
      try {
        const next = await repairHostConnection(host.serverId);
        if (isMountedRef.current) setOutcome(next);
      } catch (cause) {
        console.error(`[HostPage] Failed to repair connection for ${host.label}`, cause);
        if (isMountedRef.current) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (isMountedRef.current) setIsRepairing(false);
      }
    })();
  }, [host.label, host.serverId, isRepairing, lastAttemptAt]);

  let resultCopy: string | null = null;
  let resultIsError = false;
  if (outcome?.connected) {
    let route: string;
    if (outcome.routeKind === "relay") {
      route = t("settings.host.badges.relay");
    } else if (outcome.routeKind === "remoteSsh") {
      route = t("settings.host.badges.remoteSsh");
    } else if (outcome.routeKind === "local") {
      route = t("settings.host.badges.local");
    } else {
      route = outcome.routeDisplay ?? t("settings.host.daemon.repair.unknownRoute");
    }
    resultCopy =
      outcome.latencyMs === null
        ? t("settings.host.daemon.repair.connected", { route })
        : t("settings.host.daemon.repair.connectedLatency", {
            route,
            latency: formatLatency(outcome.latencyMs),
          });
  } else if (outcome) {
    resultIsError = true;
    if (outcome.authFailureReason === "password_required") {
      resultCopy = t("settings.host.daemon.repair.passwordRequired");
    } else if (outcome.authFailureReason === "incorrect_password") {
      resultCopy = t("settings.host.daemon.repair.incorrectPassword");
    } else {
      resultCopy = outcome.failureMessage ?? t("settings.host.daemon.repair.stillOffline");
    }
  } else if (error) {
    resultIsError = true;
    resultCopy = t("settings.host.daemon.repair.error", { message: error });
  }

  const cooldownSeconds = Math.ceil(remainingMs / 1000);
  let buttonLabel: string;
  if (isRepairing) {
    buttonLabel = t("settings.host.daemon.repair.repairing");
  } else if (remainingMs > 0) {
    buttonLabel = t("settings.host.daemon.repair.retryIn", { seconds: cooldownSeconds });
  } else {
    buttonLabel = t("settings.host.daemon.repair.action");
  }

  return (
    <View style={settingsStyles.row} testID="host-page-repair-card">
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("settings.host.daemon.repair.title")}</Text>
        <Text style={settingsStyles.rowHint}>{t("settings.host.daemon.repair.hint")}</Text>
        {resultCopy ? (
          <Text
            style={[
              settingsStyles.rowHint,
              resultIsError ? styles.repairFailure : styles.repairSuccess,
            ]}
            accessibilityRole={resultIsError ? "alert" : undefined}
            testID="host-page-repair-result"
          >
            {resultCopy}
          </Text>
        ) : null}
      </View>
      <Button
        variant="outline"
        size="sm"
        leftIcon={repairIcon}
        onPress={handleRepair}
        disabled={isRepairing || remainingMs > 0}
        testID="host-page-repair-button"
      >
        {buttonLabel}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  repairSuccess: {
    color: theme.colors.statusSuccess,
  },
  repairFailure: {
    color: theme.colors.destructive,
  },
}));
