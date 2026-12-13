import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { cadenceLabel, timeLabel } from "../utility-pages/activity-model";
import type { BotRunFrequency } from "./use-bot-run-frequency";
import { formatCountdown, useNowEverySecond } from "./next-run-countdown";
import { runFrequencyLabel, type RunFrequencyValue } from "./run-frequency";
import { usePaneCardStyle } from "../settings/pane-rows";

const OPTION_ORDER: readonly RunFrequencyValue[] = [
  "off",
  "15m",
  "30m",
  "hourly",
  "daily",
  "custom",
];

function optionDescription(
  value: RunFrequencyValue,
  t: (key: string, values?: Record<string, unknown>) => string,
): string | undefined {
  if (value === "custom") return t("Open the schedule editor");
  if (value === "off") return t("Stop scheduled runs");
  return undefined;
}

function frequencyHint(
  model: BotRunFrequency,
  t: (key: string, values?: Record<string, unknown>) => string,
  now: number,
): string {
  if (model.phase === "loading") return t("Reading this chat's schedule...");
  if (model.phase === "unavailable")
    return model.reason ?? t("Scheduling is unavailable on this computer.");
  if (model.phase === "error") return model.error ?? t("Could not read this chat's schedule.");
  if (model.multiple)
    return t("This chat has more than one schedule. Manage them in Scheduled & activity.");
  if (!model.schedule) return t("Not scheduled. The bot only runs when you send a message.");
  if (model.usageHold && model.schedule.status !== "paused")
    return t("{{hold}}. {{cadence}}. Scheduled runs wait until then.", {
      hold: model.usageHold,
      cadence: cadenceLabel(model.schedule.cadence),
    });
  if (model.schedule.status === "paused")
    return t("Paused. {{cadence}}", { cadence: cadenceLabel(model.schedule.cadence) });
  const next = timeLabel(model.schedule.nextRunAt);
  const countdown = formatCountdown(model.schedule.nextRunAt, now);
  return next
    ? t("{{cadence}}. Next run {{next}} (in {{countdown}})", {
        cadence: cadenceLabel(model.schedule.cadence),
        next,
        countdown: countdown ?? "",
      })
    : t("{{cadence}}. The next run time has not been reported.", {
        cadence: cadenceLabel(model.schedule.cadence),
      });
}

export function RunFrequencySection({
  model,
  onManage,
}: {
  model: BotRunFrequency;
  onManage(): void;
}) {
  const { t } = useTranslation();
  const options = useMemo<SelectFieldOption<RunFrequencyValue>[]>(
    () =>
      OPTION_ORDER.map((value) => ({
        id: value,
        value,
        label: runFrequencyLabel(value, t),
        description: optionDescription(value, t),
      })),
    [t],
  );
  const ticking = model.phase === "ready" && model.schedule?.status !== "paused";
  const now = useNowEverySecond(Boolean(ticking && model.schedule?.nextRunAt));
  const hint = frequencyHint(model, t, now);
  const disabled = model.phase !== "ready" || model.multiple || model.pending;
  const selectedDisplay = useMemo(
    () => ({ label: runFrequencyLabel(model.value, t) }),
    [model.value, t],
  );
  const select = model.select;

  const cardStyle = usePaneCardStyle(styles.card, styles.plain);
  return (
    <View style={cardStyle} testID="bot-settings-run-frequency">
      {model.multiple ? (
        <View style={styles.multiple}>
          <Text style={styles.title}>{t("Run frequency")}</Text>
          <Text style={styles.hint}>{hint}</Text>
          <Button
            size="sm"
            variant="outline"
            style={styles.manage}
            onPress={onManage}
            testID="bot-settings-manage-schedules"
          >
            {t("Manage schedules")}
          </Button>
        </View>
      ) : (
        <>
          <SelectField
            label={t("Run frequency")}
            value={model.value}
            selectedDisplay={selectedDisplay}
            options={options}
            onChange={select}
            placeholder={t("Off")}
            emptyText={t("Scheduling is unavailable")}
            loading={model.phase === "loading"}
            disabled={disabled}
            hint={hint}
            error={model.error}
            testID="bot-settings-run-frequency-select"
            triggerTestID="bot-settings-run-frequency-trigger"
          />
          {model.value === "custom" ? (
            <Button
              size="sm"
              variant="ghost"
              style={styles.manage}
              onPress={onManage}
              testID="bot-settings-run-frequency-manage"
            >
              {t("Edit custom schedule")}
            </Button>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // On the settings pane background: the card's spacing without its border and fill.
  plain: {
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[1],
    paddingVertical: theme.spacing[2],
  },
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  multiple: { gap: theme.spacing[2] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  manage: { alignSelf: "flex-start" },
}));
