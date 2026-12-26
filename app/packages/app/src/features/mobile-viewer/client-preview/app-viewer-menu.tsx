import { useCallback, useState } from "react";
import { View } from "react-native";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import type { BrowserAppNavigation } from "@/desktop/browser/pane";
import { SharedAppAboutSheet } from "./shared-app-about-sheet";
import { ProjectIconView } from "@/components/project-icon-view";

const ThemedMore = withUnistyles(MoreHorizontal);
const menuIconColor = (theme: Theme) => ({ color: theme.colors.foreground });

/** Sibling of the app surface, never part of the shared document. */
export function AppViewerMenu({
  icon,
  title,
  connectionId,
  navigation,
  onBack,
  keyboard,
  rotate,
}: {
  icon?: import("@getpaseo/protocol/preview-app-icon").PreviewAppIcon | null;
  title: string;
  connectionId?: string;
  navigation?: BrowserAppNavigation;
  onBack(): void;
  keyboard?: () => void;
  rotate?: () => void;
}) {
  const [showNavigation, setShowNavigation] = useState(false);
  const [about, setAbout] = useState(false);
  const toggleNavigation = useCallback(() => setShowNavigation((value) => !value), []);
  const toggleAbout = useCallback(() => setAbout((value) => !value), []);
  const dismissAbout = useCallback(() => setAbout(false), []);
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.row}>
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger
            accessibilityRole="button"
            style={styles.trigger}
            accessibilityLabel="App menu"
            accessibilityHint="Reload, return to your apps, and more"
            testID="viewer-app-menu"
          >
            <ThemedMore size={ICON_SIZE.md} uniProps={menuIconColor} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={260} sheetTitle={title}>
            <View style={styles.identity}>
              <ProjectIconView
                iconDataUri={icon ? `data:${icon.mimeType};base64,${icon.data}` : null}
                initial={title.charAt(0)}
                projectViewKey={title}
                size={32}
                textStyle={styles.text}
              />
              <DropdownMenuLabel>{title}</DropdownMenuLabel>
            </View>
            {navigation?.back ? (
              <DropdownMenuItem disabled={!navigation.canGoBack} onSelect={navigation.back}>
                Back
              </DropdownMenuItem>
            ) : null}
            {navigation?.forward ? (
              <DropdownMenuItem disabled={!navigation.canGoForward} onSelect={navigation.forward}>
                Forward
              </DropdownMenuItem>
            ) : null}
            {navigation?.reload ? (
              <DropdownMenuItem onSelect={navigation.reload}>Reload app</DropdownMenuItem>
            ) : null}
            {keyboard ? <DropdownMenuItem onSelect={keyboard}>Keyboard</DropdownMenuItem> : null}
            {rotate ? <DropdownMenuItem onSelect={rotate}>Rotate</DropdownMenuItem> : null}
            {navigation?.back && navigation.forward ? (
              <DropdownMenuItem selected={showNavigation} onSelect={toggleNavigation}>
                Show page navigation
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={toggleAbout}>About this app</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onBack}>Back to your apps</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {showNavigation && navigation?.back && navigation.forward ? (
          <View style={styles.navigation}>
            <Button variant="ghost" disabled={!navigation.canGoBack} onPress={navigation.back}>
              Back
            </Button>
            <Button
              variant="ghost"
              disabled={!navigation.canGoForward}
              onPress={navigation.forward}
            >
              Forward
            </Button>
          </View>
        ) : null}
      </View>
      {about ? (
        <SharedAppAboutSheet
          label={title}
          connectionId={connectionId}
          icon={icon}
          onClose={dismissAbout}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    padding: theme.spacing[2],
    gap: theme.spacing[2],
  },
  overlay: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[2],
    zIndex: 10,
    maxWidth: "90%",
    alignItems: "flex-end",
    gap: theme.spacing[2],
  },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: theme.spacing[2] },
  trigger: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
  },
  navigation: {
    flexDirection: "row",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
