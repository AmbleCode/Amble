// Choosing what a new device may do before its invitation is created. The host
// checks and enforces every choice; this only lists its permissions in plain words.
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PermissionPicker, type AppsChoice, type SingleSwitchesChoice } from "./permission-picker";

export function PairingPermissions({
  available,
  selected,
  disabled,
  onChange,
  apps,
  single,
}: {
  /** Every permission the host can grant for a new device. */
  available: readonly string[];
  /** The permissions currently ticked. */
  selected: readonly string[];
  disabled: boolean;
  onChange: (next: string[]) => void;
  apps?: AppsChoice;
  single?: SingleSwitchesChoice;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack}>
      <PermissionPicker
        held={selected}
        available={available}
        onChange={onChange}
        disabled={disabled}
        apps={apps}
        single={single}
      />
      {!selected.length && !apps?.active && !single?.on ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t("deviceList.pairingPermissions.none")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
