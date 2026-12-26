import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SettingsDetailRow } from "./detail-row";

export interface ServiceStatus {
  label: string;
  variant: StatusBadgeVariant;
}

const MARK_HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
  "aria-hidden": true,
} as const;

/** The fixed column before a service's name, so names line up with and without a mark. */
export function SettingsRowMark({ children }: { children: ReactNode }) {
  return (
    <View style={styles.mark} {...MARK_HIDDEN}>
      {children}
    </View>
  );
}

/**
 * A connected service: its mark, name, a summary and its status. Opens the service's detail page;
 * the row is handed back so the page can return focus to it.
 */
export function SettingsServiceRow({
  title,
  mark,
  hint,
  footer,
  status,
  onOpen,
  testID,
}: {
  title: string;
  /** `null` keeps the column empty for a service without a mark; leave out for no column. */
  mark?: ReactNode;
  hint?: string;
  footer?: ReactNode;
  status?: ServiceStatus;
  onOpen: (row: View | null) => void;
  testID?: string;
}) {
  const compact = useIsCompactFormFactor();
  const row = useRef<View>(null);
  const open = useCallback(() => onOpen(row.current), [onOpen]);
  const label = status?.label;
  const variant = status?.variant;
  const badge = useMemo(
    () => (label ? <StatusBadge label={label} variant={variant} /> : null),
    [label, variant],
  );
  const leading = useMemo(
    () => (mark === undefined ? undefined : <SettingsRowMark>{mark}</SettingsRowMark>),
    [mark],
  );
  return (
    <View ref={row} collapsable={false}>
      <SettingsDetailRow
        label={title}
        leading={leading}
        labelAccessory={compact ? badge : undefined}
        trailing={compact ? undefined : badge}
        hint={hint}
        footer={footer}
        onPress={open}
        accessibilityLabel={status ? `${title}, ${status.label}` : title}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  mark: {
    width: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
  },
}));
