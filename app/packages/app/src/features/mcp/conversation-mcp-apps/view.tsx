import { useCallback, useEffect, useMemo, useState } from "react";
import {
  invalidateConversationDeclarations,
  readConversationDeclarations,
  retainConversationDeclarations,
} from "./availability";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { isWeb } from "@/constants/platform";
import type { AgentToolCallData } from "@/types/stream";
import { McpAppSandbox, type McpAppDocument } from "@/features/mcp/mcp-apps";
import {
  conversationMcpResult,
  verifyConversationDocument,
  verifyConversationLaunch,
  type ConversationMcpResult,
} from "./resolve";
const clients = new WeakMap<object, number>();
let nextClient = 0;
function clientIdentity(client: object): number {
  const retained = clients.get(client);
  if (retained !== undefined) return retained;
  const id = ++nextClient;
  clients.set(client, id);
  return id;
}
function sameConversationScope(
  agent: Agent | undefined,
  provider: string,
  workspaceId?: string | null,
  workspaceRoot?: string | null,
): agent is Agent {
  return (
    agent?.provider === provider &&
    agent.status !== "closed" &&
    (workspaceId == null || agent.workspaceId === workspaceId) &&
    (workspaceRoot == null || agent.cwd === workspaceRoot)
  );
}

export function ConversationMcpApp({
  serverId,
  agentId,
  workspaceId,
  workspaceRoot,
  data,
}: {
  serverId: string;
  agentId: string;
  workspaceId?: string | null;
  workspaceRoot?: string | null;
  data: AgentToolCallData;
}) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const active = useRetainedPanelActive();
  const visible = usePanelVisible();
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const agent = useSessionStore((state) => state.sessions[serverId]?.agents?.get(agentId));
  const source = useMemo(() => conversationMcpResult(data), [data]);
  if (!source) return null;
  const allowed =
    info?.permissions?.includes("daemon.manage") === true &&
    info.features?.ownerAccountTransfer === true &&
    info.features?.mcpAppsReadOnly === true &&
    info.features?.toolConnectionDiagnostics === true;
  const sameScope = sameConversationScope(agent, source.provider, workspaceId, workspaceRoot);
  if (!active || !visible) return null;
  if (!isWeb)
    return source.resourceUri ? (
      <Text style={styles.hint}>
        Interactive MCP Apps are available on desktop and web. Continue with the tool text details
        on this device.
      </Text>
    ) : null;
  if (!allowed || !connected || !client || !sameScope)
    return source.resourceUri ? (
      <Text style={styles.hint}>
        Interactive tool UI unavailable for this connection. The tool text details remain available.
      </Text>
    ) : null;
  return (
    <ConnectedApp
      key={JSON.stringify([
        serverId,
        agentId,
        workspaceId,
        workspaceRoot,
        data.callId,
        clientIdentity(client),
        agent.runtimeInfo?.sessionId,
        source,
      ])}
      client={client}
      agentId={agentId}
      source={source}
    />
  );
}

function ConnectedAppView({
  client,
  source,
  agentId,
  themeScheme = "light",
}: {
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
  source: ConversationMcpResult;
  agentId: string;
  themeScheme?: "light" | "dark";
}) {
  const [open, setOpen] = useState(false);
  const [document, setDocument] = useState<McpAppDocument | null>(null);
  const [error, setError] = useState<"read" | "launch" | null>(null);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(false);
  const [generation, setGeneration] = useState(0);
  const toggle = useCallback(() => {
    setDocument(null);
    setOpen((value) => !value);
  }, []);
  useEffect(() => {
    const current = { active: true };
    const cancellation = new AbortController();
    let releaseDiscovery: (() => void) | undefined;
    const events = client.observeEvents(["mcp.apps.invalidated", "tool.diagnostics.invalidated"]);
    const off = events.subscribe({
      snapshot: () => {},
      update: () => {
        invalidateConversationDeclarations(client, source.server);
        current.active = false;
        cancellation.abort();
        setDocument(null);
        setAvailable(false);
        setOpen(false);
        setGeneration((value) => value + 1);
      },
      error: () => {
        invalidateConversationDeclarations(client, source.server);
        current.active = false;
        cancellation.abort();
        setDocument(null);
        setAvailable(false);
        setOpen(false);
        setBusy(false);
      },
    });
    const live = () => current.active && !cancellation.signal.aborted;
    setBusy(open);
    setError(null);
    setDocument(null);
    void (async () => {
      await events.ready;
      if (!live()) return;
      const before =
        open || source.provider !== "codex"
          ? await client.reviewToolConnection(source.server, agentId, cancellation.signal)
          : null;
      if (!live()) return;
      if (before && !verifyConversationLaunch(before, source, agentId)) throw new LaunchMismatch();
      const discovery = open ? null : retainConversationDeclarations(client, source.server);
      releaseDiscovery = discovery?.release;
      const declarations = await (discovery?.ready ??
        readConversationDeclarations(client, source.server, cancellation.signal));
      if (!live()) return;
      const tools = declarations.filter(
        (item) =>
          item.toolName === source.tool &&
          (source.resourceUri === undefined || item.resourceUri === source.resourceUri),
      );
      if (tools.length !== 1) {
        if (open) invalidateConversationDeclarations(client, source.server);
        setAvailable(false);
        setOpen(false);
        return;
      }
      setAvailable(true);
      if (!open || !before) return;
      const uri = tools[0]!.resourceUri;
      const next = await client.readMcpApp(source.server, source.tool, uri, cancellation.signal);
      if (!live()) return;
      const after = await client.reviewToolConnection(source.server, agentId, cancellation.signal);
      if (!live()) return;
      if (!verifyConversationLaunch(after, source, agentId, before.revision))
        throw new LaunchMismatch();
      if (!verifyConversationDocument(next, source, uri)) {
        setAvailable(false);
        setOpen(false);
        return;
      }
      setDocument(next);
    })()
      .catch((failure: unknown) => {
        if (!live()) return;
        if (open || source.provider !== "codex")
          setError(failure instanceof LaunchMismatch ? "launch" : "read");
        else setAvailable(false);
      })
      .finally(() => {
        if (live()) setBusy(false);
      });
    return () => {
      current.active = false;
      cancellation.abort();
      off();
      releaseDiscovery?.();
      void events.release().catch(() => undefined);
    };
    // Native call identity/result is immutable after completion; caller keys changed calls/scopes.
  }, [client, open, source, agentId, generation]);
  if (!available)
    return error && source.resourceUri ? (
      <Text style={styles.hint}>
        Interactive tool UI unavailable for this provider/account. Continue with the tool text
        details.
      </Text>
    ) : null;
  return (
    <View style={styles.surface}>
      <Button variant="outline" onPress={toggle}>
        {open ? "Close interactive tool UI" : "Open interactive tool UI"}
      </Button>
      {open && busy ? <Text style={styles.hint}>Verifying registered tool UI…</Text> : null}
      {open && error === "launch" ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          MCP_APPS_LAUNCH_MISMATCH: This conversation has no active captured launch matching the
          saved tool settings. Keep the text result; review Tools and start a new conversation if
          needed.
        </Text>
      ) : null}
      {open && error === "read" ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          MCP_APPS_READ_FAILED: This result has no available verified UI. Continue with the tool
          text details.
        </Text>
      ) : null}
      {open && document ? (
        <View style={styles.surface}>
          <Text style={styles.hint}>
            Captured launch settings match. This UI read does not verify native tool authentication.
          </Text>
          <McpAppSandbox document={document} theme={themeScheme} toolResult={source.result} />
        </View>
      ) : null}
    </View>
  );
}
class LaunchMismatch extends Error {}
const ConnectedApp = withUnistyles(ConnectedAppView, (theme: Theme) => ({
  themeScheme: theme.colorScheme,
}));
const styles = StyleSheet.create((theme) => ({
  surface: { gap: theme.spacing[2] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
