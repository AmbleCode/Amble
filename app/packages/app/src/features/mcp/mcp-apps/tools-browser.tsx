import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Server from "lucide-react-native/icons/server";
import type { Theme } from "@/styles/theme";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsCard } from "@/components/settings";
import { SettingsServiceRow } from "@/components/settings/service-row";
import { RowSheet, useSheetState } from "@/components/settings/row-sheet";
import { Button } from "@/components/ui/button";
import { McpAppsBrowser } from "./view";
const ThemedServer = withUnistyles(Server);
const SERVER = (
  <ThemedServer
    uniProps={(theme: Theme) => ({ size: theme.iconSize.md, color: theme.colors.foregroundMuted })}
  />
);
const identities = new WeakMap<object, number>();
let nextIdentity = 0;
function identity(client: object) {
  let value = identities.get(client);
  if (value === undefined) {
    value = ++nextIdentity;
    identities.set(client, value);
  }
  return value;
}

function McpAppsToolsBrowserView({
  serverId,
  computerName,
  servers,
  canManage,
  isConnected,
  theme = "light",
}: {
  serverId: string;
  computerName: string;
  servers: McpServerSummary[];
  canManage: boolean;
  isConnected: boolean;
  theme?: "light" | "dark";
}) {
  const client = useHostRuntimeClient(serverId);
  const visible = usePanelVisible();
  const supported = useHostFeature(serverId, "mcpAppsReadOnly");
  if (!visible || !isConnected || !canManage || !client) return null;
  return (
    <ConnectedToolsBrowser
      key={`${serverId}:${identity(client)}:${supported}`}
      client={client}
      computerName={computerName}
      servers={servers}
      supported={supported}
      theme={theme}
    />
  );
}
export const McpAppsToolsBrowser = withUnistyles(McpAppsToolsBrowserView, (theme: Theme) => ({
  theme: theme.colorScheme,
}));
function ConnectedToolsBrowser({
  client,
  computerName,
  servers,
  supported,
  theme,
}: {
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
  computerName: string;
  servers: McpServerSummary[];
  supported: boolean;
  theme: "light" | "dark";
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [watchReady, setWatchReady] = useState(false);
  const { t } = useTranslation();
  const sheet = useSheetState();
  useEffect(() => {
    if (!supported) return;
    let active = true;
    const events = client.observeEvents(["mcp.apps.invalidated"]);
    const off = events.subscribe({
      snapshot: () => {},
      update: (message) => {
        if (message.type === "mcp.apps.invalidated") {
          setSelected(null);
          setGeneration((value) => value + 1);
        }
      },
      error: () => {
        setSelected(null);
        setWatchReady(false);
      },
    });
    void events.ready
      .then(() => {
        if (active) setWatchReady(true);
        return undefined;
      })
      .catch(() => {
        if (active) {
          setSelected(null);
          setWatchReady(false);
        }
      });
    return () => {
      active = false;
      off();
      void events.release().catch(() => undefined);
    };
  }, [client, supported]);
  const adapter = useMemo(
    () => ({
      list: (name: string, signal?: AbortSignal) => client.listMcpApps(name, signal),
      read: (name: string, tool: string, uri: string, signal?: AbortSignal) =>
        client.readMcpApp(name, tool, uri, signal),
    }),
    [client],
  );
  const http = servers.filter((server) => server.transport === "http");
  const active = http.find((server) => server.name === selected);
  const title = t("connectionLists.registryTitle");
  const computer = computerName || t("chatApps.onThisComputer");
  return (
    <SettingsSection title={title}>
      <SettingsCard>
        <SettingsServiceRow
          title={computer}
          mark={SERVER}
          hint={t("connectionLists.registryHint")}
          status={{
            label: t("connectionLists.httpServers", { count: http.length }),
            variant: "muted",
          }}
          onOpen={sheet.show}
          testID="tool-registry-row"
        />
      </SettingsCard>
      <RowSheet state={sheet} title={title} testID="tool-registry-sheet">
        {!supported ? (
          <Text style={styles.text}>{t("connectionLists.registryUpdate")}</Text>
        ) : (
          <View style={styles.surface}>
            {watchReady ? (
              http.map((server) => (
                <ServerButton
                  key={server.name}
                  name={server.name}
                  selected={server.name === selected}
                  select={setSelected}
                />
              ))
            ) : (
              <Text style={styles.text}>{t("connectionLists.registryConnecting")}</Text>
            )}
            {servers.some((server) => server.transport !== "http") ? (
              <Text style={styles.text}>{t("connectionLists.registryUnsupported")}</Text>
            ) : null}
            {active && watchReady && sheet.open ? (
              <McpAppsBrowser
                key={`${generation}:${JSON.stringify(active)}`}
                client={adapter}
                scopeKey={`host-registry:${generation}`}
                serverName={active.name}
                supported
                theme={theme}
              />
            ) : null}
          </View>
        )}
      </RowSheet>
    </SettingsSection>
  );
}
function ServerButton({
  name,
  selected,
  select,
}: {
  name: string;
  selected: boolean;
  select(name: string): void;
}) {
  const { t } = useTranslation();
  const onPress = useCallback(() => select(name), [name, select]);
  return (
    <Button
      variant={selected ? "secondary" : "outline"}
      onPress={onPress}
      accessibilityLabel={t("connectionLists.chooseServer", { name })}
      aria-pressed={selected}
    >
      {t("connectionLists.serverUis", { name })}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  surface: { gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
