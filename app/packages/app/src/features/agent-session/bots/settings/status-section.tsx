import { useCallback } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { BotSettingsCapabilities, BotSettingsHostPort } from "./bot-settings-host";
import { countLabel } from "./summaries";

function activeHint(pause: NonNullable<BotSettingsHostPort["pause"]>, t: TFunction): string {
  if (!pause.paused) return t("Runs goals, routines, hand-offs and follow-ups.");
  if (pause.restOfDay) return t("botsPause.hintToday");
  if (pause.ends) return t("botsPause.hintUntil", { time: pause.ends });
  return t("botsPause.hint");
}

const styles = StyleSheet.create((theme) => ({
  lengths: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));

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
  const pauseHour = useCallback(() => pause?.pauseFor?.("hour"), [pause]);
  const pauseToday = useCallback(() => pause?.pauseFor?.("today"), [pause]);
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
    <SettingsSection title={t("Status")} testID="bot-settings-status">
      <SettingsCard>
        {pause ? (
          <SettingsRow
            label={t("Active")}
            hint={activeHint(pause, t)}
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
        {pause?.pauseFor && !pause.paused ? (
          <SettingsRow label={t("botsPause.forAWhile")} testID="bot-settings-pause-for">
            <View style={styles.lengths}>
              <Button
                size="sm"
                variant="outline"
                disabled={pause.pending}
                onPress={pauseHour}
                testID="bot-settings-pause-hour"
              >
                {t("botsPause.oneHour")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pause.pending}
                onPress={pauseToday}
                testID="bot-settings-pause-today"
              >
                {t("botsPause.restOfToday")}
              </Button>
            </View>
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
            testID="bot-settings-notifications"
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
            testID="bot-settings-activity"
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
