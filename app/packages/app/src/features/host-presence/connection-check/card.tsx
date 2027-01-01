import type { TFunction } from "i18next";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SettingsRow } from "@/components/settings";
import { localAddressKind, replaceLocalAddresses } from "@/hosts/local-address";
import { isHostAccessEnded } from "@/runtime/host-access-ended";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { repairHostConnection, type HostRepairOutcome } from "@/screens/settings/host-repair";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { formatLatency } from "@/utils/latency";
import {
  CHECK_STAGES,
  MAX_CONNECTION_REPAIR_ATTEMPTS,
  runAutoConnectionCheckAndRepair,
  type AutoRepairStatus,
  type ConnectionReport,
  type StageResult,
} from "./model";
import { resolvePreviouslyConnectedRoutes } from "./previous-routes";
import { runConnectionCheck } from "./run";

interface CheckedRoute {
  id: string;
  connection: HostConnection;
  report: ConnectionReport;
}

function routeLabel(t: TFunction, connection: HostConnection): string {
  if (connection.type === "relay") return connection.relayEndpoint;
  if (connection.type === "directTcp") return connection.endpoint;
  if (connection.type === "remoteSsh") return connection.host;
  if (connection.type !== "directSocket" && connection.type !== "directPipe") return connection.id;
  const kind = localAddressKind(connection.path);
  return kind ? t(`settings.host.connectionKinds.${kind}`) : connection.path;
}

function readableError(t: TFunction, message: string): string {
  return replaceLocalAddresses(message, (kind) => t(`settings.host.connectionKinds.${kind}`));
}

function StageRow({ label, result }: { label: string; result: StageResult }) {
  const { t } = useTranslation();
  if (result.status !== "failed") {
    return <SettingsRow label={label} hint={t(`connectionCheck.status.${result.status}`)} />;
  }
  const problem = t(`connectionCheck.problem.${result.problem}`);
  const detail = result.detail ? readableError(t, result.detail) : null;
  return <SettingsRow label={label} error={detail ? `${problem} (${detail})` : problem} />;
}

function connectedSummary(t: TFunction, outcome: HostRepairOutcome): string {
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
  return outcome.latencyMs === null
    ? t("settings.host.daemon.repair.connected", { route })
    : t("settings.host.daemon.repair.connectedLatency", {
        route,
        latency: formatLatency(outcome.latencyMs),
      });
}

function summaryMessage(
  t: TFunction,
  input: {
    phase: "checking" | "repairing" | "done";
    attempt: number;
    status: AutoRepairStatus | null;
    outcome: HostRepairOutcome | null;
    error: string | null;
  },
): { text: string; failed: boolean } {
  if (input.error) {
    return {
      text: t("settings.host.daemon.repair.error", { message: readableError(t, input.error) }),
      failed: true,
    };
  }
  if (input.phase === "checking") {
    return { text: t("connectionCheck.checking"), failed: false };
  }
  if (input.phase === "repairing") {
    return {
      text: t("connectionCheck.repairingAttempt", {
        attempt: input.attempt,
        max: MAX_CONNECTION_REPAIR_ATTEMPTS,
      }),
      failed: false,
    };
  }
  if (input.status === "no_previous_routes") {
    return { text: t("connectionCheck.noPreviousRoutes"), failed: false };
  }
  if (input.status === "blocked") {
    return { text: t("connectionCheck.stoppedByHost"), failed: true };
  }
  if (input.status === "connected" && input.outcome?.connected) {
    return { text: connectedSummary(t, input.outcome), failed: false };
  }
  if (input.status === "failed") {
    if (input.outcome?.authFailureReason === "password_required") {
      return { text: t("settings.host.daemon.repair.passwordRequired"), failed: true };
    }
    if (input.outcome?.authFailureReason === "incorrect_password") {
      return { text: t("settings.host.daemon.repair.incorrectPassword"), failed: true };
    }
    return {
      text: t("connectionCheck.failedAfterAttempts", { max: MAX_CONNECTION_REPAIR_ATTEMPTS }),
      failed: true,
    };
  }
  return { text: t("connectionCheck.hint"), failed: false };
}

/**
 * Automatically checks previously connected paths and, on transient failures only, runs up to
 * five repair-and-recheck attempts. Never reconnects a host that disconnected access on purpose.
 */
export function ConnectionCheckCard({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<"checking" | "repairing" | "done">("checking");
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<AutoRepairStatus | null>(null);
  const [routes, setRoutes] = useState<CheckedRoute[]>([]);
  const [outcome, setOutcome] = useState<HostRepairOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    const runtime = getHostRuntimeStore();
    const previousRoutes = resolvePreviouslyConnectedRoutes(
      host,
      runtime.getSnapshot(host.serverId),
    );
    const allowedIds = previousRoutes.map((route) => route.id);

    setPhase("checking");
    setAttempt(0);
    setStatus(null);
    setRoutes([]);
    setOutcome(null);
    setError(null);

    const run = async () => {
      try {
        const result = await runAutoConnectionCheckAndRepair<HostRepairOutcome>(
          {
            routes: previousRoutes,
            maxAttempts: MAX_CONNECTION_REPAIR_ATTEMPTS,
            isAccessEnded: () => {
              const snapshot = runtime.getSnapshot(host.serverId);
              return snapshot !== null && isHostAccessEnded(snapshot);
            },
            isCancelled: () => cancelled,
            onProgress: (progress) => {
              if (cancelled) return;
              setPhase(progress.phase);
              setAttempt(progress.attempt);
              setOutcome(progress.outcome);
              setRoutes(
                progress.reports.map((report, index) => {
                  const connection = previousRoutes[index];
                  return {
                    id: connection.id,
                    connection,
                    report,
                  };
                }),
              );
            },
          },
          {
            check: (connection) => runConnectionCheck({ host, connection }),
            repair: () =>
              repairHostConnection(host.serverId, {
                onlyPreviousPaths: true,
                allowedConnectionIds: allowedIds,
                allowAccountReenroll: false,
              }),
            wait: (ms) =>
              new Promise<void>((resolve) => {
                waitTimer = setTimeout(resolve, ms);
              }),
          },
        );
        if (cancelled) return;
        setStatus(result.status);
        setAttempt(result.attempts);
        setOutcome(result.outcome);
        setRoutes(
          result.reports.map((report, index) => {
            const connection = previousRoutes[index];
            return {
              id: connection.id,
              connection,
              report,
            };
          }),
        );
        setPhase("done");
      } catch (cause) {
        console.error(`[HostPage] Failed to check or repair ${host.label}`, cause);
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setPhase("done");
      }
    };
    void run();

    return () => {
      cancelled = true;
      if (waitTimer) clearTimeout(waitTimer);
    };
  }, [host]);

  const result = summaryMessage(t, { phase, attempt, status, outcome, error });

  return (
    <View testID="host-page-connection-check-card">
      <SettingsRow
        label={t("connectionCheck.title")}
        hint={result.failed ? undefined : result.text}
        error={result.failed ? result.text : undefined}
        errorTestID="host-page-repair-result"
      />
      {routes.map((route) => (
        <View key={route.id}>
          <SettingsRow label={routeLabel(t, route.connection)} />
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
