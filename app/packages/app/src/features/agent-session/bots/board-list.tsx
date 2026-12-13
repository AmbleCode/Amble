import { useCallback, useContext, useMemo, useRef, useState, type ReactElement } from "react";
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
/** Phones draw larger faces in the new layout, so a row does not read as empty space. */
const PHONE_AVATAR = 44;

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
export function GroupAvatar({
  identities,
  size = AVATAR,
}: {
  identities: readonly string[];
  size?: number;
}) {
  const shown = identities.slice(0, 4);
  const cell = Math.round(size * (shown.length > 1 ? 0.47 : 0.72));
  return (
    <View style={styles.groupAvatar(size)} testID="bot-group-avatar">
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
  size: number,
) {
  if (entry.kind === "bot") {
    const name = entry.dot.name.trim() || t("Unnamed bot");
    return {
      name,
      secondary: botSecondary(entry, data, name, detail, t),
      avatar: <DotMascot identity={entry.dot.id} size={size} />,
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
    avatar: <GroupAvatar identities={members.map((dot) => dot.id)} size={size} />,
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
  if (frame) return frame(children);
  if (!roster || entry.kind !== "bot") return children;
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
  phone,
}: {
  entry: BoardEntry;
  name: ReturnType<typeof rowContent>["name"];
  secondary: ReturnType<typeof rowContent>["secondary"];
  avatar: ReturnType<typeof rowContent>["avatar"];
  detail: BotTileDetail | undefined;
  bucket: BotTileDetail["bucket"] | undefined;
  selected: boolean;
  /** Name and date share a line, and the role follows the status, to keep a phone row short. */
  phone: boolean;
}) {
  const role = detail ? (entry as { dot: Dot }).dot.identity?.trim() : undefined;
  const time = entry.latest ? new Date(entry.latest.createdAt).toLocaleDateString() : null;
  const label = (
    <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
      {name}
    </Text>
  );
  const date = time ? (
    <Text style={styles.time} numberOfLines={1}>
      {time}
    </Text>
  ) : null;
  return (
    <>
      <View style={styles.avatarSlot(phone ? PHONE_AVATAR : AVATAR)}>
        {avatar}
        {bucket ? <View style={styles.dot(bucket)} testID={`bot-board-dot-${entry.id}`} /> : null}
      </View>
      <View style={styles.body}>
        {phone ? (
          <View style={styles.nameLine}>
            <View style={styles.body}>{label}</View>
            {date}
          </View>
        ) : (
          label
        )}
        <Text style={styles.secondary} numberOfLines={1}>
          {phone && role ? `${secondary} · ${role}` : secondary}
        </Text>
        {role && !phone ? (
          <Text style={styles.secondary} numberOfLines={1}>
            {role}
          </Text>
        ) : null}
        {detail?.extra ?? null}
      </View>
      {phone ? null : date}
    </>
  );
}

/** A row's outer cell: a team's Bots step in on a wide window, and stay on one rail on a phone. */
function cellStyle(member: boolean, phone: boolean, menu: boolean) {
  if (!phone) return [styles.cell, member && styles.memberCell];
  // Room for the "More" button other rows have, so every date ends on one line.
  return [styles.cell, !menu && styles.noMenuCell];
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
  const phone = useIsCompactFormFactor() && Boolean(team);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      (hovered || pressed) && styles.rowHovered,
      // A phone's list is not beside its chat, so no row stays marked there.
      selected && !phone && styles.rowSelected,
      isActive && styles.rowDragging,
    ],
    [hovered, selected, isActive, phone],
  );
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const detailOf = useContext(BotTileDetails);
  const detail = entry.kind === "bot" ? detailOf?.(entry.id) : undefined;
  // A team row carries its Coordinator's status dot, as the Coordinator has no row of its own.
  const bucket =
    entry.kind === "bot" ? detail?.bucket : detailOf?.(projectCoordinatorId(entry.id))?.bucket;
  const project = entry.kind === "project" ? entry.project : null;
  const summary = useMemo(() => (project ? projectSummary(data, project) : null), [data, project]);
  const { name, secondary, avatar } = rowContent(
    entry,
    data,
    summary,
    t,
    detail,
    Boolean(team),
    phone ? PHONE_AVATAR : AVATAR,
  );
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
        selected={selected && !phone}
        phone={phone}
      />
    </PressHighlight>
  );
  return (
    <View
      onLayout={layout}
      style={cellStyle(member, phone, Boolean(detail?.frame ?? roster))}
      role={team ? "listitem" : undefined}
      testID={`bot-board-row-${rowTestSuffix(entry)}`}
    >
      <RowMenu entry={entry} frame={detail?.frame} roster={roster}>
        {rowButton}
      </RowMenu>
    </View>
  );
}

/** "Messages", the phone's tool buttons and "+". A phone's heading is the screen's title. */
function BoardHeader({
  note,
  phone,
  selected,
  showOverview,
  newBot,
  newProject,
  openTools,
  actions,
}: {
  note?: string;
  phone: boolean;
  selected: boolean;
  showOverview?(): void;
  newBot?(): void;
  newProject?(): void;
  openTools?(): void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const overviewState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={[styles.header, compact && styles.touchTarget]}>
      <PressHighlight
        accessibilityRole={showOverview ? "button" : "header"}
        accessibilityLabel={showOverview ? t("Messages overview") : undefined}
        accessibilityState={overviewState}
        disabled={!showOverview}
        onPress={showOverview}
        style={[styles.headingButton, compact && styles.touchTarget, phone && styles.phoneHeading]}
        testID="bot-board-overview"
      >
        <Text style={[styles.heading, phone && styles.phoneTitle]}>{t("Messages")}</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </PressHighlight>
      <View style={styles.headerEnd}>
        {actions}
        {(newBot || newProject || openTools) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              accessibilityRole="button"
              accessibilityLabel={t("Add bot or project")}
              style={[styles.add, compact && styles.touchTarget, phone && styles.phoneAdd]}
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
  headerActions,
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
  /** The new layout's changes to the list; the current layout passes none. */
  listing?: BoardListing;
  /** Opens the Amble tools menu (projects, spaces, call, backups, settings). */
  openTools?(): void;
  /** Buttons beside "+", for a phone, which has no foot under its list. */
  headerActions?: ReactNode;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const entries = useMemo(() => boardEntries(data, listing), [data, listing]);
  const phone = compact && Boolean(listing);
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
      />
    ),
    [data, destination, listing, open, rowHeight, roster],
  );
  return (
    <View style={styles.list} testID="bot-board" onLayout={listLayout}>
      <BoardHeader
        note={listing?.note}
        phone={phone}
        selected={destination === "bots"}
        showOverview={showOverview}
        newBot={newBot}
        newProject={newProject}
        openTools={openTools}
        actions={headerActions}
      />
      {!entries.length && (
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
  headerEnd: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  phoneHeading: { paddingHorizontal: 0 },
  phoneTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.xl },
  phoneAdd: { borderRadius: theme.borderRadius.full, backgroundColor: theme.colors.surface2 },
  noMenuCell: { paddingRight: 44 + theme.spacing[0.5] },
  nameLine: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  note: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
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
  avatarSlot: (size: number) => ({ width: size, height: size }),
  groupAvatar: (size: number) => ({
    width: size,
    height: size,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    alignContent: "center",
    borderRadius: size / 2,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  }),
  emptyGroup: { width: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.border },
  body: { flex: 1, minWidth: 0 },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  nameSelected: { fontWeight: theme.fontWeight.medium },
  secondary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  time: { flexShrink: 0, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
