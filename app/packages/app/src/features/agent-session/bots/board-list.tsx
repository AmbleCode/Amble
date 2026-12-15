import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { Text, View, type LayoutChangeEvent, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { LayoutGrid, List, Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { DraggableList, type DraggableRenderItemInfo } from "@/components/draggable-list";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import { getStatusDotColor } from "@/utils/status-dot-color";
import { BotTileDetails, type BotTileDetail } from "./kit/components/bot-tile";
import type { Dot, DotsData } from "./model";
import { DotMascot } from "./mascot";
import { botChatLabel, projectCoordinatorId, projectSummary } from "./project-board/model";
import { BotRosterRow, type BotRosterActions } from "./roster-menu";
import {
  boardEntries,
  boardEntryKey,
  boardEntryKeys,
  savedBoardEntries,
  type BoardEntry,
  type BoardListOptions,
} from "./board-list-model";

const AVATAR = 36;

export interface BoardListing extends BoardListOptions {
  /** The Bot whose chat is shown. */
  selectedDotId: string | null;
  /** Beside the "Messages" heading, such as how many things wait on the person. */
  note?: string;
  /** Rows (the default) or a compact grid; the button that changes it is named `viewLabel`. */
  view?: "list" | "grid";
  viewLabel?: string;
  toggleView?(): void;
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
  const cell = shown.length > 1 ? 17 : 26;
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
 * A Bot row's second line. Its status, when the frame knows one, takes the place of the latest
 * chat's title; a draft still shows while nothing about the Bot needs the person.
 */
function botSecondary(
  entry: Extract<BoardEntry, { kind: "bot" }>,
  data: DotsData,
  name: string,
  detail: BotTileDetail | undefined,
  t: Translate,
) {
  const draft = data.tasks[entry.dot.id]?.trim();
  const quiet = !detail?.bucket || detail.bucket === "done";
  if (draft && quiet) return t("Draft: {{text}}", { text: draft });
  if (detail?.status) return detail.status;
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
  layout,
  children,
}: {
  entry: BoardEntry;
  frame: BotTileDetail["frame"];
  roster?: BotRosterActions;
  layout?: "grid";
  children: ReactElement;
}) {
  if (frame) return frame(children, layout);
  if (!roster || entry.kind !== "bot") return children;
  return (
    <BotRosterRow dot={entry.dot} actions={roster} layout={layout}>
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
  memberStatus: string | null,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (entry.kind !== "bot") return t("Open project {{name}}", { name });
  if (!memberStatus) return t("Open bot {{name}}", { name });
  return t("Open bot {{name}}. {{status}}", { name, status: memberStatus });
}

/** The avatar, status dot, names and last-activity date inside a row. */
function BoardRowContent({
  entry,
  name,
  secondary,
  avatar,
  detail,
  bucket,
  selected,
}: {
  entry: BoardEntry;
  name: ReturnType<typeof rowContent>["name"];
  secondary: ReturnType<typeof rowContent>["secondary"];
  avatar: ReturnType<typeof rowContent>["avatar"];
  detail: BotTileDetail | undefined;
  bucket: BotTileDetail["bucket"] | undefined;
  selected: boolean;
}) {
  const role = detail ? (entry as { dot: Dot }).dot.identity?.trim() : undefined;
  const time = entry.latest ? new Date(entry.latest.createdAt).toLocaleDateString() : null;
  return (
    <>
      <View style={styles.avatarSlot}>
        {avatar}
        {bucket ? <View style={styles.dot(bucket)} testID={`bot-board-dot-${entry.id}`} /> : null}
      </View>
      <View style={styles.body}>
        <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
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

/** What the frame knows about a row or a grid cell. */
function useEntryDetail(entry: BoardEntry) {
  const detailOf = useContext(BotTileDetails);
  const detail = entry.kind === "bot" ? detailOf?.(entry.id) : undefined;
  // A team row carries its Coordinator's status dot, as the Coordinator has no row of its own.
  const bucket =
    entry.kind === "bot" ? detail?.bucket : detailOf?.(projectCoordinatorId(entry.id))?.bucket;
  return { detail, bucket };
}

/** A Bot or a team as a cell of the compact grid: face, name and, when there is one, its state. */
function BoardTile({
  entry,
  data,
  selected,
  open,
  roster,
  team,
}: {
  entry: BoardEntry;
  data: DotsData;
  selected: boolean;
  open(entry: BoardEntry): void;
  roster?: BotRosterActions;
  team?: boolean;
}) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const press = useCallback(() => open(entry), [open, entry]);
  const tileStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.tile,
      (hovered || pressed) && styles.rowHovered,
      selected && styles.rowSelected,
    ],
    [hovered, selected],
  );
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const { detail, bucket } = useEntryDetail(entry);
  const project = entry.kind === "project" ? entry.project : null;
  const summary = useMemo(() => (project ? projectSummary(data, project) : null), [data, project]);
  const { name, avatar } = rowContent(entry, data, summary, t, detail, Boolean(team));
  // A resting Bot needs no words; a state is written as well as colored.
  const state = bucket ? (detail?.status ?? null) : null;
  return (
    <View style={styles.tileCell} role="listitem">
      <RowMenu entry={entry} frame={detail?.frame} roster={roster} layout="grid">
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={rowLabel(entry, name, state, t)}
          accessibilityState={accessibilityState}
          onPress={press}
          onHoverIn={enter}
          onHoverOut={leave}
          style={tileStyle}
          testID={`bot-board-${rowTestSuffix(entry)}`}
        >
          <View style={styles.avatarSlot}>
            {avatar}
            {bucket ? (
              <View style={styles.dot(bucket)} testID={`bot-board-dot-${entry.id}`} />
            ) : null}
          </View>
          <Text style={[styles.tileName, selected && styles.nameSelected]} numberOfLines={1}>
            {name}
          </Text>
          {state ? (
            <Text style={styles.tileState} numberOfLines={1}>
              {state}
            </Text>
          ) : null}
        </PressHighlight>
      </RowMenu>
    </View>
  );
}

/** The button beside + that changes between rows and the compact grid. */
function ViewToggle({ listing, touch }: { listing: BoardListing; touch: boolean }) {
  if (!listing.toggleView || !listing.viewLabel) return null;
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={listing.view === "grid" ? List : LayoutGrid}
          style={[styles.add, touch && styles.touchTarget]}
          accessibilityLabel={listing.viewLabel}
          onPress={listing.toggleView}
          testID="bot-board-view"
        />
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Text style={styles.tooltip}>{listing.viewLabel}</Text>
      </TooltipContent>
    </Tooltip>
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
}: {
  entry: BoardEntry;
  data: DotsData;
  /** The team is listed as rows under each project. */
  team?: boolean;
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
  const { detail, bucket } = useEntryDetail(entry);
  const project = entry.kind === "project" ? entry.project : null;
  const summary = useMemo(() => (project ? projectSummary(data, project) : null), [data, project]);
  const { name, secondary, avatar } = rowContent(entry, data, summary, t, detail, Boolean(team));
  const member = entry.kind === "bot" && Boolean(entry.under);
  const memberStatus = member ? (detail?.status ?? secondary) : null;
  const key = boardEntryKey(entry);
  const layout = useCallback(
    (event: LayoutChangeEvent) => onRowHeight(key, event.nativeEvent.layout.height),
    [onRowHeight, key],
  );
  const rowButton = (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={rowLabel(entry, name, memberStatus, t)}
      accessibilityState={accessibilityState}
      onPress={press}
      onLongPress={member ? undefined : drag}
      delayLongPress={220}
      onHoverIn={enter}
      onHoverOut={leave}
      style={rowStyle}
      testID={`bot-board-${rowTestSuffix(entry)}`}
    >
      <BoardRowContent
        entry={entry}
        name={name}
        secondary={secondary}
        avatar={avatar}
        detail={detail}
        bucket={bucket}
        selected={selected}
      />
    </PressHighlight>
  );
  return (
    <View
      onLayout={layout}
      style={[styles.cell, member && styles.memberCell]}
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
  reorderMessages,
  onSnapOffsets,
  roster,
  listing,
  openTools,
}: {
  data: DotsData;
  /** Reports each row's top offset within the list so the scroller can settle on a row boundary. */
  onSnapOffsets?(offsets: number[] | undefined): void;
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
  /** The new layout's changes to the list; the current layout passes none. */
  listing?: BoardListing;
  /** Opens the Amble tools menu (projects, spaces, call, backups, settings). */
  openTools?(): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const entries = useMemo(() => boardEntries(data, listing), [data, listing]);
  const grid = listing?.view === "grid";
  // The grid has no rows to settle on.
  useEffect(() => {
    if (grid) onSnapOffsets?.(undefined);
  }, [grid, onSnapOffsets]);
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
    if (!onSnapOffsets || grid) return;
    const offsets: number[] = [];
    let y = listY.current + listTop.current;
    for (const entry of entries) {
      const height = rowHeights.current.get(boardEntryKey(entry));
      if (height === undefined) return;
      offsets.push(Math.max(0, Math.round(y)));
      y += height;
    }
    onSnapOffsets(offsets);
  }, [entries, grid, onSnapOffsets]);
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
  const isSelected = useCallback(
    (item: BoardEntry) =>
      listing
        ? listing.selectedDotId === (item.kind === "bot" ? item.id : projectCoordinatorId(item.id))
        : isCurrentSelection(item, data, destination),
    [data, destination, listing],
  );
  const renderRow = useCallback(
    ({ item, drag, isActive }: DraggableRenderItemInfo<BoardEntry>) => (
      <BoardRow
        entry={item}
        data={data}
        selected={isSelected(item)}
        open={open}
        drag={drag}
        isActive={isActive}
        onRowHeight={rowHeight}
        roster={roster}
        team={listing?.team}
      />
    ),
    [data, isSelected, listing?.team, open, rowHeight, roster],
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
        <View style={styles.headerSpacer} />
        {listing ? <ViewToggle listing={listing} touch={compact} /> : null}
        {(newBot || newProject || openTools) && (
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
              {newProject && (
                <DropdownMenuItem onSelect={newProject} testID="bot-board-new-project">
                  {t("New project")}
                </DropdownMenuItem>
              )}
              {openTools && (
                <DropdownMenuItem onSelect={openTools} testID="bots-next-open-amble-tools">
                  {t("Amble tools")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </View>
      {!entries.length && (
        <Text style={styles.secondary}>{t("Add a bot or a project to get started.")}</Text>
      )}
      {grid ? (
        <View style={styles.grid} role="list" testID="bot-board-grid">
          {/* A Bot in two projects is one cell; rows are dragged into order in the list. */}
          {entries.map((entry) =>
            entry.kind === "bot" && entry.repeat ? null : (
              <BoardTile
                key={boardEntryKey(entry)}
                entry={entry}
                data={data}
                selected={isSelected(entry)}
                open={open}
                roster={roster}
                team={listing?.team}
              />
            ),
          )}
        </View>
      ) : (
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
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[0.5] },
  header: {
    flexDirection: "row",
    alignItems: "center",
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
  headerSpacer: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  // Three across the 260 point column, four on a phone.
  tileCell: { flexBasis: 72, flexGrow: 1, minWidth: 0, maxWidth: 104 },
  tile: {
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: 76,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  tileName: {
    alignSelf: "stretch",
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  tileState: {
    alignSelf: "stretch",
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  tooltip: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  dot: (bucket: SidebarStateBucket) => ({
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[2],
    borderColor: theme.colors.surface0,
    backgroundColor: getStatusDotColor({ theme, bucket }) ?? "transparent",
  }),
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
  memberCell: { paddingLeft: theme.spacing[6] },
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
