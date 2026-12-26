import { useCallback, useMemo, useState } from "react";
import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { McpAppsToolsBrowser } from "@/features/mcp/mcp-apps";
import { McpServerSheet, useMcpRegistry, type McpSheetTarget } from "@/features/mcp/mcp-servers";
import {
  TaskConnectionsPicker,
  type TaskConnectionsState,
} from "@/features/work-tracking/task-connections";
import { useSessionStore } from "@/stores/session-store";

function openDocumentation(url: string) {
  void Linking.openURL(url);
}

/**
 * Connections owns the setup paths that used to sit under the Tools list and have no other home
 * on every plan: GitHub's and Linear's read-only MCP drafts, their setup guides, Figma's
 * eligibility guide, and the UIs saved tools declare. Saving, credentials and authorization stay
 * with the Tools and MCP Apps owners.
 */
export function ToolSetupSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const computerName = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.hostname?.trim() || "",
  );
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { servers, isLoading, error, supported, isConnected, save } = useMcpRegistry(serverId, {
    canManage,
  });
  const visible = usePanelVisible();
  const [target, setTarget] = useState<McpSheetTarget | null>(null);
  // Resume an unfinished editor instead of replacing its draft.
  const configure = useCallback(
    (next: McpSheetTarget) => setTarget((current) => current ?? next),
    [],
  );
  const close = useCallback(() => setTarget(null), []);
  const state = useMemo<TaskConnectionsState>(() => {
    if (!isConnected) return { kind: "offline" };
    if (!canManage) return { kind: "denied" };
    if (!supported) return { kind: "olderHost" };
    if (error) return { kind: "error" };
    if (isLoading) return { kind: "loading" };
    return { kind: "ready", servers };
  }, [isConnected, canManage, supported, error, isLoading, servers]);
  const existingNames = useMemo(() => {
    const names = servers.map((server) => server.name);
    return target?.mode === "edit" ? names.filter((name) => name !== target.server.name) : names;
  }, [servers, target]);

  return (
    <>
      <SettingsSection
        title={t("settings.aiAgents.readOnlyToolSetup")}
        subtitle={t("connectionLists.readOnlyScope")}
        testID="tool-setup"
      >
        <TaskConnectionsPicker
          computerName={computerName}
          state={state}
          embedded
          onConfigure={configure}
          onOpenDocumentation={openDocumentation}
        />
      </SettingsSection>
      {canManage && servers.length > 0 ? (
        <McpAppsToolsBrowser
          serverId={serverId}
          computerName={computerName}
          servers={servers}
          canManage={canManage}
          isConnected={isConnected}
        />
      ) : null}
      {target ? (
        <McpServerSheet
          serverId={serverId}
          computerName={computerName}
          target={target}
          visible={visible && canManage && supported && isConnected}
          existingNames={existingNames}
          onClose={close}
          onSave={save}
        />
      ) : null}
    </>
  );
}
