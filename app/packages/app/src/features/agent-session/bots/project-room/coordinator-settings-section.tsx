import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SelectField } from "@/components/ui/select-field";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import type { BotsProject, CoordinatorSettings } from "../model";
import type { DotsWorkspaceActions } from "../dot-home";
import {
  CHECK_IN_CHOICES,
  DETAIL_CHOICES,
  STAFFING_CHOICES,
  resolveCoordinatorSettings,
  setCoordinatorSettings,
} from "./coordinator-settings";

type Key = keyof CoordinatorSettings;

/** Preferences for how the project's Coordinator works: reference text only, never a permission. */
export function CoordinatorSettingsSection({
  project,
  actions,
  active,
  size,
}: {
  project: BotsProject;
  actions: DotsWorkspaceActions;
  active: boolean;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation();
  const current = resolveCoordinatorSettings(project.coordinatorSettings);
  const labels = useMemo<Record<Key, Record<string, string>>>(
    () => ({
      checkIn: {
        blocked: t("Only when blocked or finished"),
        milestones: t("At each milestone"),
        "every-piece": t("After every piece"),
      },
      staffing: {
        propose: t("Propose new roles"),
        reuse: t("Use existing Bots only"),
      },
      detail: { brief: t("Brief"), standard: t("Standard"), detailed: t("Detailed") },
    }),
    [t],
  );
  const choose = useCallback(
    (key: Key, value: string) => {
      if (!active) return;
      actions.change((data) =>
        setCoordinatorSettings(data, project.id, { [key]: value } as CoordinatorSettings),
      );
    },
    [active, actions, project.id],
  );
  const rows: { key: Key; label: string; values: readonly string[]; hint?: string }[] = [
    { key: "checkIn", label: t("Check in with me"), values: CHECK_IN_CHOICES },
    {
      key: "staffing",
      label: t("New roles"),
      values: STAFFING_CHOICES,
      hint: t("Amble always asks before any Bot is created."),
    },
    { key: "detail", label: t("Update detail"), values: DETAIL_CHOICES },
  ];
  return (
    <SettingsSection title={t("Coordinator")}>
      {rows.map((row) => (
        <ChoiceField
          key={row.key}
          row={row}
          value={current[row.key]}
          labels={labels[row.key]}
          disabled={!active}
          size={size}
          choose={choose}
        />
      ))}
    </SettingsSection>
  );
}

function ChoiceField({
  row,
  value,
  labels,
  disabled,
  size,
  choose,
}: {
  row: { key: Key; label: string; values: readonly string[]; hint?: string };
  value: string;
  labels: Record<string, string>;
  disabled: boolean;
  size?: "sm" | "md";
  choose(key: Key, value: string): void;
}) {
  const { t } = useTranslation();
  const options = useMemo(
    () => row.values.map((entry) => ({ id: entry, value: entry, label: labels[entry] ?? entry })),
    [row.values, labels],
  );
  const display = useMemo(() => ({ label: labels[value] ?? value }), [labels, value]);
  const onChange = useCallback((next: string) => choose(row.key, next), [choose, row.key]);
  return (
    <SelectField
      size={size}
      label={row.label}
      hint={row.hint}
      value={value}
      selectedDisplay={display}
      options={options}
      placeholder={t("Choose")}
      emptyText={t("No choices")}
      disabled={disabled}
      onChange={onChange}
      testID={`bot-coordinator-setting-${row.key}`}
    />
  );
}
