import { useEffect, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useSessionStore } from "@/stores/session-store";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { ToolDiagnosticsPanel } from "./panel";
import type { ToolDiagnosticsSelection } from "./model";
const identities = new WeakMap<object, number>();
let nextId = 0;
function identity(client: object) {
  let value = identities.get(client);
  if (value === undefined) {
    value = ++nextId;
    identities.set(client, value);
  }
  return value;
}
export function ToolDiagnosticsToolsSection({
  serverId,
  computerName,
  servers,
  canManage,
  isConnected,
}: {
  serverId: string;
  computerName: string;
  servers: McpServerSummary[];
  canManage: boolean;
  isConnected: boolean;
}) {
  const client = useHostRuntimeClient(serverId);
  const visible = usePanelVisible();
  const supported = useHostFeature(serverId, "toolConnectionDiagnostics");
  const agents = useSessionStore((state) => state.sessions[serverId]?.agents);
  if (!visible || !canManage) return null;
  return (
    <DiagnosticsDrawer
      key={`${serverId}:${client ? identity(client) : "offline"}`}
      client={client}
      computerName={computerName || "this computer"}
      servers={servers}
      agents={Array.from(agents?.values() ?? []).map((agent) => ({
        id: agent.id,
        title: agent.title ?? agent.id,
      }))}
      connected={isConnected}
      supported={supported}
    />
  );
}

interface DrawerProps {
  client: ReturnType<typeof useHostRuntimeClient>;
  computerName: string;
  servers: McpServerSummary[];
  agents: Array<{ id: string; title: string }>;
  connected: boolean;
  supported: boolean;
}

function DiagnosticsDrawer(props: DrawerProps) {
  const [selection, setSelection] = useState<ToolDiagnosticsSelection>({
    selected: null,
    agentId: undefined,
  });
  let description = `Check connections and browse tools on ${props.computerName}`;
  if (!props.connected || !props.client) description = `Disconnected from ${props.computerName}`;
  else if (!props.supported) description = `Update ${props.computerName} to test saved tools`;
  else if (props.servers.length === 0) description = "Save a server above to test it";

  return (
    <SettingsSection
      title="Connection diagnosis"
      info="Test saved HTTP settings, or explicitly check a selected conversation's native connection. Supported recovery requires a separate selected-server action. Inspecting does not start a provider, sign-in or tool call."
    >
      <SettingsDisclosureRow
        title="Test a saved tool connection"
        description={description}
        testID="tool-diagnostics-drawer"
      >
        <VisibleDiagnostics {...props} selection={selection} onSelectionChange={setSelection} />
      </SettingsDisclosureRow>
    </SettingsSection>
  );
}

function VisibleDiagnostics({
  selection,
  onSelectionChange,
  ...props
}: DrawerProps & {
  selection: ToolDiagnosticsSelection;
  onSelectionChange(selection: ToolDiagnosticsSelection): void;
}) {
  const visible = usePanelVisible();
  if (!visible) return null;
  if (!props.connected || !props.client)
    return (
      <Text style={styles.text}>
        Disconnected from this computer. Connect before testing a saved tool.
      </Text>
    );
  if (!props.supported)
    return (
      <Text style={styles.text}>
        Update this computer to test saved tool connections. Tools editing remains available.
      </Text>
    );
  if (props.servers.length === 0) return <Text style={styles.text}>No saved servers yet</Text>;
  const initialSelection = restoreSelection(selection, props.servers, props.agents);
  return (
    <ConnectedDiagnostics
      {...props}
      client={props.client}
      selection={initialSelection}
      onSelectionChange={onSelectionChange}
    />
  );
}

function restoreSelection(
  selection: ToolDiagnosticsSelection,
  servers: McpServerSummary[],
  agents: Array<{ id: string; title: string }>,
): ToolDiagnosticsSelection {
  const agent = agents.find((entry) => entry.id === selection.agentId);
  return {
    selected: servers.some((server) => server.name === selection.selected)
      ? selection.selected
      : null,
    agentId: agent?.id,
    agentTitle: agent ? (selection.agentTitle ?? agent.title) : undefined,
  };
}

function ConnectedDiagnostics({
  client,
  computerName,
  servers,
  agents,
  selection,
  onSelectionChange,
}: {
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
  computerName: string;
  servers: McpServerSummary[];
  agents: Array<{ id: string; title: string }>;
  selection: ToolDiagnosticsSelection;
  onSelectionChange(selection: ToolDiagnosticsSelection): void;
}) {
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const events = client.observeEvents(["tool.diagnostics.invalidated"]);
    const off = events.subscribe({
      snapshot: () => {},
      update: () => {
        if (active) setGeneration((value) => value + 1);
      },
      error: () => {
        if (active) {
          setGeneration((value) => value + 1);
          setReady(false);
        }
      },
    });
    void events.ready
      .then(() => {
        if (active) setReady(true);
        return undefined;
      })
      .catch(() => {
        if (active) setReady(false);
      });
    return () => {
      active = false;
      off();
      void events.release().catch(() => undefined);
    };
  }, [client]);
  if (!ready) return <Text style={styles.text}>Connecting diagnosis updates…</Text>;
  return (
    <ToolDiagnosticsPanel
      key={`${generation}:${JSON.stringify(servers)}`}
      client={client}
      computerName={computerName}
      servers={servers}
      agents={agents}
      initialSelection={selection}
      onSelectionChange={onSelectionChange}
    />
  );
}
const styles = StyleSheet.create((theme) => ({
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
