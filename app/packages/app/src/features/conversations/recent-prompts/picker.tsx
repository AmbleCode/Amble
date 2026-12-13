import type { ReactElement, RefObject } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import type { Theme } from "@/styles/theme";
import type { RecentPrompt } from "./model";

export interface RecentPromptsPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<View | null>;
  items: readonly RecentPrompt[];
  onSelectPrompt: (promptId: string) => void;
}

type RowPressState = PressableStateCallbackType & { hovered?: boolean };

function RecentPromptRow({
  excerpt,
  active,
  testID,
  onPress,
}: {
  excerpt: string;
  active: boolean;
  testID: string;
  onPress: () => void;
}): ReactElement {
  const rowStyle = useCallback(
    ({ pressed, hovered = false }: RowPressState) => [
      styles.row,
      hovered && styles.rowHighlighted,
      pressed && styles.rowHighlighted,
      active && styles.rowHighlighted,
    ],
    [active],
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={excerpt}
      onPress={onPress}
      style={rowStyle}
    >
      <Text numberOfLines={2} ellipsizeMode="tail" style={styles.excerpt}>
        {excerpt}
      </Text>
    </Pressable>
  );
}

export function RecentPromptsPicker({
  open,
  onOpenChange,
  anchorRef,
  items,
  onSelectPrompt,
}: RecentPromptsPickerProps): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  // A parent-controlled close never runs the Combobox's own handleClose, so mirror
  // the query reset here to keep the next open from showing a stale filter.
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item] as const)), [items]);
  const options = useMemo<ComboboxOption[]>(
    // The label is the full original text so search matches beyond the clamped excerpt.
    () => items.map((item) => ({ id: item.id, label: item.text })),
    [items],
  );

  const renderOption = useCallback(
    ({
      option,
      active,
      onPress,
    }: {
      option: ComboboxOption;
      active: boolean;
      onPress: () => void;
    }): ReactElement => {
      const prompt = byId.get(option.id);
      if (!prompt) return <View key={option.id} />;
      return (
        <RecentPromptRow
          excerpt={prompt.excerpt}
          active={active}
          testID={`recent-prompt-option-${option.id}`}
          onPress={onPress}
        />
      );
    },
    [byId],
  );

  const hasQuery = query.trim().length > 0;
  const emptyText = hasQuery
    ? t("composer.recentPrompts.noMatch")
    : t("composer.recentPrompts.empty");

  const footer = useMemo(
    () =>
      items.length > 0 ? (
        <Text style={styles.hint}>{t("composer.recentPrompts.hint")}</Text>
      ) : undefined,
    [items.length, t],
  );

  return (
    <Combobox
      options={options}
      value=""
      onSelect={onSelectPrompt}
      searchable
      title={t("composer.recentPrompts.title")}
      searchPlaceholder={t("composer.recentPrompts.searchPlaceholder")}
      open={open}
      onOpenChange={onOpenChange}
      onSearchQueryChange={setQuery}
      desktopPlacement="top-start"
      anchorRef={anchorRef}
      emptyText={emptyText}
      renderOption={renderOption}
      footer={footer}
    />
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 36,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  rowHighlighted: {
    backgroundColor: theme.colors.surface1,
  },
  excerpt: {
    flex: 1,
    flexShrink: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  hint: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
