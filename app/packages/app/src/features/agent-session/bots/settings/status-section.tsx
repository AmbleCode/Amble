import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import type { BotSettingsCapabilities, BotSettingsHostPort } from "./bot-settings-host";
import { countLabel } from "./summaries";

/**
 * OpenBot's "For you" card, on the Bot's own page: whether it is active, how much it tells this
 * person, and what it is doing. Each row is drawn only when its port is supplied (Active also needs
 * the computer to advertise it), so no row is ever filled with a guess.
 */
export function BotStatusSection({
  capabilities,
  port,
}: {
  capabilities: BotSettingsCapabilities;
  port: BotSettingsHostPort | undefined;
}) {
  const { t } = useTranslation();
  const pause = capabilities.pause ? port?.pause : undefined;
  const notifications = port?.notifications;
  const activity = port?.activity;
  const setActive = useCallback((active: boolean) => pause?.setPaused(!active), [pause]);
  const setLevel = useCallback(
    (level: "all" | "needsInput" | "none") => notifications?.setLevel(level),
    [notifications],
  );
  if (!pause && !notifications && !activity) return null;

  const notifyOptions = [
    { value: "all", label: t("Everything") },
    { value: "needsInput", label: t("Only when it needs me") },
    { value: "none", label: t("Nothing (badges only)") },
  ] as const;
  const levels = notifications?.levels;
  const offered = levels
    ? notifyOptions.filter((option) => levels.includes(option.value))
    : notifyOptions;

  return (
    <SettingsSection title={t("Status")} testID="bot-settings-status">
      <SettingsCard>
        {pause ? (
          <SettingsRow
            label={t("Active")}
            hint={
              pause.paused
                ? t("Nothing runs until you turn it on.")
                : t("Runs goals, routines, hand-offs and follow-ups.")
            }
            error={pause.failure ?? undefined}
            testID="bot-settings-active"
          >
            <Switch
              accessibilityLabel={t("Active")}
              value={!pause.paused}
              disabled={pause.pending}
              onValueChange={setActive}
            />
          </SettingsRow>
        ) : null}
        {notifications ? (
          <SettingsSelect
            label={t("Notifications")}
            value={notifications.level}
            options={offered}
            onValueChange={setLevel}
            disabled={notifications.pending}
            hint={notifications.hint ?? t("Sidebar badges always show.")}
            error={notifications.failure ?? undefined}
            testID="bot-settings-notifications"
          />
        ) : null}
        {activity ? (
          <SettingsDetailRow
            label={t("Activity")}
            // Under the label, so a phone wraps the counts instead of cutting them off.
            hint={[
              countLabel(activity.running, t("running"), t("running"), ""),
              countLabel(activity.needsInput, t("waiting on you"), t("waiting on you"), ""),
              countLabel(activity.queued, t("queued"), t("queued"), ""),
              countLabel(activity.finished, t("finished"), t("finished"), ""),
            ]
              .filter(Boolean)
              .join(" · ")}
            onPress={activity.open}
            testID="bot-settings-activity"
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
