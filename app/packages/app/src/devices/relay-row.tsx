// The Relay row with live status, a switch and the Relay server button. Ported from
// getpaseo/paseo (Apache-2.0, github.com/getpaseo/paseo, packages/app/src/devices/relay-row.tsx,
// pull requests 15226 and 15256). Modified by Amble Contributors.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Settings from "lucide-react-native/icons/settings";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useFetchQuery } from "@/data/query";
import { useRelayNeedsPaidPlan } from "@/features/account-billing/onboarding-plan-gate";
import { useHostRuntimeClient, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { applyRelayChange } from "./relay-change";
import { RelayServerSheet } from "./relay-server-sheet";
import { describeRelayRow } from "./relay-state";

/** The Relay state the host reports, shared by the row and the "Ways to connect" summary. */
export function useLiveRelayStatus(serverId: string, client: DaemonClient | null) {
  const online = useHostRuntimeSnapshot(serverId)?.connectionStatus === "online";
  const queryKey = useMemo(() => ["relay-status", serverId], [serverId]);
  const query = useFetchQuery({
    queryKey,
    queryFn: async () => {
      if (!client) return null;
      const status = await client.getDaemonStatus({ includeProviders: false });
      return status.relay ?? null;
    },
    enabled: online && client !== null,
    refetchInterval: (current) => (current.state.data?.state === "connecting" ? 500 : 2_000),
    staleTimeMs: 0,
    dataShape: "value",
  });
  return { query, queryKey };
}

/** A host with live relay controls. A row in a `SettingsCard`. */
export function RelayRow({ serverId }: { serverId: string }) {
  const client = useHostRuntimeClient(serverId);
  return client ? <RelayControls serverId={serverId} client={client} /> : null;
}

function RelayControls({ serverId, client }: { serverId: string; client: DaemonClient }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const online = useHostRuntimeSnapshot(serverId)?.connectionStatus === "online";
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  const { query, queryKey } = useLiveRelayStatus(serverId, client);
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey],
  );

  const change = useMutation({
    mutationFn: (enabled: boolean) =>
      applyRelayChange({
        client,
        change: { enabled },
        copy: { title: t("devices.relay.offTitle"), confirmLabel: t("devices.relay.offAction") },
        t,
      }),
    onSettled: refresh,
  });
  const { mutate } = change;
  const setEnabled = useCallback((enabled: boolean) => mutate(enabled), [mutate]);
  const handleRefresh = useCallback(() => void refresh(), [refresh]);

  const [serverOpen, setServerOpen] = useState(false);
  const openServer = useCallback(() => setServerOpen(true), []);
  const closeServer = useCallback(() => {
    setServerOpen(false);
    void refresh();
  }, [refresh]);

  const relay = query.data;
  if (!relay) return null;
  const row = describeRelayRow(relay, t);
  const label = t("devices.relay.switchLabel");
  return (
    <>
      <SettingsRow
        label={label}
        hint={row.hint}
        hintStatus={row.hintStatus}
        error={change.error?.message}
        testID="devices-relay-switch-row"
      >
        <View style={styles.controls}>
          {row.canRefresh ? (
            <Button
              variant="outline"
              leftIcon={RotateCw}
              onPress={handleRefresh}
              accessibilityLabel={t("devices.relay.refresh")}
              testID="devices-relay-refresh"
            />
          ) : null}
          <Button
            variant="outline"
            leftIcon={Settings}
            onPress={openServer}
            disabled={!online}
            accessibilityLabel={t("devices.relay.server.title")}
            testID="devices-relay-server"
          />
          <Switch
            value={change.isPending ? change.variables : row.on}
            onValueChange={setEnabled}
            // A Free computer may turn Relay off, not on.
            disabled={
              !online ||
              change.isPending ||
              Boolean(relay.lockedBySource) ||
              (needsPaidPlan && !row.on)
            }
            accessibilityLabel={label}
            testID="devices-relay-switch"
          />
        </View>
      </SettingsRow>
      {serverOpen ? <RelayServerSheet client={client} relay={relay} onClose={closeServer} /> : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));
