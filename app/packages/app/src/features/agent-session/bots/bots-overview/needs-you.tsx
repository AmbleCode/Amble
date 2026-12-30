import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useBotsStrings } from "../kit/strings";
import { Button } from "@/components/ui/button";
import type { DotChat } from "../model";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { useChordsStyles } from "../styles";
import { useSessionStore } from "@/stores/session-store";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { HubItem } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { ApprovalIcon, ReasonLine, actionLabel, reasonText } from "./roster-parts";
import { getDeviceTasksDone } from "./tasks-done";
import { canMarkDone, splitTasks, taskDoneKey } from "./tasks-model";
import type { TeamChat } from "./team-chats-model";
import { WaitingAnswers } from "./waiting-answers";

const ClearIcon = withUnistyles(CircleCheck, (theme) => ({ color: theme.colors.statusSuccess }));

/** One entry in Needs you: a Bot, or a project room whose Coordinator is waiting. */
interface NeedsEntry {
  key: string;
  item: HubItem;
  /** The name shown: the Bot's, or the project's for a room. */
  name: string;
  open(): void;
  openLabel: string;
  testID: string;
}

type RankedEntry = NeedsEntry & { doneKey: string; reason: HubItem["reason"] };

/** When each entry's conversation last moved, as one string so the subscription stays stable. */
function useRankedEntries(entries: readonly NeedsEntry[]): RankedEntry[] {
  const activity = useSessionStore((state) =>
    entries
      .map(({ item }) => {
        const agent = state.sessions[item.chat?.serverId ?? ""]?.agents.get(
          item.chat?.agentId ?? "",
        );
        return agent?.updatedAt.getTime() ?? 0;
      })
      .join(","),
  );
  return useMemo(() => {
    const times = activity.split(",");
    return entries.map((entry, index) => ({
      ...entry,
      reason: entry.item.reason,
      doneKey: taskDoneKey(
        `${entry.key}:${entry.item.chat?.draftId ?? ""}`,
        Number(times[index] ?? 0),
      ),
    }));
  }, [entries, activity]);
}

function MarkDone({ entry }: { entry: RankedEntry }) {
  const { t } = useBotsStrings();
  const mark = useCallback(() => void getDeviceTasksDone().add(entry.doneKey), [entry.doneKey]);
  return (
    <Button
      size="sm"
      variant="ghost"
      style={hubStyles.needsAction}
      textStyle={hubStyles.needsActionText}
      onPress={mark}
      testID={`bot-task-done-${entry.key}`}
    >
      {t("Mark done")}
    </Button>
  );
}

function DoneRow({ entry }: { entry: RankedEntry }) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const restore = useCallback(
    () => void getDeviceTasksDone().remove(entry.doneKey),
    [entry.doneKey],
  );
  return (
    <View style={hubStyles.needsHead}>
      <View style={hubStyles.needsText}>
        <Text style={styles.botRowSecondary} numberOfLines={1}>
          {entry.name}
        </Text>
      </View>
      <Button size="sm" variant="ghost" onPress={restore} testID={`bot-task-restore-${entry.key}`}>
        {t("Not yet")}
      </Button>
    </View>
  );
}

function TaskGroup({
  title,
  entries,
  chats,
}: {
  title: string | null;
  entries: readonly RankedEntry[];
  chats: readonly DotChat[];
}) {
  const styles = useChordsStyles();
  if (!entries.length) return null;
  return (
    <>
      {title ? <Text style={styles.botRowSecondary}>{title}</Text> : null}
      <View style={hubStyles.needsCard}>
        {entries.map((entry, index) => (
          <View key={entry.key} style={index > 0 ? hubStyles.needsDivider : undefined}>
            <NeedsRow entry={entry} chats={chats} />
          </View>
        ))}
      </View>
    </>
  );
}

function NeedsRow({ entry, chats }: { entry: RankedEntry; chats: readonly DotChat[] }) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const { item, name } = entry;
  const reason = reasonText(t, item);
  const chatTitle = item.chat ? botChatLabel(item.chat.title, item.dot.name.trim(), t) : null;
  // On a phone the buttons are a row of their own. Leaving it to flex wrapping held on the web,
  // but on the iPhone they stayed beside the text and crushed it to a letter wide.
  const compact = useIsCompactFormFactor();
  const actions = (
    <View style={compact ? hubStyles.needsActionsBelow : hubStyles.needsActions}>
      <Button
        size="sm"
        variant="outline"
        style={hubStyles.needsAction}
        textStyle={hubStyles.needsActionText}
        onPress={entry.open}
        accessibilityLabel={reason ? `${entry.openLabel}. ${reason}` : entry.openLabel}
        testID={`${entry.testID}-open`}
      >
        {actionLabel(t, item)}
      </Button>
      {canMarkDone(item.reason) ? <MarkDone entry={entry} /> : null}
    </View>
  );
  return (
    <View style={hubStyles.needsEntry} testID={entry.testID}>
      <View style={compact ? hubStyles.needsHeadCompact : hubStyles.needsHead}>
        <DotMascot identity={item.dot.id} size={32} />
        <View style={compact ? hubStyles.needsTextCompact : hubStyles.needsText}>
          <Text style={styles.botRowName} numberOfLines={1} ellipsizeMode="tail">
            {name}
          </Text>
          {reason ? <ReasonLine item={item} text={reason} /> : null}
          {chatTitle ? (
            <Text style={styles.botRowSecondary} numberOfLines={1} ellipsizeMode="tail">
              {chatTitle}
            </Text>
          ) : null}
        </View>
        {compact ? null : actions}
      </View>
      {compact ? actions : null}
      {/* Same in-place answers as before: closed until opened, so browsing answers nothing. */}
      <WaitingAnswers item={item} chats={chats} />
    </View>
  );
}

/** What waits on the Needs you screen. */
export interface PendingApprovals {
  count: number;
  open(): void;
}

function ApprovalsRow({ approvals }: { approvals: PendingApprovals }) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  return (
    <View style={hubStyles.clear} testID="bot-hub-approvals">
      <ApprovalIcon size={22} />
      <View style={hubStyles.clearText}>
        <Text style={styles.botRowName}>
          {t("{{count}} waiting on you", { count: approvals.count })}
        </Text>
      </View>
      <Button size="sm" variant="outline" onPress={approvals.open} testID="bot-hub-approvals-open">
        {t("Review")}
      </Button>
    </View>
  );
}

/**
 * What needs the person, first on the Bots home: Bots and project rooms that reported they are
 * waiting for an approval or that their last run failed. Each row opens its chat; waiting requests
 * can be answered in place through the shared pending-input owner. With nothing waiting it says so.
 */
export function NeedsYou({
  needs,
  teams,
  chats,
  hasBots,
  known,
  approvals,
  selectDot,
  openProject,
}: {
  needs: readonly HubItem[];
  teams: readonly TeamChat[];
  chats: readonly DotChat[];
  hasBots: boolean;
  /** Whether the computer has said what its Bots are doing. */
  known: boolean;
  approvals?: PendingApprovals;
  selectDot(id: string): void;
  openProject?(id: string): void;
}) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const select = useCallback((id: string) => () => selectDot(id), [selectDot]);
  const entries = useMemo((): NeedsEntry[] => {
    const unnamed = t("Unnamed bot");
    const bots = needs.map((item) => {
      const name = item.dot.name.trim() || unnamed;
      return {
        key: item.dot.id,
        item,
        name,
        open: select(item.dot.id),
        openLabel: t("Open bot: {{name}}", { name }),
        testID: `bot-needs-${item.dot.id}`,
      };
    });
    const rooms = openProject
      ? teams.flatMap((team): NeedsEntry[] => {
          if (team.bucket !== "needs" || !team.coordinator) return [];
          const name = team.project.name.trim() || t("Untitled project");
          return [
            {
              key: `project:${team.project.id}`,
              item: { ...team, dot: team.coordinator },
              name,
              open: () => openProject(team.project.id),
              openLabel: t("Open project {{name}}", { name }),
              testID: `bot-needs-project-${team.project.id}`,
            },
          ];
        })
      : [];
    // Approvals before failures, as the hub orders Bots.
    return [...bots, ...rooms].sort(
      (a, b) => Number(a.item.reason === "failed") - Number(b.item.reason === "failed"),
    );
  }, [needs, teams, openProject, select, t]);
  const store = getDeviceTasksDone();
  const done = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const ranked = useRankedEntries(entries);
  const tasks = splitTasks(ranked, done);
  const open = tasks.now.length + tasks.today.length;
  const finished = tasks.done.length ? (
    <View testID="bot-hub-done">
      <Text style={styles.botRowSecondary}>{t("Done")}</Text>
      {tasks.done.map((entry) => (
        <DoneRow key={entry.key} entry={entry} />
      ))}
    </View>
  ) : null;
  const pending = approvals?.count ? <ApprovalsRow approvals={approvals} /> : null;
  if (!hasBots) return pending;
  if (!open) {
    if (pending || !known)
      return (
        <>
          {pending}
          {finished}
        </>
      );
    return (
      <>
        <View style={hubStyles.clear} testID="bot-hub-clear">
          <ClearIcon size={22} />
          <View style={hubStyles.clearText}>
            <Text style={styles.botRowName}>{t("You're all caught up")}</Text>
            <Text style={styles.botRowSecondary}>{t("Approvals and problems show here.")}</Text>
          </View>
        </View>
        {finished}
      </>
    );
  }
  // The groups are named only when there are two of them to tell apart.
  const both = tasks.now.length > 0 && tasks.today.length > 0;
  return (
    <View style={hubStyles.section} testID="bot-hub-needs">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("Needs you")}
        </Text>
        <Text style={hubStyles.sectionCount}>{open}</Text>
      </View>
      <TaskGroup title={both ? t("Now") : null} entries={tasks.now} chats={chats} />
      <TaskGroup title={both ? t("Today") : null} entries={tasks.today} chats={chats} />
      {pending}
      {finished}
    </View>
  );
}
