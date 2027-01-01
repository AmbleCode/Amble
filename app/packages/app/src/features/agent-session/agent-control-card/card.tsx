import { useMemo, type ReactNode } from "react";
import { Image, Text, View } from "react-native";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";

const ThemedX = withUnistyles(X);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface AgentControlCardProps {
  testID: string;
  title: string;
  /** Why there is no picture. Shown only without one. */
  note: string;
  frame: { dataBase64: string; mimeType: string } | null;
  /** The themed icon drawn in place of a picture. */
  placeholder: ReactNode;
  /** Opens what the agent controls; absent where this device cannot show it. */
  onOpen?: () => void;
  openLabel: string;
  pictureLabel: string;
  hideLabel: string;
  onHide: () => void;
}

/** The card above the composer while an agent controls something: picture, name, open and hide. */
export function AgentControlCard({
  testID,
  title,
  note,
  frame,
  placeholder,
  onOpen,
  openLabel,
  pictureLabel,
  hideLabel,
  onHide,
}: AgentControlCardProps) {
  const compact = useIsCompactFormFactor();
  const source = useMemo(
    () => (frame ? { uri: `data:${frame.mimeType};base64,${frame.dataBase64}` } : null),
    [frame],
  );
  const pictureStyle = useMemo(
    () => [styles.thumbnail, compact && styles.thumbnailCompact],
    [compact],
  );

  return (
    <View style={styles.rail}>
      <View style={styles.card} testID={testID}>
        <PressHighlight
          highlightStyle={styles.picturePressed}
          accessibilityRole="button"
          accessibilityLabel={pictureLabel}
          onPress={onOpen}
          disabled={!onOpen}
          style={pictureStyle}
        >
          {source ? (
            <Image source={source} resizeMode="contain" style={styles.image} />
          ) : (
            placeholder
          )}
        </PressHighlight>
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {source ? null : (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              {note}
            </Text>
          )}
        </View>
        {onOpen ? (
          <Button variant="outline" size="sm" onPress={onOpen}>
            {openLabel}
          </Button>
        ) : null}
        <ToolbarButton label={hideLabel} onPress={onHide} compact={compact}>
          <ThemedX size={16} uniProps={mutedIcon} />
        </ToolbarButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  rail: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    marginHorizontal: "auto",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[2],
    flexShrink: 1,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  thumbnail: {
    width: 128,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  thumbnailCompact: { width: 96, height: 60 },
  picturePressed: { backgroundColor: theme.colors.surface3 },
  image: { width: "100%", height: "100%" },
  words: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
