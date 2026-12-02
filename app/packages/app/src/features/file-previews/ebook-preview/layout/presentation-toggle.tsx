import { memo, useCallback } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ebookText } from "../strings";

export type BookPresentation = "layout" | "reading";
const SELECTED = { selected: true } as const;
const UNSELECTED = { selected: false } as const;

/** Layout (the publication as authored) or Reading (reflowed text with find and text size). */
export const PresentationToggle = memo(function PresentationToggle({
  value,
  onChange,
}: {
  value: BookPresentation;
  onChange(next: BookPresentation): void;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={ebookText(t, "ebook.view")}
      style={styles.group}
    >
      <PresentationButton
        label={ebookText(t, "ebook.layout")}
        value="layout"
        current={value}
        onChange={onChange}
      />
      <PresentationButton
        label={ebookText(t, "ebook.reading")}
        value="reading"
        current={value}
        onChange={onChange}
      />
    </View>
  );
});

function PresentationButton({
  label,
  value,
  current,
  onChange,
}: {
  label: string;
  value: BookPresentation;
  current: BookPresentation;
  onChange(next: BookPresentation): void;
}) {
  const selected = current === value;
  const press = useCallback(() => onChange(value), [onChange, value]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      accessibilityRole="radio"
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
    >
      {label}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
