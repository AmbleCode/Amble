// The Bot selector of the new layout: v0.2.4's "Messages" list and icon foot (`../navigation.tsx`),
// beside the new layout's own chat. Each Bot row also carries what the frame knows about it (status,
// role, next run, cost, paused schedule) and its menu, through the tile details `bot-tiles.tsx`
// provides. Nothing here changes what a Bot may do.
import { useFetchQuery } from "@/data/query";
import { useCallback, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { setMessageOrder } from "../actions";
import type { BoardListing } from "../board-list";
import { dotsRepository as repository } from "../device-store";
import { Notice } from "../kit/components";
import { router } from "../kit/compat/expo-router";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import type { DotsData } from "../model";
import { DotsNavigation, type BotsNavigationTools } from "../navigation";
import { queries } from "../seams/queries";
import { useNeedsYouCount } from "./answer-in-chat";
import { HiddenBots, useHiddenBots } from "./hidden-bots";

/** The width the v0.2.4 selector has beside the work. */
export const SELECTOR_WIDTH = 260;

export interface BotsSelectorProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading: boolean;
  /** On a phone the selector is the whole Bots tab. */
  full: boolean;
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  selectedDotId: string | null;
  notify(message: string): void;
  /** The footer's buttons. */
  tools: BotsNavigationTools;
  openRoom(projectId: string): void;
  newBot(): void;
  newProject(): void;
  /** Opens Home beside the selector; on a phone the message box and Needs you tab are Home. */
  openHome?: () => void;
  /** Home's message box, which leads the Bots tab on a phone. */
  message?: ReactNode;
}

/** The Bots this device pins to the top and the ones it hides. */
function useDeviceRoster(enabled: boolean) {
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
  full,
  atLimit,
  selectedDotId,
  notify,
  tools,
  openRoom,
  newBot,
  newProject,
  openHome,
  message,
}: BotsSelectorProps) {
  const { t } = useBotsStrings();
  const { pinned, hidden } = useDeviceRoster(Boolean(hostId));
  const waiting = useNeedsYouCount(Boolean(hostId) && !loading);
  const note = waiting ? t("{{count}} need you", { count: waiting > 99 ? "99+" : waiting }) : "";
  const listing = useMemo<BoardListing>(
    () => ({ coordinators: true, team: true, pinned, hidden, selectedDotId, note }),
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
  return (
    <View style={full ? styles.full : styles.column} testID="bots-next-column">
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
          <Notice
            tone="warning"
            message={t("Connect a computer that keeps Bots to see them here.")}
          />
        </View>
      )}
      {full && message ? <View style={styles.notice}>{message}</View> : null}
      <View style={styles.fill}>
        <DotsNavigation
          data={data}
          listing={listing}
          tools={tools}
          selectDot={openBot}
          openProject={openRoom}
          showOverview={openHome}
          newDot={newBot}
          newProject={newProject}
          reorderMessages={reorder}
        />
      </View>
      <View style={styles.hidden}>
        <HiddenBots enabled={Boolean(hostId)} notify={notify} />
      </View>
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
  full: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
  notice: { padding: theme.spacing[2] },
  hidden: { paddingHorizontal: theme.spacing[2] },
}));
