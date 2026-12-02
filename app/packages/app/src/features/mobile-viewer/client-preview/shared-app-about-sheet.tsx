import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PreviewAppIcon } from "@getpaseo/protocol/preview-app-icon";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ProjectIconView } from "@/components/project-icon-view";
import { useCachedAppIcons } from "./app-icon-cache";
import { APP_LIBRARY_SECTION_ICON_SIZE } from "./app-library-layout";
import { sharedAppInitials, SHARED_APP_SCOPE_NOTICE } from "./shared-app-tile";
import { SharedAppSafety } from "./shared-app-safety";
import type { ComponentProps } from "react";

const header = { title: "About this app" };

/** Public saved identity only: opening About never connects to or starts an app. */
export function SharedAppAboutSheet({
  label,
  connectionId,
  icon,
  safetyBridge,
  onClose,
}: {
  label: string;
  connectionId?: string;
  icon?: PreviewAppIcon | null;
  safetyBridge?: ComponentProps<typeof SharedAppSafety>["safetyBridge"];
  onClose(): void;
}) {
  const cachedIcons = useCachedAppIcons();
  const displayedIcon = icon === undefined && connectionId ? cachedIcons[connectionId] : icon;
  return (
    <AdaptiveModalSheet
      visible
      webOverlay
      header={header}
      onClose={onClose}
      testID="shared-app-about"
    >
      <View style={styles.identity}>
        <ProjectIconView
          iconDataUri={
            displayedIcon ? `data:${displayedIcon.mimeType};base64,${displayedIcon.data}` : null
          }
          initial={sharedAppInitials(label)}
          projectViewKey={connectionId ?? label}
          size={APP_LIBRARY_SECTION_ICON_SIZE}
          textStyle={styles.iconText}
        />
        <Text style={styles.name} testID="shared-app-about-name">
          {label}
        </Text>
      </View>
      <View style={styles.scope}>
        <Text style={styles.scopeTitle}>App-only access</Text>
        <Text style={styles.description}>{SHARED_APP_SCOPE_NOTICE}</Text>
      </View>
      {connectionId ? (
        <SharedAppSafety
          key={connectionId}
          connectionId={connectionId}
          label={label}
          safetyBridge={safetyBridge}
        />
      ) : null}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  iconText: { fontSize: theme.fontSize["2xl"], fontWeight: theme.fontWeight.medium },
  identity: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  name: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  scope: { gap: theme.spacing[2] },
  scopeTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
