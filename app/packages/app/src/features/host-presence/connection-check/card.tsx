import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import {
  remainingHostRepairCooldownMs,
  repairHostConnection,
  type HostRepairOutcome,
} from "@/screens/settings/host-repair";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { formatLatency } from "@/utils/latency";
import { CHECK_STAGES, needsRepair, type ConnectionReport, type StageResult } from "./model";
import { runConnectionCheck } from "./run";

interface CheckedRoute {
  id: string;
  label: string;
  report: ConnectionReport;
}

// A saved route through another computer is never opened, so there is nothing to check.
function checkable(connection: HostConnection): boolean {
  return connection.type !== "routed";
}

function routeLabel(connection: HostConnection): string {
  if (connection.type === "relay") return connection.relayEndpoint;
  if (connection.type === "directTcp") return connection.endpoint;
  if (connection.type === "remoteSsh") return connection.host;
  return connection.type === "directSocket" || connection.type === "directPipe"
    ? connection.path
    : connection.id;
}

function StageRow({ label, result }: { label: string; result: StageResult }) {
  const { t } = useTranslation();
  if (result.status !== "failed") {
    return <SettingsRow label={label} hint={t(`connectionCheck.status.${result.status}`)} />;
  }
  const problem = t(`connectionCheck.problem.${result.problem}`);
  return (
    <SettingsRow label={label} error={result.detail ? `${problem} (${result.detail})` : problem} />
  );
}

// What the repair found, in one line under the button.
function repairResult(
  t: TFunction,
  outcome: HostRepairOutcome | null,
  error: string | null,
): { text: string; failed: boolean } | null {
  if (error)
    return { text: t("settings.host.daemon.repair.error", { message: error }), failed: true };
  if (!outcome) return null;
  if (!outcome.connected) {
    if (outcome.authFailureReason === "password_required") {
      return { text: t("settings.host.daemon.repair.passwordRequired"), failed: true };
    }
    if (outcome.authFailureReason === "incorrect_password") {
      return { text: t("settings.host.daemon.repair.incorrectPassword"), failed: true };
    }
    const text = outcome.failureMessage ?? t("settings.host.daemon.repair.stillOffline");
    return { text, failed: true };
  }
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
  const text =
    outcome.latencyMs === null
      ? t("settings.host.daemon.repair.connected", { route })
      : t("settings.host.daemon.repair.connectedLatency", {
          route,
          latency: formatLatency(outcome.latencyMs),
        });
  return { text, failed: false };
}

/** One button: test every saved route, and repair only when none of them works. */
export function ConnectionCheckCard({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<"idle" | "checking" | "repairing">("idle");
  const [routes, setRoutes] = useState<CheckedRoute[]>([]);
  const [lastRepairAt, setLastRepairAt] = useState<number | null>(null);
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
    if (phase !== "idle" || lastRepairAt === null) return;
    if (remainingHostRepairCooldownMs(lastRepairAt) <= 0) return;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (remainingHostRepairCooldownMs(lastRepairAt, current) <= 0) clearInterval(interval);
    }, 1_000);
    return () => clearInterval(interval);
  }, [phase, lastRepairAt]);

  const remainingMs = remainingHostRepairCooldownMs(lastRepairAt, now);

  const handlePress = useCallback(() => {
    setPhase("checking");
    setRoutes([]);
    setOutcome(null);
    setError(null);
    void (async () => {
      try {
        const reports: ConnectionReport[] = [];
        // One route at a time, so a slow one cannot make another look slow.
        for (const connection of host.connections.filter(checkable)) {
          const report = await runConnectionCheck({ host, connection });
          reports.push(report);
          const checked = { id: connection.id, label: routeLabel(connection), report };
          if (isMountedRef.current) setRoutes((current) => [...current, checked]);
        }
        if (!needsRepair(reports) || !isMountedRef.current) return;
        const startedAt = Date.now();
        setLastRepairAt(startedAt);
        setNow(startedAt);
        setPhase("repairing");
        const next = await repairHostConnection(host.serverId);
        if (isMountedRef.current) setOutcome(next);
      } catch (cause) {
        console.error(`[HostPage] Failed to check or repair ${host.label}`, cause);
        if (isMountedRef.current) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (isMountedRef.current) setPhase("idle");
      }
    })();
  }, [host]);

  let buttonLabel = t("connectionCheck.action");
  if (phase === "checking") buttonLabel = t("connectionCheck.checking");
  else if (phase === "repairing") buttonLabel = t("settings.host.daemon.repair.repairing");
  else if (remainingMs > 0) {
    const seconds = Math.ceil(remainingMs / 1000);
    buttonLabel = t("settings.host.daemon.repair.retryIn", { seconds });
  }
  const result = repairResult(t, outcome, error);

  return (
    <View testID="host-page-connection-check-card">
      <SettingsRow
        label={t("connectionCheck.title")}
        hint={result && !result.failed ? result.text : t("connectionCheck.hint")}
        error={result?.failed ? result.text : undefined}
        errorTestID="host-page-repair-result"
      >
        <Button
          variant="outline"
          size="sm"
          onPress={handlePress}
          disabled={phase !== "idle" || remainingMs > 0}
          testID="host-page-connection-check-button"
        >
          {buttonLabel}
        </Button>
      </SettingsRow>
      {routes.map((route) => (
        <View key={route.id}>
          <SettingsRow label={route.label} />
          {CHECK_STAGES.map((stage) => (
            <StageRow
              key={stage}
              label={t(`connectionCheck.stage.${stage}`)}
              result={route.report[stage]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
