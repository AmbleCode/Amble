import { Text, View } from "react-native";
import Circle from "lucide-react-native/icons/circle";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleDot from "lucide-react-native/icons/circle-dot";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import CircleX from "lucide-react-native/icons/circle-x";
import Ban from "lucide-react-native/icons/ban";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { managerTaskJourney } from "./task-journey-model";
import { managerStyles as styles } from "./styles";

const Pending = withUnistyles(Circle, (theme: Theme) => ({ color: theme.colors.foregroundMuted }));
const Current = withUnistyles(CircleDot, (theme: Theme) => ({ color: theme.colors.foreground }));
const Done = withUnistyles(CircleCheck, (theme: Theme) => ({ color: theme.colors.statusSuccess }));
const Attention = withUnistyles(TriangleAlert, (theme: Theme) => ({
  color: theme.colors.statusWarning,
}));
const Unknown = withUnistyles(CircleHelp, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const Failed = withUnistyles(CircleX, (theme: Theme) => ({ color: theme.colors.statusDanger }));
const Cancelled = withUnistyles(Ban, (theme: Theme) => ({ color: theme.colors.foregroundMuted }));
const indicators = {
  pending: Pending,
  current: Current,
  done: Done,
  attention: Attention,
  unknown: Unknown,
};

const taskIndicators = {
  complete: Done,
  failed: Failed,
  cancelled: Cancelled,
  awaiting_approval: Attention,
  needs_input: Attention,
  uncertain: Attention,
  waiting_remote: Attention,
  proposed: Current,
  queued: Current,
  working: Current,
  in_review: Current,
  ready: Current,
};
export function ManagerTaskStatusIcon({ task }: { task: ManagerTask }) {
  const Icon = taskIndicators[task.state];
  return (
    <View aria-hidden>
      <Icon size={ICON_SIZE.xs} />
    </View>
  );
}

export function ManagerTaskJourney({ task }: { task: ManagerTask }) {
  const { t } = useTranslation();
  return (
    <View style={styles.journey} testID="manager-task-journey">
      {managerTaskJourney(task).map((stage, index) => {
        const Indicator = indicators[stage.tone];
        return (
          <View key={stage.id} style={styles.journeyStage} testID={`manager-stage-${stage.id}`}>
            <View style={styles.journeyTrack} aria-hidden>
              <View style={index === 0 ? styles.journeyLineHidden : styles.journeyLine} />
              <Indicator size={ICON_SIZE.md} />
              <View style={index === 2 ? styles.journeyLineHidden : styles.journeyLine} />
            </View>
            <Text style={styles.journeyLabel}>{t(stage.label)}</Text>
            <Text style={styles.journeyStatus}>{t(stage.status)}</Text>
          </View>
        );
      })}
    </View>
  );
}
