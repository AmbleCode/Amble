import { ChordsBotBadges } from "../extensions/index";
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type StyleProp, type View as ViewType, type ViewStyle } from "react-native";
import { MenuHint, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useBotsStrings, type BotsT } from "../kit/strings";
import type { DotsData } from "../model";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { useBotHeadingFoldStore } from "../project-headings/folded-store";
import { ProjectHeadingRow, type ProjectHeadingActions } from "../project-headings/heading-row";
import { projectHeadings, type ProjectHeading } from "../project-headings/model";
import { gridCell, gridStyles } from "./grid-styles";
import type { HubItem, HubSummary } from "./hub-model";
import { hubStyles } from "./hub-styles";
import type { BotRowFacts } from "./row-facts-model";
import { moveRosterFocus } from "./roster-model";
import { BotMenu, factLines, reasonText, type AssignProject } from "./roster-parts";
import { rosterStyles } from "./roster-styles";
import { chatDateLabel } from "./team-chats-model";
import { BotGridTile, type TileMenuProps } from "./tile";
import { useTileMerge, type ReorderTiles, type TileMerge } from "./tile-merge";
import { tileSignal, type TileSignal } from "./tile-model";

export interface RosterHandlers {
  selectDot(id: string): void;
  editDot(id: string): void;
  assignProject?: AssignProject;
  toggleSchedule?(dotId: string, paused: boolean): void;
  /** Starts a group from this Bot's menu; the other members are picked next. */
  startGroupWith?(botId: string): void;
}

interface RosterProps extends RosterHandlers {
  data: DotsData;
  hub: HubSummary;
  facts: ReadonlyMap<string, BotRowFacts>;
  selectedDotId?: string | null;
  /** Bots whose chat moved on since last seen here. */
  unreadBotIds?: ReadonlySet<string>;
  /** What a project heading can do; without it headings only fold. */
  headingActions?: ProjectHeadingActions;
  /** Says "Your Bots" above the grid, where something else comes before it. */
  titled?: boolean;
  /** One Bot was held over another; absent, tiles cannot be dragged. */
  mergeBots?(source: string, target: string): void;
  /** One Bot was let go beside another; needs `mergeBots`, which makes the tiles draggable. */
  reorderBots?: ReorderTiles;
}
const NO_UNREAD: ReadonlySet<string> = new Set();

/**
 * One drawn pet. A bot in several projects is drawn under each, so a pet's place on screen, not its
 * bot, is what the keyboard moves between.
 */
interface Slot {
  key: string;
  item: HubItem;
}
const slotKey = (heading: string | null, dotId: string) =>
  heading === null ? dotId : `${heading}/${dotId}`;
const slotsOf = (items: readonly HubItem[], heading: string | null = null): Slot[] =>
  items.map((item) => ({ key: slotKey(heading, item.dot.id), item }));

interface RosterKeyEvent {
  key: string;
  preventDefault(): void;
}
interface FocusRefs {
  current: Map<string, ViewType | null>;
}
type KeyFactory = (index: number) => (event: RosterKeyEvent) => void;

function useRosterKeys(slots: readonly Slot[], refs: FocusRefs): KeyFactory {
  return useCallback(
    (index: number) => (event: RosterKeyEvent) => {
      const next = moveRosterFocus(event.key, index, slots.length);
      if (next === null) return;
      event.preventDefault();
      const target = slots[next];
      if (!target) return;
      (refs.current.get(target.key) as unknown as HTMLElement | null)?.focus?.();
    },
    [slots, refs],
  );
}

function useRefSetter(refs: FocusRefs, id: string) {
  return useCallback(
    (node: ViewType | null) => {
      if (node) refs.current.set(id, node);
      else refs.current.delete(id);
    },
    [refs, id],
  );
}

function botName(dot: HubItem["dot"], unnamed: string): string {
  return dot.name.trim() || unnamed;
}

/** The dot, in words. */
function signalText(t: BotsT, item: HubItem, signal: TileSignal): string | null {
  if (signal === "offline") return t("Offline");
  if (signal === "limit") return t("Over your cost warning");
  if (signal === "done") return t("Finished, not seen yet");
  return reasonText(t, item);
}

function summaryLines(t: BotsT, item: HubItem, name: string) {
  const chatTitle = item.chat ? botChatLabel(item.chat.title, name, t) : null;
  const secondary = item.draft
    ? t("Draft: {{text}}", { text: item.draft })
    : (chatTitle ?? t("Start a conversation"));
  const time =
    item.bucket === "ready" && !item.draft && item.chat ? chatDateLabel(item.chat.createdAt) : null;
  return { secondary, time };
}

function RosterTile({
  item,
  slot,
  index,
  selected,
  unread,
  facts,
  data,
  handlers,
  refs,
  onKeyDown,
  faceSize,
  cellStyle,
  merge,
}: {
  item: HubItem;
  slot: string;
  index: number;
  selected: boolean;
  unread?: boolean;
  facts?: BotRowFacts;
  data: DotsData;
  handlers: RosterHandlers;
  refs: FocusRefs;
  onKeyDown: KeyFactory;
  faceSize: number;
  cellStyle: StyleProp<ViewStyle>;
  merge: TileMerge | null;
}) {
  const { t } = useBotsStrings();
  const { dot } = item;
  const name = botName(dot, t("Unnamed bot"));
  const signal = tileSignal(item, facts);
  const status = signalText(t, item, signal);
  const open = useCallback(() => handlers.selectDot(dot.id), [handlers, dot.id]);
  const startGroupWith = handlers.startGroupWith;
  const group = useCallback(() => startGroupWith?.(dot.id), [startGroupWith, dot.id]);
  const setRef = useRefSetter(refs, slot);
  const keys = useMemo(() => onKeyDown(index), [onKeyDown, index]);
  const label = [
    t("Open bot: {{name}}. {{status}}", { name, status: status ?? t("At rest") }),
    unread ? t("Unread") : null,
  ]
    .filter(Boolean)
    .join(". ");
  const header = useMemo(() => {
    const { secondary, time } = summaryLines(t, item, name);
    // A limit's status line is also its first fact, said once.
    const lines = [
      ...new Set([status, time ? `${secondary} · ${time}` : secondary, ...factLines(t, facts)]),
    ].filter((line): line is string => Boolean(line));
    return (
      <View testID={`bot-tile-facts-${dot.id}`}>
        {lines.map((line) => (
          <MenuHint key={line}>{line}</MenuHint>
        ))}
        <ChordsBotBadges dot={dot} chats={item.chat ? [item.chat] : []} location="overview" />
        <MenuSeparator />
      </View>
    );
  }, [t, item, name, status, facts, dot]);
  const moreItems = useMemo(
    () =>
      startGroupWith ? (
        <MenuItem onSelect={group} testID={`bot-roster-group-${dot.id}`}>
          {t("Start a group with {{name}}", { name })}
        </MenuItem>
      ) : null,
    [startGroupWith, group, dot.id, name, t],
  );
  const menu = useCallback(
    (props: TileMenuProps) => (
      <BotMenu
        dot={dot}
        dotId={dot.id}
        name={name}
        editDot={handlers.editDot}
        facts={facts}
        projects={data.projects}
        assignProject={handlers.assignProject}
        toggleSchedule={handlers.toggleSchedule}
        header={header}
        moreItems={moreItems}
        menu={props}
      />
    ),
    [dot, name, handlers, facts, data.projects, header, moreItems],
  );
  const face = useMemo(() => <DotMascot identity={dot.id} size={faceSize} />, [dot.id, faceSize]);
  return (
    <BotGridTile
      testID={`bot-${dot.id}`}
      botId={dot.id}
      slot={slot}
      name={name}
      label={label}
      face={face}
      faceSize={faceSize}
      signal={signal}
      unreadTestID={unread ? `bot-unread-${dot.id}` : null}
      selected={selected}
      cellStyle={cellStyle}
      onOpen={open}
      menu={menu}
      merge={merge}
      setRef={setRef}
      onKeyDown={keys}
    />
  );
}

function GridSection({
  title,
  items,
  offset,
  testID,
  heading,
  headingKey = null,
  folded,
  bare,
  selectedDotId,
  unreadBotIds,
  facts,
  data,
  handlers,
  refs,
  onKeyDown,
  faceSize,
  cellStyle,
  merge,
}: {
  title: string;
  items: readonly HubItem[];
  offset: number;
  testID: string;
  /** A project heading in place of the plain title. */
  heading?: ReactNode;
  headingKey?: string | null;
  folded?: boolean;
  /** No heading: the cards sit directly under the section's own title. */
  bare?: boolean;
  selectedDotId?: string | null;
  unreadBotIds?: ReadonlySet<string>;
  facts: ReadonlyMap<string, BotRowFacts>;
  data: DotsData;
  handlers: RosterHandlers;
  refs: FocusRefs;
  onKeyDown: KeyFactory;
  faceSize: number;
  cellStyle: StyleProp<ViewStyle>;
  merge: TileMerge | null;
}) {
  if (!items.length) return null;
  const carries = items.some((item) => item.dot.id === merge?.dragId);
  return (
    <View style={[hubStyles.section, carries && gridStyles.raised]} testID={testID}>
      {bare
        ? null
        : (heading ?? (
            <View style={hubStyles.sectionHeader}>
              <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
                {title}
              </Text>
              <Text style={hubStyles.sectionCount}>{items.length}</Text>
            </View>
          ))}
      {folded ? null : (
        <View style={gridStyles.grid}>
          {items.map((item, index) => (
            <RosterTile
              key={item.dot.id}
              item={item}
              slot={slotKey(headingKey, item.dot.id)}
              index={offset + index}
              selected={item.dot.id === selectedDotId}
              unread={unreadBotIds?.has(item.dot.id) ?? false}
              facts={facts.get(item.dot.id)}
              data={data}
              handlers={handlers}
              refs={refs}
              onKeyDown={onKeyDown}
              faceSize={faceSize}
              cellStyle={cellStyle}
              merge={merge}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * The resting bots under their project headings, each foldable on this device. The keyboard position
 * of a heading's first pet counts only the unfolded headings before it.
 */
function useHeadingSections(
  headings: readonly ProjectHeading[] | null,
  start: number,
  actions: ProjectHeadingActions | undefined,
) {
  const foldedKeys = useBotHeadingFoldStore((state) => state.folded);
  const toggle = useBotHeadingFoldStore((state) => state.toggle);
  return useMemo(() => {
    if (!headings) return null;
    const shown = headings.flatMap((heading) => (heading.project ? [heading.project.id] : []));
    let offset = start;
    return headings.map((heading) => {
      const folded = foldedKeys.includes(heading.key);
      const section = {
        heading,
        folded,
        offset,
        row: (
          <ProjectHeadingRow
            heading={heading}
            folded={folded}
            toggle={toggle}
            shown={shown}
            actions={actions}
          />
        ),
      };
      if (!folded) offset += heading.items.length;
      return section;
    });
  }, [headings, start, actions, foldedKeys, toggle]);
}

/**
 * Your Bots: every Bot as an equal pet card, in the hub's order (Needs you, then Working, then the
 * rest). Status comes from each Bot's own agent report, written as text with a mark. Resting Bots
 * that belong to projects sit under their project headings, which still fold, move, open the room
 * and edit the project. Arrow keys, Home and End move between cards in reading order.
 */
export function PetsRoster({
  data,
  hub,
  facts,
  selectedDotId,
  unreadBotIds = NO_UNREAD,
  selectDot,
  editDot,
  assignProject,
  toggleSchedule,
  headingActions,
  titled = false,
  startGroupWith,
  mergeBots,
  reorderBots,
}: RosterProps) {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const merge = useTileMerge(mergeBots ?? null, reorderBots ?? null);
  const workingEnd = hub.needs.length + hub.working.length;
  const headings = useMemo(
    () => projectHeadings(hub.ready, data.projects ?? []),
    [hub.ready, data.projects],
  );
  const sections = useHeadingSections(headings, workingEnd, headingActions);
  // Bots that need the person or are working stay in the first group, where folding cannot hide them.
  const lead = useMemo(
    () =>
      sections ? [...hub.needs, ...hub.working] : [...hub.needs, ...hub.working, ...hub.ready],
    [sections, hub.needs, hub.working, hub.ready],
  );
  const slots = useMemo(() => {
    const resting = sections
      ? sections.flatMap(({ heading, folded }) =>
          folded ? [] : slotsOf(heading.items, heading.key),
        )
      : [];
    return [...slotsOf(lead), ...resting];
  }, [sections, lead]);
  const refs = useRef(new Map<string, ViewType | null>());
  const onKeyDown = useRosterKeys(slots, refs);
  const handlers = useMemo<RosterHandlers>(
    () => ({ selectDot, editDot, assignProject, toggleSchedule, startGroupWith }),
    [selectDot, editDot, assignProject, toggleSchedule, startGroupWith],
  );
  const total = hub.needs.length + hub.working.length + hub.ready.length;
  const cell = gridCell(compact, total);
  const shared = {
    selectedDotId,
    unreadBotIds,
    facts,
    data,
    handlers,
    refs,
    onKeyDown,
    faceSize: cell.faceSize,
    cellStyle: cell.style,
    merge,
  };
  return (
    <View
      style={[
        rosterStyles.tray,
        compact && !titled && rosterStyles.underHeader,
        merge?.dragId && gridStyles.raised,
      ]}
      testID="bot-roster"
    >
      {titled ? (
        <View style={hubStyles.sectionHeader}>
          <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
            {t("botsPets.roster.yourBots", { defaultValue: "Your Bots" })}
          </Text>
          <Text style={hubStyles.sectionCount}>{total}</Text>
        </View>
      ) : null}
      <GridSection title="" bare items={lead} offset={0} testID="bot-hub-bots" {...shared} />
      {sections?.map(({ heading, folded, offset, row }) => (
        <GridSection
          key={heading.key}
          title=""
          heading={row}
          headingKey={heading.key}
          folded={folded}
          items={heading.items}
          offset={offset}
          testID="bot-hub-ready"
          {...shared}
        />
      ))}
    </View>
  );
}
