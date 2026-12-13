import { useCallback, type ReactNode } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ChevronRight } from "lucide-react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { DotMascot } from "../mascot";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";

const Chevron = withUnistyles(ChevronRight, (theme) => ({ color: theme.colors.foregroundMuted }));

/** Members drawn before the rest become a number: fewer on a phone, so the name keeps its room. */
const SHOWN_MEMBERS = { wide: 7, compact: 3 };

/** One full-width team chat row in the Team chats card. */
export function TeamRowButton({
  faceId,
  members,
  membersTestID,
  trailing,
  divided,
  onPress,
  accessibilityLabel,
  testID,
  children,
}: {
  /** The Bot drawn for the team; none until it has one. */
  faceId: string | null;
  members: readonly { id: string }[];
  membersTestID: string;
  /** Drawn before the members, such as how many things wait. */
  trailing?: ReactNode;
  /** A line above it, for every row but the first. */
  divided: boolean;
  onPress(): void;
  accessibilityLabel: string;
  testID: string;
  /** The name and the lines under it. */
  children: ReactNode;
}) {
  const styles = useChordsStyles();
  const compact = useIsCompactFormFactor();
  const shown = compact ? SHOWN_MEMBERS.compact : SHOWN_MEMBERS.wide;
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      rowStyles.row,
      divided && hubStyles.needsDivider,
      pressed && styles.selected,
    ],
    [divided, styles],
  );
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={style}
      testID={testID}
    >
      {faceId ? <DotMascot identity={faceId} size={40} /> : <View style={rowStyles.noFace} />}
      <View style={rowStyles.body}>{children}</View>
      {trailing}
      {members.length > 0 && (
        <View style={rowStyles.members} testID={membersTestID}>
          {members.slice(0, shown).map((member) => (
            <DotMascot key={member.id} identity={member.id} size={24} />
          ))}
          {members.length > shown && (
            <Text style={styles.botRowSecondary}>+{members.length - shown}</Text>
          )}
        </View>
      )}
      <Chevron size={16} />
    </PressHighlight>
  );
}

const rowStyles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  noFace: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  body: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  members: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
