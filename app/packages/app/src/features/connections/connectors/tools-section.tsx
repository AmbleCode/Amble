import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow, ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { connectorText } from "./model";
import { filterConnectorTools, readableToolName } from "./tool-list";
import { useConnectorTools } from "./use-connector-tools";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

/**
 * The tools a connected app's server reports (ADR-0334). Listing only: nothing here calls a tool
 * or changes what an agent may run.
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
  const { state, retry } = useConnectorTools({
    serverId,
    connectorId: definition.id,
    epoch: String(account.connectedAt ?? ""),
    enabled: account.state === "connected",
  });
  const tools = state.kind === "ready" ? state.tools : null;
  const shown = useMemo(() => (tools ? filterConnectorTools(tools, query) : []), [tools, query]);
  const name = definition.name;

  return (
    <View style={styles.block} testID={`connector-tools-${definition.id}`}>
      <Text style={styles.heading} accessibilityRole="header">
        {tx(t, "appToolsHeading", { name })}
      </Text>
      <Text style={styles.muted}>{tx(t, "toolsListOnly", { name })}</Text>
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
                <ToolRow key={tool.name} tool={tool} />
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

/** One tool: a readable name, its real name when that differs, and its own description. */
export function ToolRow({ tool }: { tool: ConnectorToolSummary }) {
  const label = tool.title ?? readableToolName(tool.name);
  return (
    <View style={styles.tool} testID={`connector-tool-${tool.name}`}>
      <Text style={styles.toolName}>{label}</Text>
      {label !== tool.name ? <Text style={styles.toolId}>{tool.name}</Text> : null}
      {tool.description ? <Text style={styles.muted}>{tool.description}</Text> : null}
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
  tool: { gap: theme.spacing[1] },
  toolName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  toolId: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
