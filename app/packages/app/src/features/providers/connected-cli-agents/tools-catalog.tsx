/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Rows bind their own tool identity. */
import { useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { CliToolCommandSchema } from "@getpaseo/protocol/connected-cli-agents";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { TerminalProfileIcon } from "@/components/terminal-profile-icon";
import { getCliCommandIcon, getTerminalProfileIcon } from "@/features/providers/cli-icons";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { EditingTextInput } from "@/components/ui/text-input";
import { useHostFeature } from "@/runtime/host-features";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import { cliCommandKey, type ProjectCliTool } from "./catalog";
import type { CliToolDraft } from "./tool-form-model";
import { useCliToolLookup } from "./use-tool-lookup";
const selectedState = { selected: true } as const;
const unselectedState = { selected: false } as const;

export function CliToolsCatalog({
  serverId,
  tools,
  selectedKey,
  query,
  onSearch,
  onChoose,
  onAdd,
  hideActions = false,
}: {
  serverId: string;
  tools: ProjectCliTool[];
  selectedKey: string;
  query: string;
  onSearch: (value: string) => void;
  onChoose: (tool: ProjectCliTool) => void;
  onAdd?: (draft?: CliToolDraft) => void;
  /** The page already offers Find CLIs and Add on its profile header. */
  hideActions?: boolean;
}) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId, "cliToolDiscovery");
  const compact = useIsCompactFormFactor();
  const { state, find } = useCliToolLookup(serverId, supported);
  const [command, setCommand] = useState("");
  const [commandError, setCommandError] = useState(false);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visible = tools.filter(
    (tool) =>
      tool.name.toLocaleLowerCase().includes(normalizedQuery) || tool.key.includes(normalizedQuery),
  );
  const unadded = state.tools.filter(
    (tool) =>
      tool.status === "found" && !tools.some((saved) => saved.key === cliCommandKey(tool.command)),
  );
  return (
    <View style={styles.stack}>
      <View style={styles.toolbar}>
        <Text style={styles.label}>{t("settings.host.cliAgents.configuredTools")}</Text>
        <View style={styles.actions}>
          {supported && !hideActions ? (
            <Button
              size="sm"
              variant="outline"
              onPress={() => void find()}
              disabled={state.status === "pending"}
            >
              {t(
                state.status === "pending"
                  ? "settings.host.cliAgents.finding"
                  : "settings.host.cliAgents.findTools",
              )}
            </Button>
          ) : null}
          {onAdd && !hideActions ? (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => onAdd()}
              testID="cli-add-project-profile"
            >
              {t("settings.host.cliAgents.addProjectCli")}
            </Button>
          ) : null}
        </View>
      </View>
      <EditingTextInput
        initialValue={query}
        onChangeText={onSearch}
        placeholder={t("settings.host.cliAgents.searchTools")}
        accessibilityLabel={t("settings.host.cliAgents.searchTools")}
        style={styles.search}
      />
      {tools.length === 0 ? (
        <Text style={styles.muted}>{t("settings.host.cliAgents.noConfiguredTools")}</Text>
      ) : null}
      {tools.length > 0 && visible.length === 0 ? (
        <Text style={styles.muted}>{t("settings.host.cliAgents.noToolMatches")}</Text>
      ) : null}
      {visible.length ? (
        <View style={settingsStyles.card}>
          {visible.map((tool, index) => {
            const result = state.tools.find((item) => item.command === tool.profiles[0]?.command);
            return (
              <Pressable
                key={tool.key}
                accessibilityRole="radio"
                accessibilityState={selectedKey === tool.key ? selectedState : unselectedState}
                onPress={() => onChoose(tool)}
                style={[
                  styles.row,
                  index > 0 && settingsStyles.rowBorder,
                  selectedKey === tool.key && styles.selected,
                ]}
              >
                <View style={styles.rowHeading}>
                  <View style={styles.toolName}>
                    <TerminalProfileIcon
                      iconKey={getTerminalProfileIcon(tool.profiles[0])}
                      size={ICON_SIZE.md}
                    />
                    <Text style={styles.name}>{tool.name}</Text>
                  </View>
                  {result ? (
                    <StatusBadge
                      label={t(`settings.host.cliAgents.lookupStatus.${result.status}`)}
                    />
                  ) : null}
                </View>
                <Text style={styles.command}>{tool.profiles[0]?.command}</Text>
                {tool.lastConnectedAt ? (
                  <Text style={styles.muted}>
                    {t("settings.host.cliAgents.lastConnected", {
                      time: new Date(tool.lastConnectedAt).toLocaleString(),
                    })}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {!supported && !hideActions ? (
        <Text style={styles.muted}>{t("settings.host.cliAgents.findUnsupported")}</Text>
      ) : null}
      {state.status === "failed" ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("settings.host.cliAgents.findFailed")}
        </Text>
      ) : null}
      {state.status === "complete" ? (
        <View style={styles.stack} testID="cli-tool-results">
          <Text style={styles.label}>{t("settings.host.cliAgents.foundTools")}</Text>
          <Text style={styles.muted}>{t("settings.host.cliAgents.findScope")}</Text>
          {unadded.length ? (
            <View style={settingsStyles.card}>
              {unadded.map((tool, index) => (
                <View
                  key={tool.command}
                  style={[styles.foundRow, index > 0 && settingsStyles.rowBorder]}
                >
                  <View style={styles.rowText}>
                    <View style={styles.toolName}>
                      <TerminalProfileIcon
                        iconKey={getCliCommandIcon(tool.command)}
                        size={ICON_SIZE.md}
                      />
                      <Text style={styles.name}>{tool.name}</Text>
                    </View>
                    <Text style={styles.command}>{tool.command}</Text>
                  </View>
                  {onAdd ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => onAdd({ name: tool.name, command: tool.command })}
                      accessibilityLabel={t("settings.host.cliAgents.addNamedCli", {
                        name: tool.name,
                      })}
                    >
                      {t("settings.host.cliAgents.addFound")}
                    </Button>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.muted}>{t("settings.host.cliAgents.noneFound")}</Text>
          )}
          {state.tools.some((tool) => tool.status === "unknown") ? (
            <Text style={styles.muted}>{t("settings.host.cliAgents.findPartial")}</Text>
          ) : null}
        </View>
      ) : null}
      {supported && state.status !== "idle" ? (
        <View style={styles.stack}>
          <Field
            label={t("settings.host.cliAgents.findCommand")}
            error={commandError ? t("settings.host.cliAgents.commandRequired") : null}
          >
            <FormTextInput
              size={compact ? "md" : "sm"}
              initialValue={command}
              onChangeText={(value) => {
                setCommand(value);
                setCommandError(false);
              }}
              accessibilityLabel={t("settings.host.cliAgents.findCommand")}
              placeholder="codex"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={512}
            />
          </Field>
          <View style={styles.actions}>
            <Button
              size="sm"
              variant="outline"
              disabled={state.status === "pending"}
              onPress={() => {
                const value = CliToolCommandSchema.safeParse(command);
                setCommandError(!value.success);
                if (value.success) void find(value.data);
              }}
            >
              {t("settings.host.cliAgents.checkCommand")}
            </Button>
          </View>
          {state.status === "complete" && state.tools.length === 1 ? (
            <Text style={styles.muted}>
              {t(`settings.host.cliAgents.lookupStatus.${state.tools[0].status}`)} ·{" "}
              {state.tools[0].command}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  row: { padding: theme.spacing[3], gap: theme.spacing[1] },
  selected: { backgroundColor: theme.colors.interactionHighlight },
  rowHeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  foundRow: {
    padding: theme.spacing[3],
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  rowText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  toolName: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
    flexShrink: 1,
  },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  command: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  search: {
    minHeight: 44,
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
  },
}));
