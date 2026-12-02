import { useCallback, useEffect, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { isStudioTab, presentStudioFullScreen } from "../presentation";
import { usePreviewSetController } from "../targets/controller";
import { listLocalAppChoices, type LocalAppChoice } from "./model";

export { listLocalAppChoices, type LocalAppChoice } from "./model";

const STATUS_KEYS = {
  unavailable: "localApps.status.unavailable",
  stopped: "localApps.status.stopped",
  running: "localApps.status.running",
  ready: "localApps.status.ready",
  checking: "localApps.status.checking",
  "not-ready": "localApps.status.notReady",
  private: "localApps.status.private",
} as const satisfies Record<LocalAppChoice["status"], string>;

/** Studio tabs for configured targets, by the `set:target` id the preview owner stores. */
function studioTabsByTarget(
  layout:
    | ReturnType<typeof useWorkspaceLayoutStore.getState>["layoutByWorkspace"][string]
    | undefined,
) {
  const tabs = new Map<string, string>();
  if (!layout) return tabs;
  for (const tab of collectAllTabs(layout.root)) {
    if (!isStudioTab(tab)) continue;
    const state = tab.state as Record<string, unknown> | null | undefined;
    if (typeof state?.previewTargetId === "string" && !tabs.has(state.previewTargetId))
      tabs.set(state.previewTargetId, tab.tabId);
  }
  return tabs;
}

/**
 * This Electron host's apps for one workspace, from the existing preview owner.
 * A selected app is its existing Studio tab, shown full screen by the Studio
 * presentation owner with the same tab, browser and guest; leaving full screen
 * returns here. That happens after the person opens or starts one exact target,
 * or on entry when exactly one eligible configured app already has an open Studio
 * tab. Otherwise this lists the apps. Nothing starts without a click, and nothing
 * here captures the screen, enumerates stream sources or touches OS input.
 */
export function LocalAppChooser({
  serverId,
  workspaceId,
  returnTabId,
  autoPresent,
  onAutoPresented,
  onShowDesktop,
}: {
  serverId: string;
  workspaceId: string;
  /** This view's tab, focused again when the person leaves the full-screen app. */
  returnTabId: string | null;
  /** Whether an already open eligible app may be shown on entry; once per entry. */
  autoPresent: boolean;
  onAutoPresented(): void;
  /** The explicit secondary path to the desktop and saved-app stream chooser. */
  onShowDesktop(): void;
}) {
  const { t } = useTranslation();
  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  // The exact `set:target` the person opened; presented once the owner has its tab.
  const pending = useRef<string | null>(null);
  const presentTarget = useCallback(
    (targetKey: string) => {
      if (!workspaceKey) return false;
      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
      const studioTabId = studioTabsByTarget(layout).get(targetKey);
      return studioTabId
        ? presentStudioFullScreen({ workspaceKey, studioTabId, returnTabId })
        : false;
    },
    [workspaceKey, returnTabId],
  );
  const onSelected = useCallback(() => {
    const targetKey = pending.current;
    pending.current = null;
    if (targetKey) presentTarget(targetKey);
  }, [presentTarget]);
  const controller = usePreviewSetController({
    serverId,
    workspaceId,
    active: true,
    onSelected,
  });
  const layout = useWorkspaceLayoutStore((state) =>
    workspaceKey ? state.layoutByWorkspace[workspaceKey] : undefined,
  );
  const studioTabs = useMemo(() => studioTabsByTarget(layout), [layout]);
  const openTargetIds = useMemo(() => new Set(studioTabs.keys()), [studioTabs]);
  const choices = useMemo(
    () =>
      listLocalAppChoices({
        sets: controller.sets,
        scripts: controller.workspace?.scripts ?? [],
        openTargetIds,
        canLaunchDesktop: controller.canLaunchDesktop,
      }),
    [controller.sets, controller.workspace?.scripts, openTargetIds, controller.canLaunchDesktop],
  );
  const { selectConfiguredTarget, commands } = controller;
  const runChoice = useCallback(
    (choice: LocalAppChoice) => {
      // A desktop command opens its own window; only a web app has a Studio tab.
      pending.current = choice.runtime === "browser" ? choice.key : null;
      selectConfiguredTarget(choice.setId, choice.targetId);
    },
    [selectConfiguredTarget],
  );
  const setUpCommands = useCallback(() => {
    pending.current = null;
    commands();
  }, [commands]);
  const known = Boolean(controller.workspace);
  useEffect(() => {
    if (!autoPresent || !known) return;
    onAutoPresented();
    // Reuse only an unambiguous selection: one open Studio tab for an app that can open.
    const open = choices.filter(
      (choice) => choice.open && choice.action === "open" && choice.runtime === "browser",
    );
    if (open.length === 1) presentTarget(open[0].key);
  }, [autoPresent, known, choices, onAutoPresented, presentTarget]);
  const projectName =
    controller.workspace?.projectCustomName ||
    controller.workspace?.projectDisplayName ||
    controller.workspace?.name;
  const busy = controller.status.length > 0;

  return (
    <View style={styles.screen} testID="local-app-view">
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t("workspaceChrome.workspace.tabs.fallback.remoteDesktop")}
        </Text>
        {projectName ? (
          <Text style={styles.subtitle} numberOfLines={2}>
            {projectName}
          </Text>
        ) : null}
      </View>
      <LocalAppBody
        available={Boolean(controller.workspace)}
        choices={choices}
        busy={busy}
        onRun={runChoice}
        onSetUp={setUpCommands}
      />
      {controller.status ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {controller.status}
        </Text>
      ) : null}
      {controller.error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {controller.error}
        </Text>
      ) : null}
      {choices.some((choice) => choice.runtime === "desktop") ? (
        <Text style={styles.note}>{t("localApps.nativeNote")}</Text>
      ) : null}
      <View style={styles.secondary}>
        <Button size="sm" variant="ghost" onPress={onShowDesktop}>
          {t("localApps.showDesktop")}
        </Button>
      </View>
    </View>
  );
}

function LocalAppBody({
  available,
  choices,
  busy,
  onRun,
  onSetUp,
}: {
  available: boolean;
  choices: LocalAppChoice[];
  busy: boolean;
  onRun(choice: LocalAppChoice): void;
  onSetUp(): void;
}) {
  const { t } = useTranslation();
  if (!available)
    return (
      <Text style={styles.message} accessibilityRole="alert">
        {t("localApps.unavailableProject")}
      </Text>
    );
  if (choices.length === 0)
    return (
      <View style={styles.empty}>
        <Text style={styles.message}>{t("localApps.empty")}</Text>
        <Button size="sm" variant="outline" onPress={onSetUp}>
          {t("localApps.setUp")}
        </Button>
      </View>
    );
  return (
    <View style={styles.list} accessibilityRole="list">
      {choices.map((choice) => (
        <LocalAppRow key={choice.key} choice={choice} disabled={busy} onRun={onRun} />
      ))}
    </View>
  );
}

function LocalAppRow({
  choice,
  disabled,
  onRun,
}: {
  choice: LocalAppChoice;
  disabled: boolean;
  onRun(choice: LocalAppChoice): void;
}) {
  const { t } = useTranslation();
  const run = useCallback(() => onRun(choice), [choice, onRun]);
  const meta = [choice.setName, t(STATUS_KEYS[choice.status])];
  if (choice.open) meta.push(t("localApps.openInStudio"));
  const label = t(choice.action === "start" ? "localApps.start" : "localApps.open");
  return (
    <View style={styles.row} accessibilityRole="none" testID={`local-app-${choice.key}`}>
      <View style={styles.rowText}>
        {/* Long names wrap in full: a clipped name could hide which app this is. */}
        <Text style={styles.rowName}>{choice.name}</Text>
        <Text style={styles.rowMeta}>{meta.filter(Boolean).join(" · ")}</Text>
      </View>
      {choice.action === "none" ? null : (
        <Button
          size="sm"
          variant={choice.action === "open" ? "default" : "outline"}
          disabled={disabled}
          onPress={run}
          accessibilityLabel={t("localApps.actionFor", { action: label, name: choice.name })}
        >
          {label}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    gap: theme.spacing[4],
    padding: theme.spacing[4],
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  header: { gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  list: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowText: { flex: 1, minWidth: 160, gap: theme.spacing[1] },
  rowName: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  rowMeta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  empty: { gap: theme.spacing[3], alignItems: "flex-start" },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  secondary: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
