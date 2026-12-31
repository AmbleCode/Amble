// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import PanelLeft from "lucide-react-native/icons/panel-left";
import PanelRight from "lucide-react-native/icons/panel-right";
import type { StyleProp, ViewStyle } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { HeaderToggleButton } from "@/components/headers/header-toggle-button";
import { SidebarCloseButton } from "@/components/headers/sidebar-close-button";
import {
  extraMutedIconColorMapping,
  iconButtonChromeGlyphSize,
  mutedIconColorMapping,
} from "@/components/ui/icon-button-chrome";
import { useHasWindowChromeObstruction } from "@/utils/desktop-window";
import type { ShortcutKey } from "@/utils/format-shortcut";

const ThemedPanelLeft = withUnistyles(PanelLeft);
const ThemedPanelRight = withUnistyles(PanelRight);

const EXPLORER_TOGGLE_KEYS: ShortcutKey[] = ["mod", "E"];

interface WorkspaceExplorerToggleProps {
  onPress: () => void;
  label: string;
  tooltipLabel: string;
  accessibilityState: { expanded: boolean };
  mobile: boolean;
  side: "left" | "right";
  tooltipSide?: "left" | "bottom";
  style?: StyleProp<ViewStyle>;
}

function WorkspaceExplorerToggle({
  onPress,
  label,
  tooltipLabel,
  accessibilityState,
  mobile,
  side,
  tooltipSide = "left",
  style,
}: WorkspaceExplorerToggleProps) {
  const Icon = side === "left" ? ThemedPanelLeft : ThemedPanelRight;
  return (
    <HeaderToggleButton
      testID="workspace-explorer-toggle"
      onPress={onPress}
      tooltipLabel={tooltipLabel}
      tooltipKeys={EXPLORER_TOGGLE_KEYS}
      tooltipSide={tooltipSide}
      style={style}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
    >
      <Icon
        size={iconButtonChromeGlyphSize("large")}
        uniProps={mobile ? mutedIconColorMapping : extraMutedIconColorMapping}
      />
    </HeaderToggleButton>
  );
}

export function useWorkspaceExplorerControls({
  hasWorkspace,
  compact,
  focusMode,
  expanded,
  side,
  onToggle,
}: {
  hasWorkspace: boolean;
  compact: boolean;
  focusMode: boolean;
  expanded: boolean;
  side: "left" | "right";
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const hasLeadingWindowControls = useHasWindowChromeObstruction("top-left");
  // A compact header beside a right-hand dock takes the titlebar's height on macOS.
  const inDesktopTitlebar =
    side === "right" && hasLeadingWindowControls && hasWorkspace && !compact && !focusMode;
  // An open dock carries its own toggle, so the workspace header draws none.
  const docked = expanded && !compact && !focusMode;

  return useMemo(() => {
    const props = {
      label: expanded
        ? t("workspace.tabs.explorerSidebar.close")
        : t("workspace.tabs.explorerSidebar.open"),
      tooltipLabel: t("workspace.tabs.explorerSidebar.toggle"),
      onPress: onToggle,
      accessibilityState: { expanded },
      side,
    };

    if (docked) {
      return {
        inDesktopTitlebar,
        headerAction: null,
        compactAction: null,
        dockAction: (
          <WorkspaceExplorerToggle
            {...props}
            mobile={false}
            tooltipSide="bottom"
            style={styles.dockAction}
          />
        ),
      };
    }

    return {
      inDesktopTitlebar,
      headerAction: compact ? null : (
        <WorkspaceExplorerToggle {...props} mobile={false} style={styles.headerAction} />
      ),
      compactAction: <WorkspaceExplorerToggle {...props} mobile />,
      dockAction: compact ? (
        <SidebarCloseButton
          label={props.label}
          onPress={onToggle}
          testID="workspace-explorer-toggle"
          accessibilityState={props.accessibilityState}
        />
      ) : null,
    };
  }, [compact, docked, expanded, inDesktopTitlebar, onToggle, side, t]);
}

const styles = StyleSheet.create((theme) => ({
  // Applied only on wide headers (`!compact`), so compact never pulls into the right inset.
  headerAction: {
    marginRight: -theme.spacing[2],
  },
  dockAction: {
    // The dock divider is absolutely positioned. Match the other headers' content center.
    marginBottom: theme.borderWidth[1],
  },
}));
