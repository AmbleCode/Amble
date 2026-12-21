import { Check, Square } from "lucide-react-native";
import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import {
  DEVICE_PERMISSION_GROUPS,
  DEVICE_PERMISSION_GROUP_IDS,
  type DevicePermissionGroupId,
} from "@getpaseo/protocol/remote-access";
import { DEVICE_PERMISSION_GROUP_COPY } from "./permission-groups";

/** Choose what a paired Owner device may do, one clear group at a time. */
export function PermissionGroupPicker({
  selected,
  disabled,
  onChange,
  testIDPrefix = "permission-group",
}: {
  selected: readonly DevicePermissionGroupId[];
  disabled: boolean;
  onChange: (next: DevicePermissionGroupId[]) => void;
  testIDPrefix?: string;
}) {
  const toggle = useCallback(
    (id: DevicePermissionGroupId) => {
      const next = selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id];
      onChange(DEVICE_PERMISSION_GROUP_IDS.filter((item) => next.includes(item)));
    },
    [onChange, selected],
  );
  return (
    <View style={styles.stack}>
      {DEVICE_PERMISSION_GROUPS.map((group) => {
        const copy = DEVICE_PERMISSION_GROUP_COPY[group.id];
        const checked = selected.includes(group.id);
        const state = { checked, disabled };
        return (
          <PressHighlight
            key={group.id}
            testID={`${testIDPrefix}-${group.id}`}
            accessibilityRole="checkbox"
            accessibilityLabel={copy.label}
            accessibilityState={state}
            aria-checked={checked}
            disabled={disabled}
            onPress={() => toggle(group.id)}
            highlightStyle={styles.pressed}
            style={styles.row}
          >
            {checked ? (
              <Check size={20} color={styles.label.color} />
            ) : (
              <Square size={20} color={styles.label.color} />
            )}
            <View style={styles.copy}>
              <Text style={styles.label}>{copy.label}</Text>
              <Text style={styles.hint}>{copy.description}</Text>
            </View>
          </PressHighlight>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "flex-start",
    minHeight: 44,
    paddingVertical: theme.spacing[1],
  },
  pressed: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  label: { color: theme.colors.foreground, fontWeight: theme.fontWeight.medium },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
}));
