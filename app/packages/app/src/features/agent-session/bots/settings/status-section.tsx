import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import type { BotSettingsCapabilities, BotSettingsHostPort } from "./bot-settings-host";
import { PaneRows } from "./pane-rows";
import { countLabel } from "./summaries";

/**
 * OpenBot's "For you" card, on the Bot's own page: whether it is active, how much it tells this
 * person, and what it is doing. Each row is drawn only when the computer advertised it and supplied
 * its port, so no row is ever filled with a guess.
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
  const notifications = capabilities.notifications ? port?.notifications : undefined;
  const activity = capabilities.activity ? port?.activity : undefined;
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

  return (
    <SettingsSection title={t("Status")} testID="song-settings-status">
      <PaneRows>
        {pause ? (
          <SettingsRow
            label={t("Active")}
            hint={
              pause.paused
                ? t("Paused. Nothing runs for you until you turn it back on.")
                : t("Works on its goals, routines, hand-offs and follow-ups for you.")
            }
            error={pause.failure ?? undefined}
            testID="song-settings-active"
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
            options={notifyOptions}
            onValueChange={setLevel}
            disabled={notifications.pending}
            hint={t("Sidebar badges always show.")}
            error={notifications.failure ?? undefined}
            testID="song-settings-notifications"
          />
        ) : null}
        {activity ? (
          <SettingsDetailRow
            label={t("Activity")}
            summary={[
              countLabel(activity.running, t("running"), t("running"), ""),
              countLabel(activity.needsInput, t("waiting on you"), t("waiting on you"), ""),
              countLabel(activity.queued, t("queued"), t("queued"), ""),
              countLabel(activity.finished, t("finished"), t("finished"), ""),
            ]
              .filter(Boolean)
              .join(" · ")}
            onPress={activity.open}
            testID="song-settings-activity"
          />
        ) : null}
      </PaneRows>
    </SettingsSection>
  );
}
