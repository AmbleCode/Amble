import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";

/**
 * A disclosure in one of the two shapes this section needs: `row` is a padded
 * block inside a settings card, `button` is a bare text-button under a heading
 * with nothing around it. Children stay mounted after the first open so their
 * state survives collapsing.
 */
export function DisclosureRow({
  title,
  hint,
  testID,
  defaultOpen = false,
  variant = "row",
  children,
}: {
  title: string;
  hint?: string;
  testID?: string;
  defaultOpen?: boolean;
  variant?: "row" | "button";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [opened, setOpened] = useState(defaultOpen);
  const toggle = useCallback(() => {
    setOpen((current) => {
      setOpened(true);
      return !current;
    });
  }, []);
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const control = (
    <Button
      size="sm"
      variant="ghost"
      onPress={toggle}
      accessibilityLabel={`${open ? "Hide" : "Show"} ${title}`}
      accessibilityState={accessibilityState}
      testID={testID ? `${testID}-toggle` : undefined}
    >
      {open ? "Hide" : "Show"}
    </Button>
  );
  const body = opened ? <View style={!open ? styles.hidden : null}>{children}</View> : null;
  if (variant === "button") {
    return (
      <View style={styles.buttonSection} testID={testID}>
        {/* A text button shrink-wraps; a full-width box would read as a field. */}
        <View style={styles.buttonControl}>{control}</View>
        {body}
      </View>
    );
  }
  return (
    <View style={styles.rowSection} testID={testID}>
      <View style={styles.header}>
        <View style={styles.copy}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          {hint ? <Text style={settingsStyles.rowHint}>{hint}</Text> : null}
        </View>
        {control}
      </View>
      {body}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The card is the grouping for a row, so a disclosure inside one is a single
  // padded block rather than a row wrapped in another row's padding.
  rowSection: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[3],
  },
  buttonSection: { gap: theme.spacing[2] },
  buttonControl: { alignSelf: "flex-start" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  hidden: { display: "none" },
}));
