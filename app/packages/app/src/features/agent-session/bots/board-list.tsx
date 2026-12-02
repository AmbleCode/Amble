import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View, type LayoutChangeEvent, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { DraggableList, type DraggableRenderItemInfo } from "@/components/draggable-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData } from "./model";
import { DotMascot } from "./mascot";
import { botChatLabel, projectSummary } from "./project-board/model";
import { BotRosterRow, type BotRosterActions } from "./roster-menu";
import { boardEntries, boardEntryKey, boardEntryKeys, type BoardEntry } from "./board-list-model";

const AVATAR = 36;

/** Up to four member mascots in a round 2×2 tile, like a group chat's avatar. */
export function GroupAvatar({ identities }: { identities: readonly string[] }) {
  const shown = identities.slice(0, 4);
  const cell = shown.length > 1 ? 17 : 26;
  return (
    <View style={styles.groupAvatar} testID="song-group-avatar">
      {shown.length ? (
        shown.map((identity) => <DotMascot key={identity} identity={identity} size={cell} />)
      ) : (
        <View style={styles.emptyGroup} />
      )}
    </View>
  );
}

type Translate = (key: string, values?: Record<string, string>) => string;

function rowContent(
  entry: BoardEntry,
  data: DotsData,
  summary: ReturnType<typeof projectSummary> | null,
  t: Translate,
) {
  if (entry.kind === "bot") {
    const draft = data.tasks[entry.dot.id]?.trim();
    let secondary = t("Start a conversation");
    if (draft) secondary = t("Draft: {{text}}", { text: draft });
    const name = entry.dot.name.trim() || t("Unnamed bot");
    if (!draft && entry.latest) secondary = botChatLabel(entry.latest.title, name, t);
    return {
      name,
      secondary,
      avatar: <DotMascot identity={entry.dot.id} size={AVATAR} />,
    };
  }
  const members = summary?.members ?? [];
  let secondary =
    members.map((dot) => dot.name.trim() || t("Unnamed bot")).join(", ") || t("No bots yet");
  if (summary?.draft) secondary = t("Draft: {{text}}", { text: summary.draft });
  else if (summary?.latestChat) secondary = summary.latestChat.title.trim() || t("Untitled chat");
  return {
    name: entry.project.name.trim() || t("Untitled project"),
    secondary,
    avatar: <GroupAvatar identities={members.map((dot) => dot.id)} />,
  };
}

function BoardRow({
  entry,
  data,
  selected,
  open,
  drag,
  isActive,
  onRowHeight,
  roster,
}: {
  entry: BoardEntry;
  data: DotsData;
  selected: boolean;
  open(entry: BoardEntry): void;
  drag?(): void;
  isActive?: boolean;
  onRowHeight(key: string, height: number): void;
  roster?: BotRosterActions;
}) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const press = useCallback(() => open(entry), [open, entry]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      (hovered || pressed) && styles.rowHovered,
      selected && styles.rowSelected,
      isActive && styles.rowDragging,
    ],
    [hovered, selected, isActive],
  );
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const project = entry.kind === "project" ? entry.project : null;
  const summary = useMemo(() => (project ? projectSummary(data, project) : null), [data, project]);
  const { name, secondary, avatar } = rowContent(entry, data, summary, t);
  const time = entry.latest ? new Date(entry.latest.createdAt).toLocaleDateString() : null;
  const key = boardEntryKey(entry);
  const layout = useCallback(
    (event: LayoutChangeEvent) => onRowHeight(key, event.nativeEvent.layout.height),
    [onRowHeight, key],
  );
  const rowButton = (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={
        entry.kind === "bot"
          ? t("Open bot {{name}}", { name })
          : t("Open project {{name}}", { name })
      }
      accessibilityState={accessibilityState}
      onPress={press}
      onLongPress={drag}
      delayLongPress={220}
      onHoverIn={enter}
      onHoverOut={leave}
      style={rowStyle}
      testID={`song-board-${entry.kind}-${entry.id}`}
    >
      <View style={styles.avatarSlot}>{avatar}</View>
      <View style={styles.body}>
        <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.secondary} numberOfLines={1}>
          {secondary}
        </Text>
      </View>
      {time && (
        <Text style={styles.time} numberOfLines={1}>
          {time}
        </Text>
      )}
    </PressHighlight>
  );
  return (
    <View onLayout={layout} style={styles.cell} testID={`song-board-row-${entry.kind}-${entry.id}`}>
      {roster && entry.kind === "bot" ? (
        <BotRosterRow dot={entry.dot} actions={roster}>
          {rowButton}
        </BotRosterRow>
      ) : (
        rowButton
      )}
    </View>
  );
}

/**
 * One message-board list: every bot and every project (a group of bots) together. A saved device
 * order wins; without one, the most recent activity comes first. "+" adds a bot or a project.
 */
export function BotsBoardList({
  data,
  destination,
  selectBot,
  openProject,
  showOverview,
  newBot,
  newProject,
  reorderMessages,
  onSnapOffsets,
  roster,
}: {
  data: DotsData;
  /** Reports each row's top offset within the list so the scroller can settle on a row boundary. */
  onSnapOffsets?(offsets: number[]): void;
  destination?: "bots" | "projects" | "room" | null;
  selectBot?(id: string): void;
  openProject?(id: string): void;
  /** Opens the full Bots overview (bot cards, settings and creation). */
  showOverview?(): void;
  newBot?(): void;
  newProject?(): void;
  /** Saves a dragged order for this device; opening a row is unchanged. */
  reorderMessages?(order: readonly string[]): void;
  /** Right-click and "More" actions on each bot row; absent keeps rows as plain buttons. */
  roster?: BotRosterActions;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const entries = useMemo(() => boardEntries(data), [data]);
  const overviewState = useMemo(() => ({ selected: destination === "bots" }), [destination]);
  const open = useCallback(
    (entry: BoardEntry) => {
      if (entry.kind === "bot") selectBot?.(entry.dot.id);
      else openProject?.(entry.project.id);
    },
    [selectBot, openProject],
  );
  const listY = useRef(0);
  const listTop = useRef(0);
  const rowHeights = useRef(new Map<string, number>());
  const reportOffsets = useCallback(() => {
    if (!onSnapOffsets) return;
    const offsets: number[] = [];
    let y = listY.current + listTop.current;
    for (const entry of entries) {
      const height = rowHeights.current.get(boardEntryKey(entry));
      if (height === undefined) return;
      offsets.push(Math.max(0, Math.round(y)));
      y += height;
    }
    onSnapOffsets(offsets);
  }, [entries, onSnapOffsets]);
  const listLayout = useCallback(
    (event: LayoutChangeEvent) => {
      listY.current = event.nativeEvent.layout.y;
      reportOffsets();
    },
    [reportOffsets],
  );
  const dragListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      listTop.current = event.nativeEvent.layout.y;
      reportOffsets();
    },
    [reportOffsets],
  );
  const rowHeight = useCallback(
    (key: string, height: number) => {
      rowHeights.current.set(key, height);
      reportOffsets();
    },
    [reportOffsets],
  );
  const dragEnd = useCallback(
    (next: BoardEntry[]) => {
      if (!reorderMessages || !next.length) return;
      reorderMessages(boardEntryKeys(next));
    },
    [reorderMessages],
  );
  const keyExtractor = useCallback((entry: BoardEntry) => boardEntryKey(entry), []);
  const itemLabel = useCallback(
    (entry: BoardEntry) =>
      t("Reorder {{name}}", {
        name:
          entry.kind === "bot"
            ? entry.dot.name.trim() || t("Unnamed bot")
            : entry.project.name.trim() || t("Untitled project"),
      }),
    [t],
  );
  const renderRow = useCallback(
    ({ item, drag, isActive }: DraggableRenderItemInfo<BoardEntry>) => (
      <BoardRow
        entry={item}
        data={data}
        selected={
          item.kind === "bot"
            ? !destination && data.tab === "dots" && data.selectedDotId === item.id
            : destination === "room" && data.selectedProjectId === item.id
        }
        open={open}
        drag={drag}
        isActive={isActive}
        onRowHeight={rowHeight}
        roster={roster}
      />
    ),
    [data, destination, open, rowHeight, roster],
  );
  return (
    <View style={styles.list} testID="song-board" onLayout={listLayout}>
      <View style={[styles.header, compact && styles.touchTarget]}>
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("Messages overview")}
          accessibilityState={overviewState}
          onPress={showOverview}
          style={[styles.headingButton, compact && styles.touchTarget]}
          testID="song-board-overview"
        >
          <Text style={styles.heading}>{t("Messages")}</Text>
        </PressHighlight>
        {(newBot || newProject) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              accessibilityRole="button"
              accessibilityLabel={t("Add bot or project")}
              style={[styles.add, compact && styles.touchTarget]}
              testID="song-board-add"
            >
              <Plus size={18} color={styles.addIcon.color} />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end" width={200}>
              {newBot && (
                <DropdownMenuItem onSelect={newBot} testID="song-board-new-bot">
                  {t("New bot")}
                </DropdownMenuItem>
              )}
              {newProject && (
                <DropdownMenuItem onSelect={newProject} testID="song-board-new-project">
                  {t("New project")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </View>
      {!entries.length && (
        <Text style={styles.secondary}>{t("Add a bot or a project to get started.")}</Text>
      )}
      <View onLayout={dragListLayout}>
        <DraggableList
          testID="song-board-rows"
          data={entries}
          keyExtractor={keyExtractor}
          renderItem={renderRow}
          getItemLabel={itemLabel}
          onDragEnd={dragEnd}
          scrollEnabled={false}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[0.5] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[1],
    minHeight: 36,
  },
  headingButton: { minHeight: 36, justifyContent: "center", paddingHorizontal: theme.spacing[1] },
  touchTarget: { minWidth: 44, minHeight: 44 },
  heading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  add: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  addIcon: { color: theme.colors.foregroundMuted },
  cell: { paddingBottom: theme.spacing[0.5] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 52,
    paddingVertical: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  rowHovered: { backgroundColor: theme.colors.interactionHighlight },
  rowSelected: { backgroundColor: theme.colors.surface2, borderColor: theme.colors.border },
  rowDragging: { opacity: 0.6 },
  avatarSlot: { width: AVATAR, height: AVATAR },
  groupAvatar: {
    width: AVATAR,
    height: AVATAR,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    alignContent: "center",
    borderRadius: AVATAR / 2,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  emptyGroup: { width: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.border },
  body: { flex: 1, minWidth: 0 },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  nameSelected: { fontWeight: theme.fontWeight.medium },
  secondary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  time: { flexShrink: 0, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
