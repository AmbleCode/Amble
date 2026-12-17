import { ChordsBotBadges } from "../extensions/index";
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type PressableStateCallbackType, type View as ViewType } from "react-native";
import { useBotsStrings, type BotsT } from "../kit/strings";
import { StatusIcon } from "@/components/status-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { botsWorkspaceTarget, type DotsData } from "../model";
import { DotMascot } from "../mascot";
import { UnreadDot } from "../unread-dot";
import { botChatLabel } from "../project-board/model";
import { useBotHeadingFoldStore } from "../project-headings/folded-store";
import { ProjectHeadingRow, type ProjectHeadingActions } from "../project-headings/heading-row";
import { projectHeadings, type ProjectHeading } from "../project-headings/model";
import { useChordsStyles } from "../styles";
import type { HubItem, HubSummary } from "./hub-model";
import { hubStyles } from "./hub-styles";
import type { BotRowFacts } from "./row-facts-model";
import { moveRosterFocus } from "./roster-model";
import {
  BotMenu,
  FactsText,
  ReasonLine,
  hubStatusBucket,
  reasonText,
  type AssignProject,
} from "./roster-parts";
import { rosterStyles } from "./roster-styles";
import { chatDateLabel } from "./team-chats-model";
import { FactsRevealed, useRowHighlight } from "./row-highlight";

export interface RosterHandlers {
  selectDot(id: string): void;
  editDot(id: string): void;
  viewWorkspace?(id: string): void;
  assignProject?: AssignProject;
  toggleSchedule?(dotId: string, paused: boolean): void;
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

const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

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

function summaryLines(t: BotsT, item: HubItem, name: string) {
  const chatTitle = item.chat ? botChatLabel(item.chat.title, name, t) : null;
  const secondary = item.draft
    ? t("Draft: {{text}}", { text: item.draft })
    : (chatTitle ?? t("Start a conversation"));
  const time =
    item.bucket === "ready" && !item.draft && item.chat ? chatDateLabel(item.chat.createdAt) : null;
  return { secondary, time };
}

function PetCard({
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
}) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const { dot } = item;
  const highlight = useRowHighlight();
  const keyboard = highlight.focused;
  const name = botName(dot, t("Unnamed bot"));
  const reason = reasonText(t, item);
  const { secondary, time } = summaryLines(t, item, name);
  const open = useCallback(() => handlers.selectDot(dot.id), [handlers, dot.id]);
  const icon = item.status ? item.status.bucket : hubStatusBucket(item.reason);
  const setRef = useRefSetter(refs, slot);
  const keys = useMemo(() => ({ onKeyDown: onKeyDown(index) }), [onKeyDown, index]);
  const label = t("Open bot: {{name}}. {{status}}", {
    name,
    status: reason ?? t("At rest"),
  });
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      rosterStyles.card,
      selected && rosterStyles.cardSelected,
      pressed && styles.selected,
      keyboard && rosterStyles.cardFocused,
    ],
    [keyboard, selected, styles],
  );
  return (
    <View style={rosterStyles.cardFrame} testID={`bot-${dot.id}`}>
      <PressHighlight
        ref={setRef}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={selected ? SELECTED : UNSELECTED}
        onPress={open}
        onFocus={highlight.onFocus}
        onBlur={highlight.onBlur}
        onHoverIn={highlight.onHoverIn}
        onHoverOut={highlight.onHoverOut}
        style={style}
        {...keys}
      >
        <View testID={`bot-status-${dot.id}-${icon ?? "done"}`} style={rosterStyles.faceWrap}>
          <StatusIcon statusBucket={icon} size={48} backdrop="surface1">
            <DotMascot identity={dot.id} size={48} />
          </StatusIcon>
          {unread ? <UnreadDot testID={`bot-unread-${dot.id}`} /> : null}
        </View>
        <View style={rosterStyles.cardBody}>
          <Text style={rosterStyles.cardName} numberOfLines={2} ellipsizeMode="tail">
            {name}
          </Text>
          {reason ? <ReasonLine item={item} text={reason} /> : null}
          {selected ? (
            <Text style={styles.botRowSecondary}>
              {t("botsPets.roster.current", { defaultValue: "Current bot" })}
            </Text>
          ) : null}
          <Text style={styles.botRowSecondary} numberOfLines={1} ellipsizeMode="tail">
            {secondary}
            {time ? ` · ${time}` : ""}
          </Text>
          <FactsRevealed.Provider value={highlight.revealed}>
            <FactsText dotId={dot.id} facts={facts} />
          </FactsRevealed.Provider>
          <ChordsBotBadges dot={dot} chats={item.chat ? [item.chat] : []} location="overview" />
        </View>
      </PressHighlight>
      <View style={rosterStyles.cardMenu}>
        <BotMenu
          dotId={dot.id}
          name={name}
          canViewWorkspace={Boolean(botsWorkspaceTarget(data, dot))}
          viewWorkspace={handlers.viewWorkspace}
          editDot={handlers.editDot}
          facts={facts}
          projects={data.projects}
          assignProject={handlers.assignProject}
          toggleSchedule={handlers.toggleSchedule}
        />
      </View>
    </View>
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
}) {
  if (!items.length) return null;
  return (
    <View style={hubStyles.section} testID={testID}>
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
        <View style={rosterStyles.grid}>
          {items.map((item, index) => (
            <PetCard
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
  viewWorkspace,
  assignProject,
  toggleSchedule,
  headingActions,
}: RosterProps) {
  const { t } = useBotsStrings();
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
    () => ({ selectDot, editDot, viewWorkspace, assignProject, toggleSchedule }),
    [selectDot, editDot, viewWorkspace, assignProject, toggleSchedule],
  );
  const shared = { selectedDotId, unreadBotIds, facts, data, handlers, refs, onKeyDown };
  const total = hub.needs.length + hub.working.length + hub.ready.length;
  return (
    <View style={rosterStyles.tray} testID="bot-roster">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("botsPets.roster.yourBots", { defaultValue: "Your Bots" })}
        </Text>
        <Text style={hubStyles.sectionCount}>{total}</Text>
      </View>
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
