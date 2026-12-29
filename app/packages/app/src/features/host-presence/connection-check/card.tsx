import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SettingsAction, SettingsRow } from "@/components/settings";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { CHECK_STAGES, type ConnectionReport, type StageResult } from "./model";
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

export function ConnectionCheckCard({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const [isChecking, setIsChecking] = useState(false);
  const [routes, setRoutes] = useState<CheckedRoute[]>([]);

  const handleCheck = useCallback(() => {
    setIsChecking(true);
    setRoutes([]);
    void (async () => {
      // One route at a time, so a slow one cannot make another look slow.
      for (const connection of host.connections.filter(checkable)) {
        const report = await runConnectionCheck({ host, connection });
        const checked = { id: connection.id, label: routeLabel(connection), report };
        setRoutes((current) => [...current, checked]);
      }
      setIsChecking(false);
    })();
  }, [host]);

  return (
    <View testID="host-page-connection-check-card">
      <SettingsAction
        label={t("connectionCheck.title")}
        hint={t("connectionCheck.hint")}
        actionLabel={isChecking ? t("connectionCheck.checking") : t("connectionCheck.action")}
        onPress={handleCheck}
        disabled={isChecking}
        testID="host-page-connection-check-button"
      />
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
