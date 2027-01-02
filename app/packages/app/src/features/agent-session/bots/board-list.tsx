import { useCallback, useContext, useMemo, useRef, type ReactElement } from "react";
import { Text, View, type LayoutChangeEvent, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import { useTranslation } from "react-i18next";
import { useBotsStrings } from "./kit/strings";
import { DraggableList, type DraggableRenderItemInfo } from "@/components/draggable-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SurfaceBackdrop } from "@/styles/surface-backdrop";
import { StatusIcon } from "@/components/status-icon";
import { FactsRevealed, useRowHighlight } from "./bots-overview/row-highlight";
import { BotTileDetails, type BotTileDetail } from "./kit/components/bot-tile";
import type { Dot, DotsData } from "./model";
import { DotMascot } from "./mascot";
import { PinnedBand } from "./pinned-band";
import { UnreadDot } from "./unread-dot";
import { useBotsUnread } from "./use-bots-unread";
import { botChatLabel, projectCoordinatorId, projectSummary } from "./project-board/model";
import { BotRosterRow, type BotRosterActions } from "./roster-menu";
import { ProjectRosterRow } from "./roster-menu/project-row-menu";
import { ProjectRowActions } from "./project-headings/heading-row";
import {
  boardEntries,
  boardEntryKey,
  boardEntryKeys,
  savedBoardEntries,
  type BoardEntry,
  type BoardListOptions,
} from "./board-list-model";

// The rows and the pinned pictures follow the desktop Bots list of kaishi00/hermes-conduit-desktop
// (MIT), src/renderer/src/components/BotsHome.tsx and styles/app.css.
const AVATAR = 30;

export interface BoardListing extends BoardListOptions {
  /** The Bot whose chat is shown. */
  selectedDotId: string | null;
  /** Beside the "Messages" heading, such as how many things wait on the person. */
  note?: string;
}

function isCurrentSelection(
  entry: BoardEntry,
  data: DotsData,
  destination: "bots" | "projects" | "room" | null | undefined,
) {
  if (entry.kind === "bot") {
    return !destination && data.tab === "dots" && data.selectedDotId === entry.id;
  }
  return destination === "room" && data.selectedProjectId === entry.id;
}

/** Up to four member mascots in a round 2×2 tile, like a group chat's avatar. */
export function GroupAvatar({ identities }: { identities: readonly string[] }) {
  const shown = identities.slice(0, 4);
  const cell = shown.length > 1 ? 14 : 22;
  return (
    <View style={styles.groupAvatar} testID="bot-group-avatar">
      {shown.length ? (
        shown.map((identity) => <DotMascot key={identity} identity={identity} size={cell} />)
      ) : (
        <View style={styles.emptyGroup} />
      )}
    </View>
  );
}

type Translate = (key: string, values?: Record<string, string>) => string;

/**
 * A Bot row's second line. What the status icon cannot say takes the place of the latest chat's
 * title; a draft still shows while the Bot is neither working nor waiting. A working Bot names the
 * chat it is working in.
 */
function botSecondary(
  entry: Extract<BoardEntry, { kind: "bot" }>,
  data: DotsData,
  name: string,
  detail: BotTileDetail | undefined,
  t: Translate,
) {
  const draft = data.tasks[entry.dot.id]?.trim();
  const working = detail?.bucket === "running";
  if (draft && !working && !detail?.status) return t("Draft: {{text}}", { text: draft });
  if (detail?.status) return detail.status;
  if (working && detail.workingChat) return botChatLabel(detail.workingChat, name, t);
  if (entry.latest) return botChatLabel(entry.latest.title, name, t);
  return t("Start a conversation");
}

function teamCount(count: number, t: Translate): string {
  if (count === 0) return t("No bots yet");
  return count === 1 ? t("1 bot") : t("{{count}} bots", { count: String(count) });
}

/** A chat title that lists the team ("... manage your team, Ada, Bo") repeats what the rows show. */
function namesAMember(title: string, names: readonly string[]): boolean {
  const lower = title.toLowerCase();
  return names.some((name) => name.length > 1 && lower.includes(name.toLowerCase()));
}

function rowContent(
  entry: BoardEntry,
  data: DotsData,
  summary: ReturnType<typeof projectSummary> | null,
  t: Translate,
  detail: BotTileDetail | undefined,
  team: boolean,
) {
  if (entry.kind === "bot") {
    const name = entry.dot.name.trim() || t("Unnamed bot");
    return {
      name,
      secondary: botSecondary(entry, data, name, detail, t),
      avatar: <DotMascot identity={entry.dot.id} size={AVATAR} />,
    };
  }
  const members = summary?.members ?? [];
  const names = members.map((dot) => dot.name.trim()).filter(Boolean);
  // With the team listed as rows beneath, the project's own line never spells the members out.
  let secondary = team
    ? teamCount(members.length, t)
    : members.map((dot) => dot.name.trim() || t("Unnamed bot")).join(", ") || t("No bots yet");
  if (summary?.draft) secondary = t("Draft: {{text}}", { text: summary.draft });
  else if (summary?.latestChat) {
    const title = summary.latestChat.title.trim() || t("Untitled chat");
    if (!team || !namesAMember(title, names)) secondary = title;
  }
  return {
    name: entry.project.name.trim() || t("Untitled project"),
    secondary,
    avatar: <GroupAvatar identities={members.map((dot) => dot.id)} />,
  };
}

/** A Bot row inside its menu: the frame's (with Pin, Hide and schedule) when it has one. */
function RowMenu({
  entry,
  frame,
  roster,
  children,
}: {
  entry: BoardEntry;
  frame: BotTileDetail["frame"];
  roster?: BotRosterActions;
  children: ReactElement;
}) {
  const projectActions = useContext(ProjectRowActions);
  if (frame) return frame(children);
  if (entry.kind === "project")
    return projectActions ? (
      <ProjectRosterRow project={entry.project} actions={projectActions}>
        {children}
      </ProjectRosterRow>
    ) : (
      children
    );
  if (!roster) return children;
  return (
    <BotRosterRow dot={entry.dot} actions={roster}>
      {children}
    </BotRosterRow>
  );
}

function rowTestSuffix(entry: BoardEntry): string {
  if (entry.kind === "bot" && entry.repeat) return `member-${entry.under}-${entry.id}`;
  return `${entry.kind}-${entry.id}`;
}

function rowLabel(
  entry: BoardEntry,
  name: string,
  status: string | null,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (entry.kind !== "bot") {
    const label = t("Open project {{name}}", { name });
    return status ? `${label}. ${status}` : label;
  }
  if (!status) return t("Open bot {{name}}", { name });
  return t("Open bot {{name}}. {{status}}", { name, status });
}

/** The avatar, status icon, names and last-activity date inside a row. */
function BoardRowContent({
  entry,
  name,
  secondary,
  avatar,
  detail,
  bucket,
  selected,
  hovered,
  unread,
}: {
  entry: BoardEntry;
  name: ReturnType<typeof rowContent>["name"];
  secondary: ReturnType<typeof rowContent>["secondary"];
  avatar: ReturnType<typeof rowContent>["avatar"];
  detail: BotTileDetail | undefined;
  bucket: BotTileDetail["bucket"] | undefined;
  selected: boolean;
  hovered: boolean;
  unread: boolean;
}) {
  let backdrop: SurfaceBackdrop = hovered ? "surfaceSidebarHover" : "surface0";
  if (selected) backdrop = "surface1";
  const role = detail ? (entry as { dot: Dot }).dot.identity?.trim() : undefined;
  const time = entry.latest ? new Date(entry.latest.createdAt).toLocaleDateString() : null;
  return (
    <>
      <View style={styles.avatarSlot} testID={bucket ? `bot-board-dot-${entry.id}` : undefined}>
        <StatusIcon statusBucket={bucket ?? null} size={AVATAR} backdrop={backdrop}>
          {avatar}
        </StatusIcon>
        {unread ? <UnreadDot testID={`bot-unread-${entry.id}`} /> : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.secondary} numberOfLines={1}>
          {secondary}
        </Text>
        {role ? (
          <Text style={styles.secondary} numberOfLines={1}>
            {role}
          </Text>
        ) : null}
        {detail?.extra ?? null}
      </View>
      {time && (
        <Text style={styles.time} numberOfLines={1}>
          {time}
        </Text>
      )}
    </>
  );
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
  team,
  divided,
  unread = false,
}: {
  unread?: boolean;
  entry: BoardEntry;
  data: DotsData;
  /** The team is listed as rows under each project. */
  team?: boolean;
  /** The row follows the last Bot of a project. */
  divided?: boolean;
  selected: boolean;
  open(entry: BoardEntry): void;
  drag?(): void;
  isActive?: boolean;
  onRowHeight(key: string, height: number): void;
  roster?: BotRosterActions;
}) {
  const { t } = useTranslation();
  const { t: botsText } = useBotsStrings();
  const highlight = useRowHighlight();
  const { hovered } = highlight;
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
  const detailOf = useContext(BotTileDetails);
  const detail = entry.kind === "bot" ? detailOf?.(entry.id) : undefined;
  // A team row carries its Coordinator's status dot, as the Coordinator has no row of its own.
  const statusDetail = entry.kind === "bot" ? detail : detailOf?.(projectCoordinatorId(entry.id));
  const bucket = statusDetail?.bucket;
  const project = entry.kind === "project" ? entry.project : null;
  const summary = useMemo(() => (project ? projectSummary(data, project) : null), [data, project]);
  const { name, secondary, avatar } = rowContent(entry, data, summary, t, detail, Boolean(team));
  const member = entry.kind === "bot" && Boolean(entry.under);
  // A project row only says its Coordinator's status when the icon shows one.
  let spoken = entry.kind === "bot" || bucket ? (statusDetail?.statusLabel ?? null) : null;
  if (!spoken && member) spoken = secondary;
  const key = boardEntryKey(entry);
  const layout = useCallback(
    (event: LayoutChangeEvent) => onRowHeight(key, event.nativeEvent.layout.height),
    [onRowHeight, key],
  );
  const rowButton = (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={[rowLabel(entry, name, spoken, t), unread ? botsText("Unread") : null]
        .filter(Boolean)
        .join(". ")}
      accessibilityState={accessibilityState}
      onPress={press}
      onLongPress={member ? undefined : drag}
      delayLongPress={220}
      onHoverIn={highlight.onHoverIn}
      onHoverOut={highlight.onHoverOut}
      onFocus={highlight.onFocus}
      onBlur={highlight.onBlur}
      style={rowStyle}
      testID={`bot-board-${rowTestSuffix(entry)}`}
    >
      <FactsRevealed.Provider value={highlight.revealed}>
        <BoardRowContent
          entry={entry}
          name={name}
          secondary={secondary}
          avatar={avatar}
          detail={detail}
          bucket={bucket}
          selected={selected}
          hovered={hovered}
          unread={unread}
        />
      </FactsRevealed.Provider>
    </PressHighlight>
  );
  return (
    <View
      onLayout={layout}
      style={[styles.cell, divided && styles.dividedCell]}
      role={team ? "listitem" : undefined}
      testID={`bot-board-row-${rowTestSuffix(entry)}`}
    >
      <RowMenu entry={entry} frame={detail?.frame} roster={roster}>
        {rowButton}
      </RowMenu>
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
  browseTemplates,
  reorderMessages,
  onSnapOffsets,
  newGroup,
  roster,
  listing,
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
  /** Opens New Bot on its templates. */
  browseTemplates?(): void;
  /** Saves a dragged order for this device; opening a row is unchanged. */
  reorderMessages?(order: readonly string[]): void;
  /** Picks Bots for a group; absent where fewer than two can be grouped. */
  newGroup?(): void;
  /** Right-click and "More" actions on each bot row; absent keeps rows as plain buttons. */
  roster?: BotRosterActions;
  /** The Bots selector's changes to the list. */
  listing?: BoardListing;
}) {
  const { t } = useTranslation();
  const { t: botsText } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const all = useMemo(() => boardEntries(data, listing), [data, listing]);
  // The pinned Bots are drawn as pictures above the rows.
  const pinned = useMemo(
    () =>
      all.flatMap((entry) =>
        entry.kind === "bot" && !entry.under && listing?.pinned?.has(entry.id) ? [entry] : [],
      ),
    [all, listing],
  );
  const entries = useMemo(
    () => all.filter((entry) => !pinned.some((bot) => bot === entry)),
    [all, pinned],
  );
  const { unreadBotIds, unreadRoomIds } = useBotsUnread(data);
  const detailOf = useContext(BotTileDetails);
  const band = useMemo(
    () =>
      pinned.map((entry) => {
        const name = entry.dot.name.trim() || t("Unnamed bot");
        return {
          dot: entry.dot,
          secondary: botSecondary(entry, data, name, detailOf?.(entry.id), t),
        };
      }),
    [pinned, data, detailOf, t],
  );
  const openBot = useCallback((id: string) => selectBot?.(id), [selectBot]);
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
      reorderMessages(boardEntryKeys(savedBoardEntries(next)));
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
  // Bots inside a project are not indented, so a rule marks where each project's Bots end.
  const startsAfterProject = useMemo(() => {
    const keys = new Set<string>();
    entries.forEach((entry, index) => {
      const previous = entries[index - 1];
      const inside = entry.kind === "bot" && Boolean(entry.under);
      if (!inside && previous?.kind === "bot" && previous.under) keys.add(boardEntryKey(entry));
    });
    return keys;
  }, [entries]);
  const renderRow = useCallback(
    ({ item, drag, isActive }: DraggableRenderItemInfo<BoardEntry>) => (
      <BoardRow
        entry={item}
        data={data}
        selected={
          listing
            ? listing.selectedDotId ===
              (item.kind === "bot" ? item.id : projectCoordinatorId(item.id))
            : isCurrentSelection(item, data, destination)
        }
        open={open}
        drag={drag}
        isActive={isActive}
        onRowHeight={rowHeight}
        roster={roster}
        team={listing?.team}
        divided={startsAfterProject.has(boardEntryKey(item))}
        unread={(item.kind === "bot" ? unreadBotIds : unreadRoomIds).has(item.id)}
      />
    ),
    [
      data,
      destination,
      listing,
      open,
      rowHeight,
      roster,
      startsAfterProject,
      unreadBotIds,
      unreadRoomIds,
    ],
  );
  return (
    <View style={styles.list} testID="bot-board" onLayout={listLayout}>
      <View style={[styles.header, compact && styles.touchTarget]}>
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("Messages overview")}
          accessibilityState={overviewState}
          onPress={showOverview}
          style={[styles.headingButton, compact && styles.touchTarget]}
          testID="bot-board-overview"
        >
          <Text style={styles.heading}>{t("Messages")}</Text>
          {listing?.note ? <Text style={styles.note}>{listing.note}</Text> : null}
        </PressHighlight>
        {(newBot || newProject) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              accessibilityRole="button"
              accessibilityLabel={t("Add bot or project")}
              style={[styles.add, compact && styles.touchTarget]}
              testID="bot-board-add"
            >
              <Plus size={18} color={styles.addIcon.color} />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end" width={200}>
              {newBot && (
                <DropdownMenuItem onSelect={newBot} testID="bot-board-new-bot">
                  {t("New bot")}
                </DropdownMenuItem>
              )}
              {newGroup && (
                <DropdownMenuItem onSelect={newGroup} testID="bot-board-new-group">
                  {botsText("New group")}
                </DropdownMenuItem>
              )}
              {browseTemplates && (
                <DropdownMenuItem onSelect={browseTemplates} testID="bot-board-templates">
                  {botsText("Browse templates")}
                </DropdownMenuItem>
              )}
              {newProject && (
                <DropdownMenuItem onSelect={newProject} testID="bot-board-new-project">
                  {t("New project")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </View>
      <PinnedBand
        bots={band}
        selectedDotId={listing?.selectedDotId ?? null}
        unreadBotIds={unreadBotIds}
        open={openBot}
      />
      {!all.length && (
        <Text style={styles.secondary}>{t("Add a bot or a project to get started.")}</Text>
      )}
      <View onLayout={dragListLayout} accessibilityRole={listing?.team ? "list" : undefined}>
        <DraggableList
          testID="bot-board-rows"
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
  headingButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 36,
    paddingHorizontal: theme.spacing[1],
  },
  note: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  touchTarget: { minWidth: 44, minHeight: 44 },
  heading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    textTransform: "uppercase",
    letterSpacing: 0.5,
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
  dividedCell: {
    marginTop: theme.spacing[1],
    paddingTop: theme.spacing[1.5],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 52,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: "transparent",
  },
  rowHovered: { backgroundColor: theme.colors.interactionHighlight },
  rowSelected: {
    backgroundColor: `${theme.colors.accent}1a`,
    borderColor: `${theme.colors.accent}38`,
  },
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
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  secondary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  time: {
    flexShrink: 0,
    alignSelf: "flex-start",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
