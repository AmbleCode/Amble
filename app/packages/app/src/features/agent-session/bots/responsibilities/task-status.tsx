import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import AlertCircle from "lucide-react-native/icons/circle-alert";
import CheckCircle2 from "lucide-react-native/icons/circle-check";
import Clock from "lucide-react-native/icons/clock";
import LoaderCircle from "lucide-react-native/icons/loader-circle";
import PauseCircle from "lucide-react-native/icons/circle-pause";
import { withUnistyles } from "react-native-unistyles";
import type {
  BotResponsibility,
  BotResponsibilityControl,
} from "@getpaseo/protocol/bot-responsibilities";
import type { Theme } from "@/styles/theme";
import { styles } from "./styles";

const statusLabel: Record<BotResponsibility["status"], string> = {
  waiting: "Waiting",
  working: "Working",
  paused: "Paused",
  blocked: "Needs your input",
  complete: "Complete",
  unavailable: "Source unavailable",
  recovery_required: "Recovery required",
};
const icons = {
  waiting: withUnistyles(Clock),
  working: withUnistyles(LoaderCircle),
  paused: withUnistyles(PauseCircle),
  complete: withUnistyles(CheckCircle2),
  blocked: withUnistyles(AlertCircle),
  unavailable: withUnistyles(AlertCircle),
  recovery_required: withUnistyles(AlertCircle),
};
const iconProps = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

export function TaskStatus({ status }: { status: BotResponsibilityControl["status"] }) {
  const { t } = useTranslation();
  const Icon = icons[status];
  return (
    <View style={styles.row}>
      <Icon uniProps={iconProps} />
      <Text style={styles.muted}>{t(statusLabel[status])}</Text>
    </View>
  );
}

export const taskGroups = ["attention", "active", "scheduled", "paused", "complete"] as const;
export const taskGroupLabels = {
  attention: "Needs attention",
  active: "Active tasks",
  scheduled: "Scheduled",
  paused: "Paused",
  complete: "Completed",
} as const;

/** Only private records prove a next check exists. A restricted waiting control is not a schedule. */
export function taskGroup(control: BotResponsibilityControl, record?: BotResponsibility) {
  if (["blocked", "unavailable", "recovery_required"].includes(control.status)) return "attention";
  if (control.status === "working") return "active";
  if (control.desiredState === "complete" || control.status === "complete") return "complete";
  if (control.desiredState === "paused" || control.status === "paused") return "paused";
  return record?.nextWakeAt ? "scheduled" : "active";
}
