import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow, ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { connectorText } from "./model";
import { filterConnectorTools, readableToolName } from "./tool-list";
import {
  classifyConnectorTool,
  connectorServerNames,
  deniedToolsForConnector,
  type ToolPermissionCategory,
} from "./tool-permissions";
import { useConnectorToolPermissions } from "./use-connector-tool-permissions";
import { useConnectorTools } from "./use-connector-tools";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

const CATEGORY_BADGE: Record<
  ToolPermissionCategory,
  { key: string; variant: "muted" | "warning" | "error" }
> = {
  read: { key: "permGroupRead", variant: "muted" },
  write: { key: "permGroupWrite", variant: "warning" },
  destructive: { key: "permGroupDestructive", variant: "error" },
};

/**
 * The tools a connected app's server reports (ADR-0334). When the host supports writable
 * `toolApprovalRules`, each row also exposes a host-enforced deny toggle (off writes `deny`; on
 * removes it and restores ask-before-use).
 */
export function ConnectorTools({
  serverId,
  row,
  computerName,
}: {
  serverId: string;
  row: ConnectorRow;
  computerName: string;
}) {
  const { t } = useTranslation();
  const { definition, account } = row;
  const [query, setQuery] = useState("");
  const serverNames = useMemo(() => connectorServerNames(row), [row]);
  const { state, retry } = useConnectorTools({
    serverId,
    connectorId: definition.id,
    epoch: String(account.connectedAt ?? ""),
    enabled: account.state === "connected",
  });
  const perms = useConnectorToolPermissions({
    serverId,
    serverNames,
    enabled: account.state === "connected",
  });
  const tools = state.kind === "ready" ? state.tools : null;
  const denied = useMemo(
    () => (tools ? deniedToolsForConnector(perms.rules, serverNames, tools) : new Set<string>()),
    [perms.rules, serverNames, tools],
  );
  const shown = useMemo(() => (tools ? filterConnectorTools(tools, query) : []), [tools, query]);
  const writable = perms.supported && perms.fileState !== "unreadable";
  const name = definition.name;

  return (
    <View style={styles.block} testID={`connector-tools-${definition.id}`}>
      <Text style={styles.heading} accessibilityRole="header">
        {tx(t, "appToolsHeading", { name })}
      </Text>
      <Text style={styles.muted}>
        {tx(t, writable ? "toolPermissionsExplain" : "toolsListOnly", { name })}
      </Text>
      {perms.fileState === "unreadable" ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, "toolPermissionsUnreadable")}
        </Text>
      ) : null}
      {state.kind === "offline" ? (
        <Text style={styles.muted}>{tx(t, "toolsOffline", { computer: computerName })}</Text>
      ) : null}
      {state.kind === "olderHost" ? (
        <Text style={styles.muted}>{tx(t, "toolsOlderHost", { computer: computerName })}</Text>
      ) : null}
      {state.kind === "denied" ? <Text style={styles.muted}>{tx(t, "denied")}</Text> : null}
      {state.kind === "loading" ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {tx(t, "toolsLoading", { name })}
        </Text>
      ) : null}
      {state.kind === "error" ? (
        <View style={styles.row}>
          <Text accessibilityRole="alert" style={styles.error}>
            {tx(t, "toolsError", { code: state.code })}
          </Text>
          <Button size="sm" variant="outline" onPress={retry}>
            {tx(t, "retry")}
          </Button>
        </View>
      ) : null}
      {tools && tools.length === 0 ? (
        <Text style={styles.muted}>{tx(t, "toolsEmpty", { name })}</Text>
      ) : null}
      {tools && tools.length > 0 ? (
        <>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={tx(t, "toolsSearch")}
            clearAccessibilityLabel={tx(t, "toolsSearchClear")}
            fullWidth
            testID="connector-tools-search"
          />
          {shown.length === 0 ? (
            <Text style={styles.muted}>{tx(t, "toolsNoMatch")}</Text>
          ) : (
            <View style={styles.list}>
              {shown.map((tool) => (
                <ToolRow
                  key={tool.name}
                  tool={tool}
                  category={classifyConnectorTool(tool)}
                  enabled={writable ? !denied.has(tool.name) : undefined}
                  disabled={perms.pending}
                  onToggle={writable ? perms.setToolEnabled : undefined}
                />
              ))}
            </View>
          )}
          {state.kind === "ready" && state.partial ? (
            <Text style={styles.muted}>{tx(t, "toolsPartial", { count: tools.length })}</Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** One tool: a readable name, its real name when that differs, category badge, description and optional deny toggle. */
export function ToolRow({
  tool,
  category,
  enabled,
  disabled = false,
  onToggle,
}: {
  tool: ConnectorToolSummary;
  category?: ToolPermissionCategory;
  enabled?: boolean;
  disabled?: boolean;
  onToggle?(toolName: string, nextEnabled: boolean): void;
}) {
  const { t } = useTranslation();
  const label = tool.title ?? readableToolName(tool.name);
  const badge = category ? CATEGORY_BADGE[category] : null;
  const handleToggle = useCallback(
    (next: boolean) => onToggle?.(tool.name, next),
    [onToggle, tool.name],
  );
  return (
    <View style={styles.toolRow} testID={`connector-tool-${tool.name}`}>
      <View style={styles.tool}>
        <View style={styles.toolHeader}>
          <Text style={styles.toolName}>{label}</Text>
          {badge ? <StatusBadge label={tx(t, badge.key)} variant={badge.variant} /> : null}
        </View>
        {label !== tool.name ? <Text style={styles.toolId}>{tool.name}</Text> : null}
        {tool.description ? <Text style={styles.muted}>{tool.description}</Text> : null}
      </View>
      {onToggle && enabled !== undefined ? (
        <Switch
          value={enabled}
          onValueChange={handleToggle}
          disabled={disabled}
          accessibilityLabel={label}
          testID={`connector-tool-switch-${tool.name}`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { gap: theme.spacing[3] },
  list: { gap: theme.spacing[3] },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  toolRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  tool: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  toolHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  toolName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  toolId: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
