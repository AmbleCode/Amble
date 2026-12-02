import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";
import { CadenceEditor } from "@/components/schedules/cadence-editor";
import { SelectField } from "@/components/ui/select-field";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { runScheduleProblem } from "./model";

type Kind = SongRunSchedule["type"];

/**
 * How often a new Bot runs on its own: every hour (the default), another schedule from the existing
 * Schedules cadence editor, or off.
 */
export function RunScheduleField({
  value,
  onChange,
  onProblemChange,
}: {
  value: SongRunSchedule;
  onChange(value: SongRunSchedule): void;
  /** Why the shown choice cannot be created, so the sheet can hold its submit button. */
  onProblemChange(problem: string | null): void;
}) {
  const { t } = useTranslation();
  const [timeProblem, setTimeProblem] = useState<string | null>(null);
  const options = useMemo(
    () =>
      (
        [
          ["hourly", t("Every hour (default)")],
          ["cron", t("Another schedule")],
          ["off", t("Off")],
        ] as const
      ).map(([kind, label]) => ({
        id: kind,
        value: kind,
        label,
        testID: `bot-run-schedule-${kind}`,
      })),
    [t],
  );
  const selected = options.find((option) => option.value === value.type)!;
  const display = useMemo(() => ({ label: selected.label }), [selected.label]);
  const choose = useCallback(
    (kind: Kind) => {
      if (kind === value.type) return;
      onChange(
        kind === "cron"
          ? { type: "cron", expression: "0 9 * * *", timezone: getDeviceTimeZone() }
          : { type: kind },
      );
    },
    [onChange, value.type],
  );
  const changeCadence = useCallback(
    (next: ScheduleCadence) => {
      if (next.type !== "cron") return;
      onChange({
        type: "cron",
        expression: next.expression,
        ...(next.timezone ? { timezone: next.timezone } : {}),
      });
    },
    [onChange],
  );
  const cadence = useMemo<ScheduleCadence | null>(
    () =>
      value.type === "cron"
        ? { type: "cron", expression: value.expression, timezone: value.timezone }
        : null,
    [value],
  );
  const problem = runScheduleProblem(value) ?? (value.type === "cron" ? timeProblem : null);
  useEffect(() => {
    onProblemChange(problem);
  }, [problem, onProblemChange]);
  return (
    <View style={styles.stack} testID="bot-run-schedule">
      <SelectField
        label={t("Runs on its own")}
        value={value.type}
        selectedDisplay={display}
        options={options}
        onChange={choose}
        placeholder={t("Every hour (default)")}
        emptyText=""
        searchable={false}
        title={t("Runs on its own")}
        triggerTestID="bot-run-schedule-trigger"
      />
      {cadence && (
        <CadenceEditor
          value={cadence}
          onChange={changeCadence}
          error={runScheduleProblem(value) ?? undefined}
          onTimeErrorChange={setTimeProblem}
        />
      )}
      <Text style={styles.note} testID="bot-run-schedule-limits">
        {t(
          "Scheduled runs use your account's usage limits, like messages you send. You can change or pause a Bot chat's schedule later in Schedules.",
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
