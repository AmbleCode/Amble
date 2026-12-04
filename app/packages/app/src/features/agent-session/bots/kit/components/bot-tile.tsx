import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { BotFace } from "./bot-face";
import { Icon } from "./icon";
import { PressRow } from "./press-row";
import { Text } from "./text";

/**
 * A Bot in the list of Bots: its face, its name, its status line and what it does. `menu` (the
 * roster menu) takes the chevron's place when given.
 */
export function BotTile({
  name,
  seed,
  title,
  status,
  menu,
  onPress,
  testID,
}: {
  name: string;
  seed: string;
  /** What the Bot does. */
  title?: string;
  /** The Bot's one status line (`DESIGN.md` §5). */
  status?: string;
  menu?: ReactNode;
  working?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <View style={styles.frame}>
      <PressRow
        accessibilityRole="button"
        accessibilityLabel={name}
        onPress={onPress}
        style={styles.tile}
        testID={testID}
      >
        <BotFace seed={seed} name={name} size={44} />
        <View style={styles.text}>
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          {status ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {status}
            </Text>
          ) : null}
          {title ? (
            <Text tone="muted" numberOfLines={2}>
              {title}
            </Text>
          ) : null}
        </View>
        {menu ? null : <Icon icon={ChevronRight} size={14} color="muted-foreground" />}
      </PressRow>
      {menu ? <View style={styles.menu}>{menu}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { flexDirection: "row", alignItems: "center" },
  tile: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  menu: { paddingRight: theme.spacing[2] },
}));
