import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import { connectorText } from "./model";
import { publishedTools, type PublishedToolList } from "./published-tools";
import { readableToolName } from "./tool-list";

const COLLAPSED_COUNT = 6;

/** A readable name with the real one beside it, and one line about the tool. */
function ToolName({ tool }: { tool: ConnectorToolSummary }) {
  const label = tool.title ?? readableToolName(tool.name);
  return (
    <View testID={`tool-name-${tool.name}`}>
      <Text style={styles.name}>
        {label}
        {label !== tool.name ? <Text style={styles.muted}>{`  ${tool.name}`}</Text> : null}
      </Text>
      {tool.description ? (
        <Text style={styles.muted} numberOfLines={1}>
          {tool.description}
        </Text>
      ) : null}
    </View>
  );
}

/** Names with one line about each; a long list stays folded until asked for. */
export function ToolNameList({ tools }: { tools: readonly ConnectorToolSummary[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const folds = tools.length > COLLAPSED_COUNT;
  const shown = folds && !expanded ? tools.slice(0, COLLAPSED_COUNT) : tools;
  return (
    <View style={styles.list}>
      {shown.map((tool) => (
        <ToolName key={tool.name} tool={tool} />
      ))}
      {folds ? (
        <View style={styles.action}>
          <Button
            size="sm"
            variant="ghost"
            onPress={toggle}
            accessibilityState={accessibilityState}
            testID="tool-names-toggle"
          >
            {expanded
              ? connectorText(t, "toolsShowFewer")
              : connectorText(t, "showAll", { count: tools.length })}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function sourceNote(input: {
  live: boolean;
  published: PublishedToolList | null;
}): "toolsSourceLive" | "toolsSourceServer" | "toolsSourceCode" | "toolsSourceDocs" | null {
  if (input.live) return "toolsSourceLive";
  if (!input.published) return null;
  if (input.published.live) return "toolsSourceServer";
  return input.published.code ? "toolsSourceCode" : "toolsSourceDocs";
}

/**
 * What an app's own server offers agents: the connected server's list when there is one,
 * otherwise the names read from the vendor, and otherwise a line saying none were found.
 */
export function AppToolNames({
  connectorId,
  name,
  liveTools,
}: {
  connectorId: string;
  name: string;
  /** The connected server's own list, once read. */
  liveTools?: readonly ConnectorToolSummary[] | null;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n?.language;
  const live = Boolean(liveTools && liveTools.length > 0);
  const published = useMemo(() => (live ? null : publishedTools(connectorId)), [live, connectorId]);
  const tools = live ? (liveTools ?? []) : (published?.tools ?? []);
  const note = sourceNote({ live, published });
  const date = useMemo(
    () => (published ? new Date(`${published.readOn}T12:00:00`).toLocaleDateString(language) : ""),
    [published, language],
  );
  const more = published ? published.total - published.tools.length : 0;
  return (
    <View style={styles.block} testID={`app-tool-names-${connectorId}`}>
      <Text style={styles.heading} accessibilityRole="header">
        {connectorText(t, "appToolsHeading", { name })}
      </Text>
      <Text style={styles.muted}>
        {note
          ? connectorText(t, note, { name, date })
          : connectorText(t, "toolsNotFound", { name })}
      </Text>
      {tools.length > 0 ? <ToolNameList tools={tools} /> : null}
      {more > 0 ? (
        <Text style={styles.muted}>
          {connectorText(t, "toolsMoreInDocs", { name, count: more })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { gap: theme.spacing[2] },
  list: { gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 18 },
  action: { alignItems: "flex-start" },
}));
