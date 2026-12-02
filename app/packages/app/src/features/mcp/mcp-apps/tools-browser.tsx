import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { McpAppsBrowser } from "./view";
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
  return (
    <SettingsSection title={`Computer tool registry · ${computerName || "this computer"}`}>
      {!supported ? (
        <Text style={styles.text}>
          Update this computer to browse read-only tool UIs. Conversation text and Tools editing
          remain available.
        </Text>
      ) : (
        <View style={styles.surface}>
          {watchReady ? (
            http.map((server) => (
              <ServerButton key={server.name} name={server.name} select={setSelected} />
            ))
          ) : (
            <Text style={styles.text}>Connecting read-only UI updates…</Text>
          )}
          {servers.some((server) => server.transport !== "http") ? (
            <Text style={styles.text}>
              Local command and SSE UIs are unsupported here. Continue with conversation text; Tools
              editing remains available.
            </Text>
          ) : null}
          {active && watchReady ? (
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
    </SettingsSection>
  );
}
function ServerButton({ name, select }: { name: string; select(name: string): void }) {
  const onPress = useCallback(() => select(name), [name, select]);
  return (
    <Button variant="outline" onPress={onPress} accessibilityLabel={`Choose ${name} tool UIs`}>
      {name} tool UIs
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  surface: { gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
