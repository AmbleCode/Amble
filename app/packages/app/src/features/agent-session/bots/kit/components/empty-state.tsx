import { createContext, useContext, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Icon, type KitIcon } from "./icon";
import { Text } from "./text";

/**
 * What a place shows instead of a shared screen's empty state, where the screen is one part of a
 * longer page and a large centred message would not fit (Home's Needs you).
 */
export const EmptyStateStandIn = createContext<ReactNode>(null);

/**
 * What a list shows while it has nothing in it: a muted noun phrase, a line on how to make
 * something appear, and at most one ghost button (`DESIGN.md` §4). It centers in the room its
 * screen leaves.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  testID,
}: {
  icon?: KitIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  testID?: string;
}) {
  const standIn = useContext(EmptyStateStandIn);
  if (standIn) return standIn;
  return (
    <View style={styles.root} testID={testID}>
      {icon ? (
        <View style={styles.icon}>
          <Icon icon={icon} size={32} color="muted-foreground" />
        </View>
      ) : null}
      <View style={styles.words}>
        <Text tone="muted" style={styles.center}>
          {title}
        </Text>
        {description ? (
          <Text variant="caption" tone="muted" style={styles.center}>
            {description}
          </Text>
        ) : null}
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[8],
    paddingTop: theme.spacing[6],
    paddingBottom: theme.spacing[16],
  },
  icon: { paddingBottom: theme.spacing[4] },
  words: { maxWidth: 288, alignItems: "center", gap: theme.spacing[1.5] },
  center: { textAlign: "center" },
  action: { alignItems: "center", alignSelf: "stretch", paddingTop: theme.spacing[4] },
}));
