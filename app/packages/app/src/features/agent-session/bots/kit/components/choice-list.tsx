import Check from "lucide-react-native/icons/check";
import { Fragment, useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { botsColor } from "../tokens";
import { Icon } from "./icon";
import { PressRow } from "./press-row";
import { Text } from "./text";
import { translateLabel, translateSource, useBotsLocale } from "../strings";

export interface ChoiceListProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}

function Choice<T extends string>({
  value,
  label,
  chosen,
  disabled,
  onChange,
}: {
  value: T;
  label: string;
  chosen: boolean;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const state = useMemo(
    () => ({ checked: chosen, disabled: Boolean(disabled) }),
    [chosen, disabled],
  );
  const locale = useBotsLocale();
  const shown = translateSource(label, locale);
  const choose = useCallback(() => {
    if (!chosen) onChange(value);
  }, [chosen, onChange, value]);
  return (
    <PressRow
      accessibilityRole="radio"
      accessibilityLabel={shown}
      accessibilityState={state}
      disabled={disabled}
      onPress={choose}
      style={styles.choice}
    >
      <Text style={styles.label}>{shown}</Text>
      {chosen ? <Icon icon={Check} size={16} color="foreground" /> : null}
    </PressRow>
  );
}

/**
 * One choice from a short list whose options are sentences, too long for a segmented control:
 * the options as rows, the chosen one with a check.
 */
export function ChoiceList<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label,
}: ChoiceListProps<T>) {
  const locale = useBotsLocale();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={translateLabel(label, locale)}
      style={settingsStyles.card}
    >
      {options.map((option, index) => (
        <Fragment key={option.value}>
          {index > 0 ? <View style={styles.divider} /> : null}
          <Choice
            value={option.value}
            label={option.label}
            chosen={option.value === value}
            disabled={disabled}
            onChange={onChange}
          />
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  divider: { height: 1, marginLeft: theme.spacing[4], backgroundColor: botsColor(theme, "border") },
  choice: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  label: { flex: 1, minWidth: 0 },
}));
