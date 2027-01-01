// Choosing what a new device may do before its invitation is created. The host
// checks and enforces every choice; this only lists its permissions in plain words.
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PermissionPicker, type OtherAccessChoice } from "./permission-picker";

export function PairingPermissions({
  available,
  selected,
  disabled,
  onChange,
  others,
  activeOther = null,
  onOther,
}: {
  /** Every permission the host can grant for a new device. */
  available: readonly string[];
  /** The permissions currently ticked. */
  selected: readonly string[];
  disabled: boolean;
  onChange: (next: string[]) => void;
  others?: readonly OtherAccessChoice[];
  activeOther?: string | null;
  onOther?: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack}>
      <PermissionPicker
        held={selected}
        available={available}
        onChange={onChange}
        disabled={disabled}
        others={others}
        activeOther={activeOther}
        onOther={onOther}
      />
      {!selected.length && !activeOther ? (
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
