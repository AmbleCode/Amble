import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import type { DotChat } from "../model";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { useChordsStyles } from "../styles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { CaughtUp, PhoneCaughtUp } from "./caught-up";
import type { HubItem } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { ReasonLine, actionLabel, reasonText } from "./roster-parts";
import type { TeamChat } from "./team-chats-model";
import { WaitingAnswers } from "./waiting-answers";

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

/** The row's button on a wide window, where a failed run offers its chat by name. */
function wideActionLabel(t: TFunction, item: HubItem): string {
  if (item.reason === "approval") return t("botsHome.review", { defaultValue: "Review" });
  if (item.reason === "failed") return t("botsHome.viewChat", { defaultValue: "View chat" });
  return t("botsHome.open", { defaultValue: "Open" });
}

function NeedsRow({ entry, chats }: { entry: NeedsEntry; chats: readonly DotChat[] }) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const compact = useIsCompactFormFactor();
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
          {compact ? actionLabel(t, item) : wideActionLabel(t, item)}
        </Button>
      </View>
      {/* Same in-place answers as before: closed until opened, so browsing answers nothing. */}
      <WaitingAnswers item={item} chats={chats} />
    </View>
  );
}

/**
 * What needs the person, first on the Bots home: Bots and project rooms that reported they are
 * waiting for an approval or that their last run failed. Each row opens its chat; waiting requests
 * can be answered in place through the shared pending-input owner. With nothing waiting it says so
 * under the same heading.
 */
export function NeedsYou({
  needs,
  teams,
  chats,
  hasBots,
  selectDot,
  openProject,
}: {
  needs: readonly HubItem[];
  teams: readonly TeamChat[];
  chats: readonly DotChat[];
  hasBots: boolean;
  selectDot(id: string): void;
  openProject?(id: string): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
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
  if (!hasBots) return null;
  const header = (
    <View style={hubStyles.sectionHeader}>
      <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
        {t("botsHome.needsYou", { defaultValue: "Needs you" })}
      </Text>
      {entries.length ? <Text style={hubStyles.sectionCount}>{entries.length}</Text> : null}
    </View>
  );
  if (!entries.length) {
    if (compact) return <PhoneCaughtUp />;
    return (
      <View style={hubStyles.section}>
        {header}
        <CaughtUp />
      </View>
    );
  }
  return (
    <View style={hubStyles.section} testID="bot-hub-needs">
      {header}
      <View style={hubStyles.needsCard}>
        {entries.map((entry, index) => (
          <View key={entry.key} style={index > 0 ? hubStyles.needsDivider : undefined}>
            <NeedsRow entry={entry} chats={chats} />
          </View>
        ))}
      </View>
    </View>
  );
}
