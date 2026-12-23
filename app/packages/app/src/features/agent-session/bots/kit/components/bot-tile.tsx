import ChevronRight from "lucide-react-native/icons/chevron-right";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import { StatusIcon } from "@/components/status-icon";
import { useBotsStrings } from "../strings";
import { BotFace } from "./bot-face";
import { Icon } from "./icon";
import { PressRow } from "./press-row";
import { Text } from "./text";

/** What the frame knows about one Bot that a shared list does not pass to its tiles. */
export interface BotTileDetail {
  /** What is written under the name: only what the status icon cannot say (`DESIGN.md` §5). */
  status?: string;
  /** The whole status in words, for screen readers. */
  statusLabel?: string;
  /** The chat a turn is running in. */
  workingChat?: string;
  /** The state the agent chats' status icon draws; null draws none. */
  bucket?: SidebarStateBucket | null;
  /** Puts the tile in its roster menu (right click and More), which then replaces the chevron. */
  frame?: (tile: ReactNode) => ReactNode;
  /** What an installed extension adds under the Bot's lines, such as its badges. */
  extra?: ReactNode;
}

/**
 * The frame's details for a Bot, by its id (a tile's `seed`). Shared lists draw tiles with a name
 * and a title only; inside this provider each tile also gets its status line, dot and menu.
 */
export const BotTileDetails = createContext<((botId: string) => BotTileDetail | undefined) | null>(
  null,
);

/** One line of the list of Bots: a Bot's tile, or a heading the frame draws between them. */
export type BotListEntry<Bot> =
  | { kind: "bot"; key: string; bot: Bot }
  | { kind: "heading"; key: string; node: ReactNode }
  /**
   * Bots listed together (one heading's Bots, or all of them). With `reorder`, a person can drag
   * one among the others; it is given the group's Bot ids in their new order.
   */
  | {
      kind: "group";
      key: string;
      bots: readonly Bot[];
      reorder?: (ids: string[]) => void;
    };

/**
 * How the frame arranges the Bots a shared list shows: it may put headings between them (the
 * projects the Bots belong to). Without a provider the list is the Bots, one tile each.
 */
export const BotListArrangement = createContext<
  (<Bot extends { id: string }>(bots: readonly Bot[]) => BotListEntry<Bot>[]) | null
>(null);

/** The lines of the list of Bots, arranged by the frame when it provides an arrangement. */
export function useBotListEntries<Bot extends { id: string }>(
  bots: readonly Bot[],
): BotListEntry<Bot>[] {
  const arrange = useContext(BotListArrangement);
  return useMemo(
    () =>
      arrange ? arrange(bots) : bots.map((bot) => ({ kind: "bot" as const, key: bot.id, bot })),
    [arrange, bots],
  );
}

/**
 * What starts dragging the Bot a tile shows, when the tile sits in a group a person can reorder:
 * a long press on touch. On the web the whole row is the drag target, so a tile need not use it.
 */
export const BotTileDrag = createContext<(() => void) | null>(null);

/** The Bot's face with the agent chats' status icon on it. */
function TileFace({
  seed,
  name,
  bucket,
}: {
  seed: string;
  name: string;
  bucket?: SidebarStateBucket | null;
}) {
  return (
    <View testID={bucket ? `bot-tile-dot-${seed}` : undefined}>
      <StatusIcon statusBucket={bucket ?? null} size={44} backdrop="surface0">
        <BotFace seed={seed} name={name} size={44} />
      </StatusIcon>
    </View>
  );
}

/**
 * A Bot in the list of Bots: its face, its name, its status line and what it does. `menu` (the
 * roster menu) takes the chevron's place when given.
 */
export function BotTile({
  name: savedName,
  seed,
  title,
  status,
  menu,
  onPress,
  testID,
}: {
  name: string;
  seed: string;
  /** What the Bot does. */
  title?: string;
  /** The Bot's one status line (`DESIGN.md` §5). */
  status?: string;
  menu?: ReactNode;
  working?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { t } = useBotsStrings();
  // A Bot saved without a name still reads as one.
  const name = savedName.trim() || t("Unnamed bot");
  const detail = useContext(BotTileDetails)?.(seed);
  const drag = useContext(BotTileDrag);
  const line = status ?? detail?.status;
  const framed = Boolean(menu || detail?.frame);
  const tile = (
    <View style={styles.frame}>
      <PressRow
        accessibilityRole="button"
        accessibilityLabel={detail?.statusLabel ? `${name}. ${detail.statusLabel}` : name}
        onPress={onPress}
        onLongPress={drag ?? undefined}
        delayLongPress={220}
        style={styles.tile}
        testID={testID}
      >
        <TileFace seed={seed} name={name} bucket={detail?.bucket} />
        <View style={styles.text}>
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          {line ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {line}
            </Text>
          ) : null}
          {title ? (
            <Text tone="muted" numberOfLines={2}>
              {title}
            </Text>
          ) : null}
          {detail?.extra ?? null}
        </View>
        {framed ? null : <Icon icon={ChevronRight} size={14} color="muted-foreground" />}
      </PressRow>
      {menu ? <View style={styles.menu}>{menu}</View> : null}
    </View>
  );
  return detail?.frame ? detail.frame(tile) : tile;
}

const styles = StyleSheet.create((theme) => ({
  frame: { flexDirection: "row", alignItems: "center" },
  tile: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  menu: { paddingRight: theme.spacing[2] },
}));
