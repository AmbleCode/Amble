import type { ComponentType } from "react";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Cloud from "lucide-react-native/icons/cloud";
import HardDrive from "lucide-react-native/icons/hard-drive";
import Mail from "lucide-react-native/icons/mail";
import Plug from "lucide-react-native/icons/plug";
import { withUnistyles } from "react-native-unistyles";
import { MESSAGE_INTEGRATION_MARK_ICONS } from "@/components/icons/message-integration-icons";
import type { Theme } from "@/styles/theme";

type ThemedMark = ComponentType<{ uniProps?: (theme: Theme) => { size: number; color: string } }>;

const themed = (icon: ComponentType<{ size?: number; color?: string }>): ThemedMark =>
  withUnistyles(icon) as ThemedMark;

// The host owns the provider catalog. Known services keep an authentic or
// category mark; any future provider still renders a visible, neutral mark.
const PROVIDER_MARKS: Record<string, ThemedMark> = {
  gmail: themed(Mail),
  "google-calendar": themed(CalendarClock),
  "google-drive": themed(HardDrive),
  outlook: themed(Mail),
  "microsoft-calendar": themed(CalendarClock),
  onedrive: themed(Cloud),
  slack: themed(MESSAGE_INTEGRATION_MARK_ICONS.slack),
  "microsoft-teams": themed(MESSAGE_INTEGRATION_MARK_ICONS["microsoft-teams"]),
  discord: themed(MESSAGE_INTEGRATION_MARK_ICONS.discord),
  linear: themed(MESSAGE_INTEGRATION_MARK_ICONS.linear),
  github: themed(MESSAGE_INTEGRATION_MARK_ICONS.github),
  notion: themed(MESSAGE_INTEGRATION_MARK_ICONS.notion),
  gitlab: themed(MESSAGE_INTEGRATION_MARK_ICONS.gitlab),
  jira: themed(MESSAGE_INTEGRATION_MARK_ICONS.jira),
  asana: themed(MESSAGE_INTEGRATION_MARK_ICONS.asana),
  trello: themed(MESSAGE_INTEGRATION_MARK_ICONS.trello),
  airtable: themed(MESSAGE_INTEGRATION_MARK_ICONS.airtable),
  sentry: themed(MESSAGE_INTEGRATION_MARK_ICONS.sentry),
  figma: themed(MESSAGE_INTEGRATION_MARK_ICONS.figma),
};

const FALLBACK_MARK = themed(Plug);
const markProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foreground,
});

export function ServiceProviderMark({ providerId }: { providerId: string }) {
  const Mark = PROVIDER_MARKS[providerId] ?? FALLBACK_MARK;
  return <Mark uniProps={markProps} />;
}
