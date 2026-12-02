import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ProjectIconView } from "@/components/project-icon-view";
import { sharedAppInitials } from "./shared-app-tile";
import { useCachedAppIcons } from "./app-icon-cache";

/**
 * The full-surface cover shown while an app open is in flight.
 *
 * It is presentational only. The host screen owns when an open starts and when the cover is
 * dismissed — on ready, on the failure notice, or on cancel — because that screen already owns
 * the open, the viewer lifecycle and the selection revision. This component introduces no
 * lifecycle of its own.
 *
 * The cover renders opaque on its first frame. It used to fade in from zero, which made its
 * visibility depend on an animation frame actually being delivered: captured in a browser
 * harness, and equally in a backgrounded tab or under reduced motion, the cover sat at zero
 * opacity and the user saw only the screen behind it. A cover exists to confirm the tap landed,
 * so it is shown at once and left to be removed rather than animated in.
 */
export function OpeningOverlay({
  icon,
  connectionId,
  label,
  onCancel,
}: {
  icon?: import("@getpaseo/protocol/preview-app-icon").PreviewAppIcon | null;
  connectionId: string;
  label: string;
  onCancel(): void;
}) {
  const cachedIcon = useCachedAppIcons()[connectionId];
  const displayedIcon = icon === undefined ? cachedIcon : icon;
  return (
    <View accessibilityLiveRegion="assertive" style={styles.overlay} testID="app-opening-overlay">
      <ProjectIconView
        iconDataUri={
          displayedIcon ? `data:${displayedIcon.mimeType};base64,${displayedIcon.data}` : null
        }
        initial={sharedAppInitials(label).charAt(0)}
        initials={sharedAppInitials(label)}
        projectViewKey={connectionId}
        size={APP_OPENING_OVERLAY_ICON_SIZE}
        textStyle={styles.initial}
      />
      <Text accessibilityRole="header" style={styles.label} testID="app-opening-overlay-label">
        {label}
      </Text>
      <Text style={styles.status} testID="app-opening-overlay-status">
        Opening…
      </Text>
      <Button variant="outline" onPress={onCancel} testID="app-opening-overlay-cancel">
        Cancel
      </Button>
    </View>
  );
}

const APP_OPENING_OVERLAY_ICON_SIZE = 96;

const styles = StyleSheet.create((theme) => ({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.surface1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[6],
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  initial: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.medium },
}));
