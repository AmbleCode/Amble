import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { StatusBadge } from "@/components/ui/status-badge";
import { PullRequestStateIcon } from "@/git/pull-request-state-icon";
import type { WorkspaceBoardCardActivity } from "@getpaseo/protocol/workspace-board";
import {
  activityAccessibleText,
  agentText,
  checkPresentation,
  formatLineCounts,
  pullRequestIconState,
  pullRequestLabel,
} from "./card-activity-view";
import type { RelationshipBadge } from "./relationship-view";

const ICON_SIZE = 14;

/** Read-only live work state. Renders nothing when the host sent none for this card. */
export function CardActivity({
  activity,
}: {
  activity: WorkspaceBoardCardActivity | undefined;
}) {
  if (!activity) return null;
  if (activity.state === "unavailable") {
    return (
      <Text style={styles.muted} testID="workspace-card-activity-unavailable">
        Live status unavailable
      </Text>
    );
  }
  const text = activityAccessibleText(activity);
  if (!text) return null;
  const { diff, pullRequest, agent } = activity;
  const checks = checkPresentation(pullRequest?.checks);
  return (
    <View
      style={styles.root}
      accessible
      accessibilityLabel={text}
      testID={`workspace-card-activity-${activity.workspaceId}`}
    >
      {diff || pullRequest ? (
        <View style={styles.row}>
          {diff ? <Text style={styles.text}>{formatLineCounts(diff)}</Text> : null}
          {diff?.files !== undefined ? (
            <Text style={styles.muted}>
              {diff.files} file{diff.files === 1 ? "" : "s"}
            </Text>
          ) : null}
          {diff?.comparisonBranch ? (
            <Text style={styles.muted} numberOfLines={1}>
              vs {diff.comparisonBranch}
            </Text>
          ) : null}
          {pullRequest ? (
            <View style={styles.row}>
              <PullRequestStateIcon
                state={pullRequestIconState(pullRequest.state)}
                size={ICON_SIZE}
              />
              <Text style={styles.text}>{pullRequestLabel(pullRequest)}</Text>
              {checks ? (
                <StatusBadge label={checks.label} variant={checks.variant} size="xs" />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {agent ? (
        <View style={styles.agent}>
          <Text style={styles.text}>{agentText(agent)}</Text>
          {agent.lastMessage ? (
            <Text style={styles.muted} numberOfLines={2}>
              {agent.lastMessage}
            </Text>
          ) : null}
          {agent.updatedAt ? <Text style={styles.muted}>Updated {agent.updatedAt}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function CardRelationships({
  badges,
  nameOf,
}: {
  badges: readonly RelationshipBadge[] | undefined;
  nameOf(id: string): string;
}) {
  if (!badges || badges.length === 0) return null;
  return (
    <View style={styles.row} testID="workspace-card-relationships">
      {badges.map((badge) => (
        <View
          key={badge.key}
          accessible
          accessibilityLabel={`${badge.label} ${nameOf(badge.otherId)}`}
        >
          <StatusBadge label={`${badge.label} ${nameOf(badge.otherId)}`} size="xs" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[1] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  agent: { gap: 2 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
