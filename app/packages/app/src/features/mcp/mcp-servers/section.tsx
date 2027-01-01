// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { confirmDialog } from "@/utils/confirm-dialog";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHosts } from "@/runtime/host-runtime";

import { McpServerSheet, type McpSheetTarget } from "./server-sheet";
import { McpPasteSheet } from "./paste-sheet";
import { McpToolsList, type McpToolsListState } from "./tools-list";
import { mcpSupportSummary } from "./support";
import { useMcpRegistry } from "./use-mcp-registry";
import { useMcpOauth } from "./use-mcp-oauth";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { ToolDiagnosticsToolsSection } from "@/features/diagnostics/tool-connection-diagnostics";

/**
 * AI & agents → Tools. Each row is an MCP server the selected computer's agents can
 * call, so an application is connected once here and every agent started afterwards
 * can use it. The host owns the registry; this container only loads and writes it, and
 * `McpToolsList` owns the presentation.
 */
export function McpToolsSection({ serverId }: { serverId: string }) {
  return <ScopedMcpToolsSection key={serverId} serverId={serverId} />;
}

function ScopedMcpToolsSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const hostname = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return info?.hostname?.trim() || "";
  });
  const hosts = useHosts();
  const savedHost = hosts.find((host) => host.serverId === serverId);
  // Prefer the person's name for this computer; the OS hostname is only a fallback for a host
  // that is not saved on this device.
  const computerName = savedHost ? hostDisplayName(savedHost) : hostname;
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const mcpOauth = useMcpOauth(serverId, { canManage });
  // The browser opens on the host computer. Name the server the person is signing in to before
  // anything opens, so a saved entry cannot silently send them to an unexpected page.
  const confirmSignIn = useCallback(
    async (server: McpServerSummary) => {
      const confirmed = await confirmDialog({
        title: t("settings.aiAgents.tools.row.oauthConfirmTitle", { name: server.name }),
        message: t("settings.aiAgents.tools.row.oauthConfirmBody", {
          host: server.host ?? server.url ?? server.name,
        }),
        confirmLabel: t("settings.aiAgents.tools.row.oauthSignIn"),
        cancelLabel: t("settings.aiAgents.tools.actions.cancel"),
      });
      if (!confirmed) return;
      const row = await mcpOauth.signIn(server.name);
      if (row?.errorCode !== "MCP_OAUTH_PRIVATE_ADDRESS") return;
      const allowed = await confirmDialog({
        title: t("settings.aiAgents.tools.row.oauthPrivateTitle"),
        message: t("settings.aiAgents.tools.row.oauthPrivateBody", {
          address: server.url ?? server.host ?? server.name,
        }),
        confirmLabel: t("settings.aiAgents.tools.row.oauthSignIn"),
        cancelLabel: t("settings.aiAgents.tools.actions.cancel"),
        destructive: true,
      });
      if (allowed) await mcpOauth.signIn(server.name, { allowPrivateAddress: true });
    },
    [mcpOauth, t],
  );
  const oauth = useMemo(
    () =>
      mcpOauth.supported
        ? {
            states: mcpOauth.states,
            computerName,
            onSignIn: (server: McpServerSummary) => void confirmSignIn(server),
            onSignOut: (server: McpServerSummary) => void mcpOauth.signOut(server.name),
          }
        : undefined,
    [mcpOauth, computerName, confirmSignIn],
  );
  const { servers, isLoading, error, supported, isConnected, save, refresh } = useMcpRegistry(
    serverId,
    { canManage },
  );
  const { entries } = useProvidersSnapshot(serverId);
  const support = useMemo(() => mcpSupportSummary(entries), [entries]);

  const parentVisible = usePanelVisible();
  const [editor, setEditor] = useState<
    { kind: "server"; target: McpSheetTarget } | { kind: "paste" } | null
  >(null);
  const target = editor?.kind === "server" ? editor.target : null;
  const pasteOpen = editor?.kind === "paste";
  // Resume an unfinished editor instead of replacing its draft or opening two sheets.
  const openServer = useCallback(
    (next: McpSheetTarget) => setEditor((current) => current ?? { kind: "server", target: next }),
    [],
  );

  const existingNames = useMemo(() => servers.map((entry) => entry.name), [servers]);
  // Editing keeps its own name, so it must not collide with itself.
  const namesForUniqueness = useMemo(
    () =>
      target?.mode === "edit"
        ? existingNames.filter((name) => name !== target.server.name)
        : existingNames,
    [existingNames, target],
  );

  const listState = useMemo<McpToolsListState>(() => {
    if (!canManage) return DENIED_LIST_STATE;
    return resolveListState({ supported, error, isLoading, isConnected, servers });
  }, [canManage, supported, error, isLoading, isConnected, servers]);
  const editorVisible = parentVisible && canManage && supported && isConnected;

  const handleRemove = useCallback(
    async (server: McpServerSummary) => {
      const confirmed = await confirmDialog({
        title: t("settings.aiAgents.tools.row.removeTitle", { name: server.name }),
        message: t("settings.aiAgents.tools.row.removeBody"),
        confirmLabel: t("settings.aiAgents.tools.row.remove"),
        cancelLabel: t("settings.aiAgents.tools.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
      await save({ removeServers: [server.name] });
    },
    [save, t],
  );

  const openAdd = useCallback(() => openServer({ mode: "add" }), [openServer]);
  const openPaste = useCallback(() => setEditor((current) => current ?? { kind: "paste" }), []);
  const closeSheet = useCallback(
    () => setEditor((current) => (current === editor ? null : current)),
    [editor],
  );
  const closePaste = closeSheet;
  const openEdit = useCallback(
    (server: McpServerSummary) => openServer({ mode: "edit", server }),
    [openServer],
  );
  const openDuplicate = useCallback(
    (server: McpServerSummary) => {
      openServer({
        mode: "add",
        duplicateOf: server,
        suggestedName: nextFreeName(server.name, existingNames, t),
      });
    },
    [existingNames, openServer, t],
  );
  const remove = useCallback(
    (server: McpServerSummary) => {
      void handleRemove(server);
    },
    [handleRemove],
  );
  const addPasted = useCallback(
    async (added: Record<string, McpServerConfig>) => {
      return save({ servers: added });
    },
    [save],
  );

  return (
    <>
      <SettingsSection title={t("settings.aiAgents.tabs.tools")} heading={false}>
        <McpToolsList
          computerName={computerName}
          state={listState}
          support={support}
          canManage={canManage}
          onAdd={openAdd}
          onPaste={openPaste}
          onRetry={refresh}
          onEdit={openEdit}
          onDuplicate={openDuplicate}
          onRemove={remove}
          oauth={oauth}
        />
      </SettingsSection>

      <ToolDiagnosticsToolsSection
        serverId={serverId}
        computerName={computerName}
        servers={canManage ? servers : []}
        canManage={canManage}
        isConnected={isConnected}
      />

      {target ? (
        <McpServerSheet
          serverId={serverId}
          computerName={computerName}
          target={target}
          visible={editorVisible}
          existingNames={namesForUniqueness}
          onClose={closeSheet}
          onSave={save}
        />
      ) : null}

      {pasteOpen ? (
        <McpPasteSheet
          serverId={serverId}
          visible={editorVisible}
          existingNames={existingNames}
          onClose={closePaste}
          onAdd={addPasted}
        />
      ) : null}
    </>
  );
}

const DENIED_LIST_STATE = { kind: "denied" } as const;
/**
 * Exactly one state, chosen in the order a person would hit them: a host that cannot
 * apply a registry outranks a load failure, which outranks the first paint.
 */
function resolveListState(input: {
  supported: boolean;
  error: string | null;
  isLoading: boolean;
  isConnected: boolean;
  servers: McpServerSummary[];
}): McpToolsListState {
  if (!input.supported) return { kind: "olderHost" };
  if (input.error) return { kind: "error", diagnostic: input.error };
  if (input.isLoading) return { kind: "loading" };
  if (!input.isConnected) return { kind: "offline" };
  return { kind: "ready", servers: input.servers };
}

/** A copy needs a free name; the host rejects a duplicate rather than overwriting. */
export function nextFreeName(
  base: string,
  taken: readonly string[],
  t: (key: string, values?: Record<string, string>) => string,
): string {
  const used = new Set(taken);
  const first = t("settings.aiAgents.tools.actions.duplicateName", { name: base });
  if (!used.has(first)) return first;
  let suffix = 2;
  while (used.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}
