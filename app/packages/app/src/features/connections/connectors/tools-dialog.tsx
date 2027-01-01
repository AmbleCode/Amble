import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import type { ServiceConnectionAgentTool } from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { connectorText } from "./model";
import { AppToolNames, ToolNameList } from "./tool-preview";
import { ConnectorTools } from "./tools-section";

const GROUPS = [
  { source: "account", heading: "accountToolsHeading", note: "accountToolsNote" },
  { source: "link", heading: "linkToolsHeading", note: null },
  { source: "bot", heading: "botToolsHeading", note: "botToolsNote" },
] as const;

/** What the host lists for an app's account connection, by how agents reach it. */
export function AccountToolGroups({
  name,
  tools,
  installed,
}: {
  name: string;
  tools: readonly ServiceConnectionAgentTool[];
  installed: boolean;
}) {
  const { t } = useTranslation();
  if (tools.length === 0) return null;
  return (
    <>
      {!installed ? (
        <Text style={styles.muted}>{connectorText(t, "toolsAfterConnect", { name })}</Text>
      ) : null}
      {GROUPS.map((group) => {
        const grouped = tools.filter((tool) => tool.source === group.source);
        if (grouped.length === 0) return null;
        return (
          <View key={group.source} style={styles.group}>
            <Text style={styles.heading} accessibilityRole="header">
              {connectorText(t, group.heading)}
            </Text>
            {group.note ? <Text style={styles.muted}>{connectorText(t, group.note)}</Text> : null}
            <ToolNameList tools={grouped} />
          </View>
        );
      })}
    </>
  );
}

/**
 * Everything one connection gives agents: what the host lists for its account connection, and
 * what the app's own server reports. Listing only; nothing here runs a tool.
 */
export function ConnectionToolsSheet({
  id,
  name,
  accountTools,
  accountInstalled,
  agentApp,
  serverId,
  computerName,
  onOpenAgentApp,
  onClose,
}: {
  id: string;
  name: string;
  accountTools: readonly ServiceConnectionAgentTool[];
  accountInstalled: boolean;
  agentApp: ConnectorRow | null;
  serverId: string;
  computerName: string;
  /** Present when the app's own sheet is not already the one underneath. */
  onOpenAgentApp?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const header = useMemo(() => ({ title: connectorText(t, "toolsTitle", { name }) }), [name, t]);
  const appConnected = agentApp?.account.state === "connected";
  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      desktopMaxWidth={520}
      testID={`connection-tools-sheet-${id}`}
    >
      <View style={styles.body}>
        <AccountToolGroups name={name} tools={accountTools} installed={accountInstalled} />
        {agentApp ? (
          <View style={styles.group}>
            {appConnected ? (
              <ConnectorTools serverId={serverId} row={agentApp} computerName={computerName} />
            ) : (
              <AppToolNames connectorId={agentApp.definition.id} name={name} />
            )}
            {onOpenAgentApp ? (
              <View style={styles.action}>
                <Button variant="outline" onPress={onOpenAgentApp} testID="connection-tools-app">
                  {connectorText(t, appConnected ? "manageAppTools" : "setUpAppTools")}
                </Button>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[6] },
  group: { gap: theme.spacing[3] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 18 },
  action: { alignItems: "flex-start" },
}));
