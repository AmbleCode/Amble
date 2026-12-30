import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import Layers from "lucide-react-native/icons/layers";
import { ServiceBrandMark } from "@/components/icons/service-brand-marks";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/settings";
import { SettingsRowMark } from "@/components/settings/service-row";
import { StatusBadge } from "@/components/ui/status-badge";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Theme } from "@/styles/theme";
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

const ThemedHelp = withUnistyles(CircleHelp);
const ThemedLayers = withUnistyles(Layers);
const ThemedServiceBrandMark = withUnistyles(ServiceBrandMark);
const helpProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
});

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
  embedded,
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
  const guideLabel = t(
    connection.id === "figma" ? "taskConnections.eligibility" : "taskConnections.guide",
  );
  const rowStyle = useMemo(() => [styles.row, embedded && styles.withCornerGuide], [embedded]);
  return (
    <View style={rowStyle} testID={`task-connection-${connection.id}`}>
      {embedded ? (
        <SettingsRowMark>
          {connection.id === "figma" ? (
            <ThemedLayers uniProps={helpProps} />
          ) : (
            <ThemedServiceBrandMark providerId={connection.id} uniProps={helpProps} />
          )}
        </SettingsRowMark>
      ) : null}
      <View style={styles.content}>
        <View style={styles.nameLine}>
          <Text style={styles.name}>{connection.name}</Text>
          {embedded && existing ? <StatusBadge label={t("connectionLists.configured")} /> : null}
        </View>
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
        {embedded ? null : (
          <Button
            variant="ghost"
            size={size}
            onPress={openGuide}
            testID={`task-connection-docs-${connection.id}`}
          >
            {guideLabel}
          </Button>
        )}
      </View>
      {embedded ? (
        <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
          <TooltipTrigger asChild>
            <Pressable
              onPress={openGuide}
              accessibilityRole="button"
              accessibilityLabel={`${guideLabel}: ${connection.name}`}
              testID={`task-connection-docs-${connection.id}`}
              style={styles.guide}
            >
              <ThemedHelp uniProps={helpProps} />
            </Pressable>
          </TooltipTrigger>
          <TooltipContent side="top">
            <Text style={styles.tooltip}>{guideLabel}</Text>
          </TooltipContent>
        </Tooltip>
      ) : null}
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
  guide: {
    position: "absolute",
    top: theme.spacing[1],
    right: theme.spacing[1],
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  row: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  withCornerGuide: { paddingRight: theme.spacing[4] + 40 },
  nameLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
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
