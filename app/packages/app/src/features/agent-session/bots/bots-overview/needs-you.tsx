import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { CircleCheck } from "lucide-react-native";
import { useBotsStrings } from "../kit/strings";
import { Button } from "@/components/ui/button";
import type { DotChat } from "../model";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { useChordsStyles } from "../styles";
import type { HubItem } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { ApprovalIcon, ReasonLine, actionLabel, reasonText } from "./roster-parts";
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

function NeedsRow({ entry, chats }: { entry: NeedsEntry; chats: readonly DotChat[] }) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const { item, name } = entry;
  const reason = reasonText(t, item);
  const chatTitle = item.chat ? botChatLabel(item.chat.title, item.dot.name.trim(), t) : null;
  return (
    <View style={hubStyles.needsEntry} testID={entry.testID}>
      <View style={hubStyles.needsHead}>
        <DotMascot identity={item.dot.id} size={32} />
        <View style={hubStyles.needsText}>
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
        <Button
          size="sm"
          variant="outline"
          onPress={entry.open}
          accessibilityLabel={reason ? `${entry.openLabel}. ${reason}` : entry.openLabel}
          testID={`${entry.testID}-open`}
        >
          {actionLabel(t, item)}
        </Button>
      </View>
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
  stopped,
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
  /** Runs waiting on Keep going or Stop here; drawn with what needs the person. */
  stopped?: ReactNode;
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
  const pending =
    approvals?.count || stopped ? (
      <>
        {stopped}
        {approvals?.count ? <ApprovalsRow approvals={approvals} /> : null}
      </>
    ) : null;
  if (!hasBots) return pending;
  if (!entries.length) {
    if (pending || !known) return pending;
    return (
      <View style={hubStyles.clear} testID="bot-hub-clear">
        <ClearIcon size={22} />
        <View style={hubStyles.clearText}>
          <Text style={styles.botRowName}>{t("You're all caught up")}</Text>
          <Text style={styles.botRowSecondary}>{t("Approvals and problems show here.")}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={hubStyles.section} testID="bot-hub-needs">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("Needs you")}
        </Text>
        <Text style={hubStyles.sectionCount}>{entries.length}</Text>
      </View>
      <View style={hubStyles.needsCard}>
        {entries.map((entry, index) => (
          <View key={entry.key} style={index > 0 ? hubStyles.needsDivider : undefined}>
            <NeedsRow entry={entry} chats={chats} />
          </View>
        ))}
      </View>
      {pending}
    </View>
  );
}
