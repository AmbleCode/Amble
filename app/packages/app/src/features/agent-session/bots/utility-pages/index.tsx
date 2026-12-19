import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import type { DotsWorkspaceActions } from "../dot-home";
import type { DotsData } from "../model";
import { BotsSettingsContent } from "../song-settings";
import { resolveBotsSettingsServerId } from "../computer/resolve-computer";
import { BotsActivityPage, type BotsScheduleLoader } from "./activity-page";
import { BotsMemoriesPage, type BotsMemoryLoader } from "./memories-page";
import type { BotsPersonFactsPort } from "../person-memory/panel";

export type BotsUtilityKind = "activity" | "memories" | "settings";

export interface BotsUtilityPageProps {
  kind: BotsUtilityKind;
  data: DotsData;
  actions: DotsWorkspaceActions;
  active: boolean;
  back(): void;
  openBot(dotId: string): void;
  restoreBot(dotId: string): void;
  openMemories(dotId: string): void;
  openConnections?(): void;
  clearChatLinks?(): void;
  loadSchedules?: BotsScheduleLoader;
  loadMemories?: BotsMemoryLoader;
  personFacts?: BotsPersonFactsPort;
}

/**
 * The pages behind the sidebar footer: Scheduled & activity, Memories & research and Bots
 * settings. Each opens as a popup over the work (a bottom sheet on compact screens), so the bot or
 * project underneath keeps its place and closing returns straight to it.
 */
export function BotsUtilityPage({
  kind,
  data,
  actions,
  active,
  back,
  openBot,
  restoreBot,
  openMemories,
  openConnections,
  clearChatLinks,
  loadSchedules,
  loadMemories,
  personFacts,
}: BotsUtilityPageProps) {
  const { t } = useTranslation();
  const titles = useMemo(
    () => ({
      activity: t("Scheduled & activity"),
      memories: t("Memories & research"),
      settings: t("Bots settings"),
    }),
    [t],
  );
  const header = useMemo(() => ({ title: titles[kind] }), [titles, kind]);
  // A Bot panel or a computer's settings page opens underneath this popup, so the popup closes
  // first; left open, the press looks like it did nothing.
  const openBotMemories = useCallback(
    (dotId: string) => {
      back();
      openMemories(dotId);
    },
    [back, openMemories],
  );
  // Opening a Bot (or closing to its page) must not leave this popup in front of the Bot.
  const openBotAndClose = useCallback(
    (dotId: string) => {
      back();
      openBot(dotId);
    },
    [back, openBot],
  );
  const chooseConnections = useMemo(
    () =>
      openConnections &&
      (() => {
        back();
        openConnections();
      }),
    [back, openConnections],
  );
  const manageServerId = useMemo(
    () => resolveBotsSettingsServerId(data, actions.profileHostId, actions.hosts),
    [actions.hosts, actions.profileHostId, data],
  );
  const manageConnections = useMemo(
    () =>
      actions.computerConnections &&
      (() => {
        back();
        actions.computerConnections?.(manageServerId ?? undefined);
      }),
    [back, actions, manageServerId],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={back}
      header={header}
      desktopMaxWidth={640}
      desktopHeight="85%"
      snapPoints={SNAP_POINTS}
      testID={`song-utility-${kind}`}
    >
      <View style={styles.column}>
        {kind === "activity" && (
          <BotsActivityPage
            data={data}
            active={active}
            openBot={openBotAndClose}
            loadSchedules={loadSchedules}
          />
        )}
        {kind === "memories" && (
          <BotsMemoriesPage
            data={data}
            active={active}
            restoreBot={restoreBot}
            openMemories={openBotMemories}
            loadMemories={loadMemories}
            personFacts={personFacts}
          />
        )}
        {kind === "settings" && (
          <BotsSettingsContent
            data={data}
            actions={actions}
            active={active}
            onOpenConnections={chooseConnections}
            onManageConnections={manageConnections}
            onClearChatLinks={clearChatLinks}
          />
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

const SNAP_POINTS = ["85%"];

const styles = StyleSheet.create((theme) => ({
  // One centered column so every popup's content shares the same left and right edges.
  column: { width: "100%", alignSelf: "center", gap: theme.spacing[4] },
}));
