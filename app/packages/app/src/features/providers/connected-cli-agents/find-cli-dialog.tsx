import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { DEFAULT_TERMINAL_PROFILES } from "@getpaseo/protocol/terminal-profiles";
import type { FoundCliTool } from "@getpaseo/protocol/connected-cli-agents";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { TerminalProfileIcon } from "@/components/terminal-profile-icon";
import { getCliCommandIcon } from "@/features/providers/cli-icons";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import { cliCommandKey } from "./catalog";
import type { CliToolDraft } from "./tool-form-model";
import { useCliToolLookup } from "./use-tool-lookup";

export type FindCliViewState =
  | "offline"
  | "unsupported"
  | "idle"
  | "loading"
  | "failed"
  | "empty"
  | "results";

/** Distinct states keep "nothing found" from looking like an unsupported or failed lookup. */
export function findCliViewState(input: {
  online: boolean;
  supported: boolean;
  status: "idle" | "pending" | "complete" | "failed";
  unaddedCount: number;
}): FindCliViewState {
  if (!input.online) return "offline";
  if (!input.supported) return "unsupported";
  if (input.status === "pending") return "loading";
  if (input.status === "failed") return "failed";
  if (input.status === "complete") return input.unaddedCount > 0 ? "results" : "empty";
  return "idle";
}

function FoundCliRow({
  tool,
  first,
  onAdd,
}: {
  tool: FoundCliTool;
  first: boolean;
  onAdd: (draft: CliToolDraft) => void;
}) {
  const { t } = useTranslation();
  const add = useCallback(
    () => onAdd({ name: tool.name, command: tool.command }),
    [onAdd, tool.command, tool.name],
  );
  return (
    <View style={[styles.row, !first && settingsStyles.rowBorder]}>
      <View style={styles.rowText}>
        <View style={styles.toolName}>
          <TerminalProfileIcon iconKey={getCliCommandIcon(tool.command)} size={ICON_SIZE.md} />
          <Text style={styles.name}>{tool.name}</Text>
        </View>
        <Text style={styles.muted}>{tool.command}</Text>
      </View>
      <Button
        size="sm"
        variant="outline"
        onPress={add}
        accessibilityLabel={t("settings.host.cliAgents.addNamedCli", { name: tool.name })}
      >
        {t("settings.host.cliAgents.addFound")}
      </Button>
    </View>
  );
}

/**
 * Find CLI: lists CLIs the host's existing discovery found and lets the person add one
 * through the caller's existing add-profile flow. Nothing is added automatically.
 */
export function FindCliButton({
  serverId,
  onAdd,
}: {
  serverId: string;
  onAdd: (draft: CliToolDraft) => void;
}) {
  const { t } = useTranslation();
  const online = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "cliToolDiscovery");
  const { config } = useDaemonConfig(serverId);
  const { state, find } = useCliToolLookup(serverId, supported);
  const [open, setOpen] = useState(false);
  const profiles = useMemo(() => config?.terminalProfiles ?? DEFAULT_TERMINAL_PROFILES, [config]);
  const savedKeys = useMemo(
    () => new Set(profiles.map((profile) => cliCommandKey(profile.command))),
    [profiles],
  );
  const unadded: FoundCliTool[] = state.tools.filter(
    (tool) => tool.status === "found" && !savedKeys.has(cliCommandKey(tool.command)),
  );
  const view = findCliViewState({
    online,
    supported,
    status: state.status,
    unaddedCount: unadded.length,
  });

  const openDialog = useCallback(() => {
    setOpen(true);
    void find();
  }, [find]);
  const closeDialog = useCallback(() => {
    setOpen(false);
  }, []);
  const add = useCallback(
    (draft: CliToolDraft) => {
      setOpen(false);
      onAdd(draft);
    },
    [onAdd],
  );
  const retry = useCallback(() => void find(), [find]);

  const header = useMemo(() => ({ title: t("settings.host.cliAgents.findTools") }), [t]);

  return (
    <>
      <Button size="sm" variant="secondary" onPress={openDialog} testID="find-cli-button">
        {t("settings.host.cliAgents.findTools")}
      </Button>
      {open ? (
        <AdaptiveModalSheet
          webOverlay
          visible
          onClose={closeDialog}
          header={header}
          desktopMaxWidth={560}
          testID="find-cli-dialog"
        >
          <View style={styles.body}>
            {view === "offline" ? (
              <Text style={styles.muted} testID="find-cli-offline">
                {t("settings.host.cliAgents.offline")}
              </Text>
            ) : null}
            {view === "unsupported" ? (
              <Text style={styles.muted} testID="find-cli-unsupported">
                {t("settings.host.cliAgents.findUnsupported")}
              </Text>
            ) : null}
            {view === "loading" ? (
              <View style={styles.loading} testID="find-cli-loading">
                <Text style={styles.muted}>{t("settings.host.cliAgents.finding")}</Text>
              </View>
            ) : null}
            {view === "failed" ? (
              <View style={styles.body} testID="find-cli-failed">
                <Text accessibilityRole="alert" style={styles.error}>
                  {t("settings.host.cliAgents.findFailed")}
                </Text>
                <View style={styles.actions}>
                  <Button size="sm" variant="outline" onPress={retry}>
                    {t("settings.host.cliAgents.findTools")}
                  </Button>
                </View>
              </View>
            ) : null}
            {view === "empty" ? (
              <Text style={styles.muted} testID="find-cli-empty">
                {t("settings.host.cliAgents.noneFound")}
              </Text>
            ) : null}
            {view === "results" ? (
              <View style={styles.body} testID="find-cli-results">
                <Text style={styles.muted}>{t("settings.host.cliAgents.findScope")}</Text>
                <View style={settingsStyles.card}>
                  {unadded.map((tool, index) => (
                    <FoundCliRow key={tool.command} tool={tool} first={index === 0} onAdd={add} />
                  ))}
                </View>
                {state.tools.some((tool) => tool.status === "unknown") ? (
                  <Text style={styles.muted}>{t("settings.host.cliAgents.findPartial")}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  loading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
  row: {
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
  },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
