import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Clock, LoaderCircle, PauseCircle } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import type {
  SongResponsibility,
  SongResponsibilityControl,
} from "@getpaseo/protocol/song-responsibilities";
import type { Theme } from "@/styles/theme";
import { styles } from "./styles";

const statusLabel: Record<SongResponsibility["status"], string> = {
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

export function TaskStatus({ status }: { status: SongResponsibilityControl["status"] }) {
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
export function taskGroup(control: SongResponsibilityControl, record?: SongResponsibility) {
  if (["blocked", "unavailable", "recovery_required"].includes(control.status)) return "attention";
  if (control.status === "working") return "active";
  if (control.desiredState === "complete" || control.status === "complete") return "complete";
  if (control.desiredState === "paused" || control.status === "paused") return "paused";
  return record?.nextWakeAt ? "scheduled" : "active";
}
