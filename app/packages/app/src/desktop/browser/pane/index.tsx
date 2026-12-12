// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { RenderBrowserAppControls } from "./app-controls";
export type { BrowserAppNavigation, RenderBrowserAppControls } from "./app-controls";
import type { PreviewSizeScope } from "@/desktop/browser/store";

interface BrowserPaneProps {
  previewBridge?: {
    attachFrame?(input: { viewerId: string; frame: HTMLIFrameElement | null }): void;
    state(input: { viewerId: string }): Promise<{ state: string }>;
  };
  browserId: string;
  serverId: string;
  workspaceId: string;
  cwd: string | null;
  isInteractive?: boolean;
  onFocusPane?: () => void;
  fitToPane?: boolean;
  compact?: boolean;
  expanded?: boolean;
  toolbarActions?: ReactNode;
  renderAppControls?: RenderBrowserAppControls;
  /** Used by the desktop pane, the only one with a size picker. */
  previewSize?: PreviewSizeScope;
}

export function BrowserPane({ browserId }: BrowserPaneProps) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const titleStyle = useMemo(
    () => [styles.title, { color: theme.colors.foreground }],
    [theme.colors.foreground],
  );
  const subtitleStyle = useMemo(
    () => [styles.subtitle, { color: theme.colors.foregroundMuted }],
    [theme.colors.foregroundMuted],
  );

  return (
    <View style={styles.container}>
      <Text style={titleStyle}>{t("workspace.browser.unavailable.title")}</Text>
      <Text style={subtitleStyle}>{t("workspace.browser.session", { browserId })}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
  },
}));
