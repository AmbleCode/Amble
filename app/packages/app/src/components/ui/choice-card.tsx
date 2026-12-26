// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted from the Orchestrate mode picker.
import { useMemo, type ComponentType, type KeyboardEvent } from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import { isWeb } from "@/constants/platform";
import { ICON_SIZE, type Theme } from "@/styles/theme";

type ChoiceIcon = ComponentType<{ color: string; size: number }>;

function IconGlyph({ Icon, iconColor }: { Icon: ChoiceIcon; iconColor: string }) {
  return <Icon size={ICON_SIZE.lg} color={iconColor} />;
}
function CheckGlyph({ iconColor }: { iconColor: string }) {
  return <Check size={ICON_SIZE.sm} color={iconColor} />;
}
const ThemedIcon = withUnistyles(IconGlyph);
const ThemedCheck = withUnistyles(CheckGlyph);
const selectedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foreground });
const mutedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foregroundMuted });

/** A selectable icon/title/description card, shared with the Orchestrate mode picker. */
export function ChoiceCard({
  title,
  description,
  Icon,
  selected,
  dimmed = false,
  role = "radio",
  testID,
  checkTestID,
  panelId,
  onPress,
  onKeyDown,
}: {
  title: string;
  description: string;
  Icon: ChoiceIcon;
  selected: boolean;
  dimmed?: boolean;
  role?: "radio" | "tab";
  testID?: string;
  checkTestID?: string;
  panelId?: string;
  onPress: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const state = useMemo(
    () => (role === "tab" ? { selected } : { checked: selected }),
    [role, selected],
  );
  const cardStyle = useMemo(
    () => [styles.card, selected && styles.selected, dimmed && styles.dimmed],
    [dimmed, selected],
  );
  const tabIndex: 0 | -1 = selected ? 0 : -1;
  const webProps = isWeb
    ? { onKeyDown, "aria-controls": panelId, tabIndex: role === "tab" ? tabIndex : undefined }
    : {};
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={state}
      aria-checked={role === "radio" ? selected : undefined}
      aria-selected={role === "tab" ? selected : undefined}
      accessibilityLabel={`${title}. ${description}`}
      testID={testID}
      onPress={onPress}
      style={cardStyle}
      {...webProps}
    >
      <View style={styles.header}>
        <ThemedIcon Icon={Icon} uniProps={selected ? selectedIconMapping : mutedIconMapping} />
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {selected ? (
          <View style={styles.check} testID={checkTestID}>
            <ThemedCheck uniProps={selectedIconMapping} />
          </View>
        ) : null}
      </View>
      <Text style={styles.description} numberOfLines={2}>
        {description}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flex: 1,
    minHeight: 44,
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  selected: { backgroundColor: theme.colors.surface3, borderColor: theme.colors.accentBorder },
  dimmed: { opacity: theme.opacity[50] },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  check: { alignItems: "center", justifyContent: "center" },
}));
