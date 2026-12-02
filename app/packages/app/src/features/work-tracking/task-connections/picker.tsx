import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/settings";
import { useIsCompactFormFactor } from "@/constants/layout";
import { matchesCatalogSearch } from "@/features/mcp/tools-catalog";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import type { McpSheetTarget } from "@/features/mcp/mcp-servers";
import {
  taskConnectionCatalog,
  taskConnectionTarget,
  resolveTaskConnection,
  type TaskConnection,
} from "./catalog";

export type TaskConnectionsState =
  | { kind: "loading" | "offline" | "olderHost" | "denied" | "error" }
  | { kind: "ready"; servers: readonly McpServerSummary[] };
export interface TaskConnectionsPickerProps {
  computerName: string;
  state: TaskConnectionsState;
  onConfigure(target: McpSheetTarget): void;
  onOpenTools?(): void;
  onOpenDocumentation(url: string): void;
  /** Opens Connections, which lets agents read the same service through connections_read. */
  onOpenConnections?(): void;
  /** The caller already owns the heading, search and navigation. */
  embedded?: boolean;
  query?: string;
}

export function TaskConnectionsPicker(props: TaskConnectionsPickerProps) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const connections = taskConnectionCatalog.filter((connection) =>
    matchesCatalogSearch(props.query ?? "", [
      connection.name,
      t(`taskConnections.descriptions.${connection.id}`),
      t(`taskConnections.requirements.${connection.id}`),
    ]),
  );
  return (
    <View style={styles.container} testID="task-connections">
      {!props.embedded ? (
        <>
          <Text style={styles.title}>{t("taskConnections.title")}</Text>
          <Text style={styles.body}>
            {t("taskConnections.scope", { computer: props.computerName })}
          </Text>
        </>
      ) : null}
      {props.state.kind !== "ready" ? (
        <Text style={styles.body}>{t(`taskConnections.states.${props.state.kind}`)}</Text>
      ) : null}
      {props.state.kind === "ready" && connections.length > 0 ? (
        <SettingsCard>
          {connections.map((connection) => (
            <ConnectionRow
              key={connection.id}
              connection={connection}
              {...props}
              servers={props.state.kind === "ready" ? props.state.servers : []}
            />
          ))}
        </SettingsCard>
      ) : null}
      {props.onOpenTools ? (
        <Button
          variant="ghost"
          size={size}
          onPress={props.onOpenTools}
          testID="task-connections-all"
        >
          {t("taskConnections.allTools")}
        </Button>
      ) : null}
    </View>
  );
}

function ConnectionRow({
  connection,
  servers,
  onConfigure,
  onOpenDocumentation,
  onOpenConnections,
}: TaskConnectionsPickerProps & {
  connection: TaskConnection;
  servers: readonly McpServerSummary[];
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const existing = useMemo(() => resolveTaskConnection(connection, servers), [connection, servers]);
  const target = useMemo(() => taskConnectionTarget(connection, servers), [connection, servers]);
  const configure = useCallback(() => {
    if (target) onConfigure(target);
  }, [target, onConfigure]);
  const openGuide = useCallback(
    () => onOpenDocumentation(connection.documentationUrl),
    [connection.documentationUrl, onOpenDocumentation],
  );
  return (
    <View style={styles.row} testID={`task-connection-${connection.id}`}>
      <View style={styles.content}>
        <Text style={styles.name}>{connection.name}</Text>
        <Text style={styles.body}>{t(`taskConnections.descriptions.${connection.id}`)}</Text>
        <Text style={styles.body}>
          {t(
            existing
              ? "taskConnections.configured"
              : `taskConnections.requirements.${connection.id}`,
          )}
        </Text>
        {existing && connection.id === "figma" ? (
          <Text style={styles.body}>{t("taskConnections.requirements.figma")}</Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        {target ? (
          <Button
            variant="outline"
            size={size}
            onPress={configure}
            testID={`task-connection-configure-${connection.id}`}
          >
            {t(existing ? "taskConnections.review" : "taskConnections.setUp")}
          </Button>
        ) : null}
        {onOpenConnections ? (
          <Button
            variant="outline"
            size={size}
            onPress={onOpenConnections}
            testID={`task-connection-use-connections-${connection.id}`}
          >
            {t("taskConnections.useConnections", { defaultValue: "Use Connections" })}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size={size}
          onPress={openGuide}
          testID={`task-connection-docs-${connection.id}`}
        >
          {t(connection.id === "figma" ? "taskConnections.eligibility" : "taskConnections.guide")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  row: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  content: { gap: theme.spacing[1], flexGrow: 1, flexShrink: 1, flexBasis: 240, minWidth: 0 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
    maxWidth: "100%",
    flexShrink: 1,
  },
}));
