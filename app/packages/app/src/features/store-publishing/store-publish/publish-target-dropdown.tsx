import { useMemo } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import type { SegmentedControlOption } from "@/components/ui/segmented-control";
import type { PublishTarget } from "./publish-model";

export default function PublishTargetDropdown({
  value,
  options,
  disabled,
  onChange,
}: {
  value: PublishTarget;
  options: SegmentedControlOption<PublishTarget>[];
  disabled: boolean;
  onChange(value: PublishTarget): void;
}) {
  const { t } = useTranslation();
  const choices = useMemo(
    () => options.map((option) => ({ option, select: () => onChange(option.value) })),
    [options, onChange],
  );
  const renderOption = ({ option, select }: (typeof choices)[number]) => {
    return (
      <DropdownMenuItem
        key={option.value}
        testID={option.testID}
        disabled={disabled}
        onSelect={select}
      >
        {option.label}
      </DropdownMenuItem>
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        style={styles.trigger}
        disabled={disabled}
        accessibilityRole="button"
        testID="store-publish-destination"
      >
        <Text style={styles.text}>
          {t("storePublish.destination.current", {
            target: options.find((option) => option.value === value)?.label ?? "",
          })}
        </Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent>{choices.map(renderOption)}</DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
