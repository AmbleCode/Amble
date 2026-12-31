// The Bot selector of Bots: v0.2.4's "Messages" list and icon foot (`../navigation.tsx`),
// beside the chat. Each Bot row also carries what the frame knows about it (status,
// role, paused schedule, and on highlight next run and cost) and its menu, through the tile details `bot-tiles.tsx`
// provides. Nothing here changes what a Bot may do.
import { useFetchQuery } from "@/data/query";
import { useCallback, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { setMessageOrder } from "../actions";
import type { BoardListing } from "../board-list";
import { useGroupPicker } from "../bots-overview/use-group-picker";
import { dotsRepository as repository } from "../device-store";
import { Notice } from "../kit/components";
import { router } from "../kit/compat/expo-router";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import type { DotsData } from "../model";
import { DotsNavigation, type BotsNavigationTools } from "../navigation";
import { queries } from "../seams/queries";
import { standaloneBots } from "../project-board/model";
import { useNeedsYouCount } from "./answer-in-chat";
import { HiddenBots, useHiddenBots } from "./hidden-bots";
import { BotsRosterConnectionNotice } from "./roster-notice";
import { useStartGroupChat } from "./use-start-group";

/** The width the v0.2.4 selector has beside the work. */
export const SELECTOR_WIDTH = 260;

export interface BotsSelectorProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading: boolean;
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  selectedDotId: string | null;
  notify(message: string): void;
  /** Shown above the footer. */
  hostNotice?: ReactNode;
  /** The footer's buttons. */
  tools: BotsNavigationTools;
  openRoom(projectId: string): void;
  newBot(): void;
  newProject(): void;
  browseTemplates(): void;
  /** Opens Home beside the selector. */
  openHome?: () => void;
}

/** The Bots this device pins to the top and the ones it hides. */
export function useDeviceRoster(enabled: boolean) {
  const listed = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    ...queries.bots(),
    enabled,
  });
  const hidden = useHiddenBots(enabled);
  return useMemo(
    () => ({
      pinned: new Set((listed.data ?? []).filter((bot) => bot.pinned).map((bot) => bot.id)),
      hidden: new Set((hidden ?? []).map((bot) => bot.id)),
    }),
    [hidden, listed.data],
  );
}

export function BotsSelector({
  data,
  hostId,
  loading,
  atLimit,
  selectedDotId,
  notify,
  tools,
  hostNotice,
  openRoom,
  newBot,
  newProject,
  browseTemplates,
  openHome,
}: BotsSelectorProps) {
  const { t } = useBotsStrings();
  const { pinned, hidden } = useDeviceRoster(Boolean(hostId));
  const waiting = useNeedsYouCount(Boolean(hostId) && !loading);
  const note = waiting ? t("{{count}} need you", { count: waiting > 99 ? "99+" : waiting }) : "";
  const listing = useMemo<BoardListing>(
    () => ({ team: true, pinned, hidden, selectedDotId, note }),
    [pinned, hidden, selectedDotId, note],
  );
  const openBot = useCallback(
    (id: string) => router.push({ pathname: "/bot", params: { botId: id } }),
    [],
  );
  const reorder = useCallback(
    (order: readonly string[]) =>
      void repository.change((current) => setMessageOrder(current, order)),
    [],
  );
  const groupable = useMemo(
    () => standaloneBots(data).filter((dot) => !hidden.has(dot.id)),
    [data, hidden],
  );
  const group = useGroupPicker(groupable, useStartGroupChat(data, openRoom, notify));
  return (
    <View style={styles.column} testID="bots-next-column">
      {atLimit ? (
        <View style={styles.notice}>
          <Notice
            tone="info"
            message={t("Bot limit reached. Delete a bot before adding another.")}
          />
        </View>
      ) : null}
      {hostId ? null : (
        <View style={styles.notice}>
          <BotsRosterConnectionNotice data={data} />
        </View>
      )}
      <View style={styles.fill}>
        <DotsNavigation
          data={data}
          listing={listing}
          tools={tools}
          footerNotice={hostNotice}
          selectDot={openBot}
          openProject={openRoom}
          showOverview={openHome}
          newDot={newBot}
          newProject={newProject}
          browseTemplates={browseTemplates}
          newGroup={group.start}
          reorderMessages={reorder}
        />
      </View>
      <View style={styles.hidden}>
        <HiddenBots enabled={Boolean(hostId)} notify={notify} />
      </View>
      {group.sheet}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  column: {
    width: SELECTOR_WIDTH,
    flexShrink: 0,
    minHeight: 0,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "background"),
  },
  fill: { flex: 1, minHeight: 0 },
  notice: { padding: theme.spacing[2] },
  hidden: { paddingHorizontal: theme.spacing[2] },
}));
