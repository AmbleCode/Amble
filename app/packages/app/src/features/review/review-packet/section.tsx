import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { LucideIcon } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { RetainedPanel } from "@/components/retained-panel";
import { styles } from "./styles";

const ThemedChevronDown = withUnistyles(ChevronDown, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));
const ThemedChevronRight = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

/** Presentation only: folding a section preserves its existing owner's state. */
export function ReviewSection({
  title,
  summary,
  testID,
  visible,
  attentionKey,
  size,
  onOpenChange,
  icon,
  initialExpanded = false,
  disabled = false,
  toggleTestID,
  toggleLabel,
  status,
  children,
}: {
  title: string;
  summary: string;
  testID: string;
  visible: boolean;
  attentionKey?: string;
  size: "sm" | "md";
  onOpenChange?(open: boolean): void;
  icon?: LucideIcon;
  initialExpanded?: boolean;
  disabled?: boolean;
  toggleTestID?: string;
  toggleLabel?: string;
  status?: ReactNode;
  children(open: boolean): ReactNode;
}) {
  const [open, setOpen] = useState(initialExpanded || Boolean(attentionKey));
  useEffect(() => {
    if (attentionKey) setOpen(true);
  }, [attentionKey]);
  const toggle = useCallback(() => {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  }, [open, onOpenChange]);
  const expanded = useMemo(() => ({ expanded: open }), [open]);
  const label = useMemo(
    () => (
      <View style={styles.disclosureLabelRow}>
        <View style={[styles.disclosureLabel, size === "sm" && styles.disclosureWideLabel]}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={styles.body}>{summary}</Text>
          {size === "md" && status ? <View style={styles.compactStatus}>{status}</View> : null}
        </View>
        {size === "sm" ? status : null}
        {open ? <ThemedChevronDown /> : <ThemedChevronRight />}
      </View>
    ),
    [title, summary, open, size, status],
  );
  return (
    <View style={styles.disclosure} testID={testID}>
      <Button
        size={size}
        variant="ghost"
        style={styles.disclosureToggle}
        leftIcon={icon}
        disabled={disabled}
        accessibilityLabel={toggleLabel ?? title}
        accessibilityState={expanded}
        onPress={toggle}
        testID={toggleTestID ?? `${testID}-toggle`}
        trailing={label}
      />
      <RetainedPanel active={visible && open} style={styles.disclosureContent}>
        {children(open)}
      </RetainedPanel>
    </View>
  );
}
