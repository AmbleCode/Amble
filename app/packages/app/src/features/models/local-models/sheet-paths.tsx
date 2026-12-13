import { useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsRowHeader } from "@/components/settings/row-header";
import { settingsStyles } from "@/styles/settings";
import { isWeb } from "@/constants/platform";

/**
 * One way to get a model. The primary path shows its title and body at once. A secondary path
 * is a quiet row that expands on demand. Its body stays mounted while collapsed, so a running
 * status check or download keeps its state, and is removed from layout and the tab order.
 */
export function ModelPath({
  title,
  hint,
  primary = false,
  plain = false,
  expanded,
  onToggle,
  testID,
  children,
}: {
  title: string;
  hint?: string;
  primary?: boolean;
  /** Shows only the body, without a title or card, once models are already listed. */
  plain?: boolean;
  expanded: boolean;
  onToggle: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const open = plain || primary || expanded;
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const webProps = useMemo(
    () => (isWeb ? ({ "aria-expanded": expanded } as const) : null),
    [expanded],
  );
  const bodyStyle = [
    primary ? styles.primaryBody : styles.rowBody,
    plain ? styles.plainBody : null,
    open ? null : styles.hidden,
  ];
  return (
    <View style={plain ? undefined : settingsStyles.card} testID={testID}>
      {plain ? null : primary ? (
        <View style={styles.primaryHead}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        </View>
      ) : (
        <SettingsRowHeader
          label={title}
          hint={hint}
          accessibilityLabel={title}
          expanded={expanded}
          onPress={onToggle}
          accessibilityState={accessibilityState}
          webAccessibilityProps={webProps}
          testID={testID ? `${testID}-toggle` : undefined}
        />
      )}
      <View style={bodyStyle}>{children}</View>
    </View>
  );
}

/** A secondary path that opens something else, such as the manual form, rather than expanding. */
export function ModelPathLink({
  title,
  hint,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <View style={settingsStyles.card}>
      <SettingsRowHeader
        label={title}
        hint={hint}
        accessibilityLabel={title}
        onPress={onPress}
        disabled={disabled}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  primaryHead: {
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 20 },
  primaryBody: { gap: theme.spacing[3], padding: theme.spacing[4] },
  rowBody: {
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  plainBody: {},
  hidden: { display: "none" },
}));
