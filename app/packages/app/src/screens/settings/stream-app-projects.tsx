import Check from "lucide-react-native/icons/check";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Field } from "@/components/ui/form-field";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ProjectIconView } from "@/components/project-icon-view";
import { useProjectIcons } from "@/projects/icons";
import type { StreamAppProjectOption } from "@/features/remote-desktop/remote-app/catalog/index";
import type { Theme } from "@/styles/theme";

export type { StreamAppProjectOption } from "@/features/remote-desktop/remote-app/catalog/index";

const MAX_PROJECTS = 100;
const ThemedCheck = withUnistyles(Check);
const checkedIconMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });

interface ProjectChoiceOption extends StreamAppProjectOption {
  missing?: boolean;
}

function ProjectChoice({
  option,
  checked,
  onToggle,
  disabled,
  first,
  iconDataUri,
}: {
  option: ProjectChoiceOption;
  checked: boolean;
  onToggle(id: string): void;
  disabled: boolean;
  first: boolean;
  iconDataUri: string | null;
}) {
  const { t } = useTranslation();
  const toggle = useCallback(() => onToggle(option.id), [onToggle, option.id]);
  const state = useMemo(() => ({ checked, disabled }), [checked, disabled]);
  const rowStyle = useCallback(
    ({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
      styles.choice,
      !first && styles.choiceBorder,
      (pressed || hovered) && !disabled && styles.choiceActive,
      disabled && styles.choiceDisabled,
    ],
    [first, disabled],
  );
  const label = option.missing
    ? t("settings.host.remoteDesktop.apps.unavailableProjectName")
    : option.label;
  return (
    <Pressable
      style={rowStyle}
      accessibilityRole="checkbox"
      accessibilityState={state}
      aria-checked={checked}
      accessibilityLabel={label}
      onPress={toggle}
      disabled={disabled}
      testID={`stream-app-project-${option.id}`}
    >
      <View style={[styles.box, checked && styles.boxChecked]}>
        {checked ? <ThemedCheck size={12} strokeWidth={3} uniProps={checkedIconMapping} /> : null}
      </View>
      <View style={styles.projectIcon}>
        <ProjectIconView
          iconDataUri={iconDataUri}
          initial={option.missing ? "?" : option.label.slice(0, 1).toLocaleUpperCase()}
          projectViewKey={option.iconTarget?.projectViewKey ?? option.id}
          size={24}
          textStyle={styles.projectIconText}
        />
      </View>
      <View style={styles.choiceText}>
        <Text style={option.missing ? styles.choiceMissing : styles.choiceLabel} numberOfLines={2}>
          {label}
        </Text>
        {option.missing ? (
          <Text style={styles.choiceHint} numberOfLines={2}>
            {t("settings.host.remoteDesktop.apps.unavailableProjectHint", { id: option.id })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** An association never changes the source's view/control grants. */
export function StreamAppProjectsField({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: StreamAppProjectOption[];
  value: string[] | undefined;
  onChange(value: string[] | undefined): void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const iconTargets = useMemo(
    () => options.flatMap((option) => (option.iconTarget ? [option.iconTarget] : [])),
    [options],
  );
  const icons = useProjectIcons({ projects: iconTargets });
  // Keep the last explicit selection when the All projects disclosure is closed.
  const [selected, setSelected] = useState(value ?? []);
  const scope = value === undefined ? "all" : "selected";
  const scopeOptions = useMemo(
    () => [
      { disabled, value: "all" as const, label: t("settings.host.remoteDesktop.apps.allProjects") },
      {
        disabled,
        value: "selected" as const,
        label: t("settings.host.remoteDesktop.apps.selectedProjects"),
      },
    ],
    [t, disabled],
  );
  const changeScope = useCallback(
    (next: "all" | "selected") => {
      onChange(next === "all" ? undefined : selected);
    },
    [onChange, selected],
  );
  const toggle = useCallback(
    (id: string) => {
      const next = selected.includes(id)
        ? selected.filter((entry) => entry !== id)
        : [...selected, id];
      setSelected(next);
      onChange(next);
    },
    [selected, onChange],
  );
  const choices = useMemo<ProjectChoiceOption[]>(() => {
    const known = new Set(options.map((option) => option.id));
    const missing = selected
      .filter((id) => !known.has(id))
      .map((id) => ({ id, label: id, missing: true }));
    const needle = query.trim().toLocaleLowerCase();
    // Match what each row shows, including a missing project's label and saved-ID hint.
    const visibleText = (option: ProjectChoiceOption) =>
      option.missing
        ? `${t("settings.host.remoteDesktop.apps.unavailableProjectName")} ${t(
            "settings.host.remoteDesktop.apps.unavailableProjectHint",
            { id: option.id },
          )}`
        : option.label;
    return [...options, ...missing].filter((option) =>
      visibleText(option).toLocaleLowerCase().includes(needle),
    );
  }, [options, selected, query, t]);
  const atLimit = selected.length >= MAX_PROJECTS;
  return (
    <Field
      label={t("settings.host.remoteDesktop.apps.projectsLabel")}
      hint={t("settings.host.remoteDesktop.apps.projectsHint")}
      testID="stream-app-projects-field"
    >
      <View style={styles.content}>
        <SegmentedControl
          value={scope}
          options={scopeOptions}
          onValueChange={changeScope}
          size="sm"
          testID="stream-app-project-scope"
        />
        {scope === "selected" && (
          <View style={styles.picker}>
            <View style={styles.toolbar}>
              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder={t("settings.host.remoteDesktop.apps.searchProjects")}
                clearAccessibilityLabel={t("settings.host.remoteDesktop.apps.clearProjectSearch")}
                testID="stream-app-project-search"
                style={styles.search}
              />
              <Text style={styles.count} testID="stream-app-project-count">
                {t("settings.host.remoteDesktop.apps.selectedCount", { count: selected.length })}
              </Text>
            </View>
            <ScrollView style={styles.list} nestedScrollEnabled>
              {choices.map((option, index) => {
                const checked = selected.includes(option.id);
                return (
                  <ProjectChoice
                    key={option.id}
                    option={option}
                    iconDataUri={
                      option.iconTarget
                        ? (icons.get(option.iconTarget.projectViewKey) ?? null)
                        : null
                    }
                    first={index === 0}
                    checked={checked}
                    onToggle={toggle}
                    disabled={disabled || (!checked && atLimit)}
                  />
                );
              })}
              {choices.length === 0 && (
                <Text style={styles.empty}>{t("settings.host.remoteDesktop.apps.noProjects")}</Text>
              )}
            </ScrollView>
          </View>
        )}
        {scope === "selected" && selected.length === 0 && (
          <Text style={styles.error} accessibilityRole="alert">
            {t("settings.host.remoteDesktop.apps.chooseProject")}
          </Text>
        )}
      </View>
    </Field>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[2] },
  picker: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  search: { maxWidth: "100%" },
  count: {
    flexShrink: 0,
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  list: { maxHeight: 232 },
  choice: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
  },
  choiceBorder: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  choiceActive: { backgroundColor: theme.colors.surface2 },
  choiceDisabled: { opacity: theme.opacity[50] },
  box: {
    width: 18,
    height: 18,
    flexShrink: 0,
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.foregroundMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  choiceText: { flex: 1, minWidth: 0, gap: 2 },
  projectIcon: { flexShrink: 0 },
  projectIconText: { fontFamily: theme.fontFamily.ui, fontSize: theme.fontSize.sm },
  choiceLabel: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  choiceMissing: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  choiceHint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  empty: {
    padding: theme.spacing[3],
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.statusWarning,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
