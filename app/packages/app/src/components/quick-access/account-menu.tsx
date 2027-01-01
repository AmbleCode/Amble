import { router, usePathname } from "expo-router";
import Settings from "lucide-react-native/icons/settings";
import UserRound from "lucide-react-native/icons/user-round";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SidebarHelpMenuItems } from "@/components/sidebar/sidebar-help-menu";
import {
  useSidebarNavActions,
  type SidebarNavAction,
} from "@/components/sidebar/use-sidebar-nav-actions";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { useSharedAppsNavState } from "@/components/sidebar/use-shared-apps-nav";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isWeb } from "@/constants/platform";
import { useActivityCounts } from "@/features/navigation/activity/hooks";
import { useImportSession } from "@/hooks/use-import-session";
import { useShortcutKeys } from "@/keyboard";
import { density } from "@/styles/density";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { useSidebarNavItems } from "@/sidebar-nav";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { useAccountIdentity } from "./use-account-identity";

const ThemedUserRound = withUnistyles(UserRound);
const ThemedSettings = withUnistyles(Settings);
const pictureIconMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});

/** Destinations this menu lists while the Quick Access Bar shows no icon for them. */
const MENU_DESTINATIONS = ["library", "search", "activity", "waiting", "shared-apps"] as const;
type MenuDestination = (typeof MENU_DESTINATIONS)[number];

function isMenuDestination(id: string): id is MenuDestination {
  return (MENU_DESTINATIONS as readonly string[]).includes(id);
}

function DestinationItem({
  action,
  count,
  onBeforeNavigate,
}: {
  action: SidebarNavAction;
  count: number;
  onBeforeNavigate: () => void;
}) {
  const handleSelect = useCallback(() => {
    // Search opens over the current screen, so cancelling it returns to the open sidebar.
    if (action.id !== "search") onBeforeNavigate();
    action.onPress();
  }, [action, onBeforeNavigate]);
  const trailing = useMemo(() => {
    if (count > 0) return <Text style={styles.count}>{count}</Text>;
    return action.shortcutKeys ? <Shortcut chord={action.shortcutKeys} /> : null;
  }, [action.shortcutKeys, count]);
  return (
    <DropdownMenuItem testID={action.testID} trailing={trailing} onSelect={handleSelect}>
      {action.label}
    </DropdownMenuItem>
  );
}

/** The account's initial, or a plain person for an account without an email. */
function ProfilePicture({ initial }: { initial: string }) {
  return (
    <View style={styles.picture} testID="quick-access-profile-picture">
      {initial ? (
        <Text style={styles.initial}>{initial}</Text>
      ) : (
        <ThemedUserRound size={16} uniProps={pictureIconMapping} />
      )}
    </View>
  );
}

/**
 * The profile picture and the account menu behind it. Amble receives no profile photo and no team
 * list, so the picture is the account's initial and no team switching is offered.
 */
export function QuickAccessAccountMenu({
  onBeforeNavigate,
  showName = false,
  asIcon = false,
}: {
  onBeforeNavigate: () => void;
  /** Draws the account's name beside the picture, for the wide sidebar's footer. */
  showName?: boolean;
  /** Sizes it as one of the sidebar's bottom-row icons. */
  asIcon?: boolean;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const identity = useAccountIdentity();
  const activeWorkspace = useActiveWorkspaceSelection();
  const actions = useSidebarNavActions();
  const { items } = useSidebarNavItems("header");
  const sharedApps = useSharedAppsNavState();
  const activity = useActivityCounts();
  const settingsKeys = useShortcutKeys("paseo/settings.toggle");
  const { open: openImportSession, sheet: importSessionSheet } = useImportSession();
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const handleFocus = useCallback(() => {
    setFocused(!isWeb || Boolean(document.activeElement?.matches(":focus-visible")));
  }, []);
  const handleBlur = useCallback(() => setFocused(false), []);

  const destinations = items.flatMap((item) => {
    // A row that is switched on has its own icon on the bar.
    if (item.kind !== "builtin" || item.visible || !isMenuDestination(item.id)) return [];
    if (item.id === "shared-apps" && !sharedApps.available) return [];
    return [item.id];
  });
  // What the old rows counted: work needing attention, and apps saved on this device.
  const menuCounts: Partial<Record<MenuDestination, number>> = {
    activity: activity.total,
    "shared-apps": sharedApps.count,
  };
  const openAccount = useCallback(() => {
    onBeforeNavigate();
    router.push(buildSettingsSectionRoute("account"));
  }, [onBeforeNavigate]);
  const openSettings = useCallback(() => {
    openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: false });
  }, [activeWorkspace]);
  const settingsTrailing = useMemo(
    () => (settingsKeys ? <Shortcut chord={settingsKeys} /> : null),
    [settingsKeys],
  );
  const initial = identity.email?.trim().charAt(0).toUpperCase() ?? "";
  const selected = open || pathname.startsWith("/settings");
  // With no account the button is a settings button; sign-in, Import and Help stay behind it.
  const label = identity.signedIn ? t("quickAccess.account") : t("sidebar.actions.settings");
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const { touchScreen } = usePointerCapabilities();
  const triggerStyle = useCallback(
    ({ hovered }: { hovered: boolean }) => [
      styles.trigger,
      showName && styles.triggerNamed,
      touchScreen && styles.triggerTouch,
      asIcon && styles.triggerIcon,
      (hovered || selected) && styles.triggerHighlighted,
      focused && styles.triggerFocused,
    ],
    [asIcon, focused, selected, showName, touchScreen],
  );

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <Tooltip delayDuration={300} enabledOnDesktop={!open}>
          <TooltipTrigger asChild>
            <View style={showName ? styles.triggerSlot : undefined}>
              <DropdownMenuTrigger
                style={triggerStyle}
                testID="sidebar-account-menu"
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={accessibilityState}
                onFocus={handleFocus}
                onBlur={handleBlur}
              >
                {identity.signedIn ? (
                  <ProfilePicture initial={initial} />
                ) : (
                  <ThemedSettings size={ICON_SIZE.md} uniProps={pictureIconMapping} />
                )}
                {showName ? (
                  <Text numberOfLines={1} style={styles.name} testID="sidebar-account-name">
                    {identity.signedIn
                      ? (identity.email ?? t("quickAccess.signedIn"))
                      : t("quickAccess.signIn")}
                  </Text>
                ) : null}
              </DropdownMenuTrigger>
            </View>
          </TooltipTrigger>
          <TooltipContent side="right" offset={8} testID="sidebar-account-menu-tooltip">
            <Text style={styles.tooltipText}>{label}</Text>
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          side="top"
          align="start"
          offset={8}
          width={264}
          scrollable
          testID="quick-access-account-menu"
        >
          <DropdownMenuHint testID="quick-access-account-identity">
            {identity.signedIn
              ? (identity.email ?? t("quickAccess.signedIn"))
              : t("quickAccess.signedOut")}
          </DropdownMenuHint>
          <DropdownMenuItem testID="sidebar-account" onSelect={openAccount}>
            {identity.signedIn ? t("settings.sections.account") : t("quickAccess.signIn")}
          </DropdownMenuItem>
          <DropdownMenuItem
            testID="sidebar-settings"
            trailing={settingsTrailing}
            onSelect={openSettings}
          >
            {t("sidebar.actions.settings")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t("quickAccess.moreDestinations")}</DropdownMenuLabel>
          {destinations.map((id) => (
            <DestinationItem
              key={id}
              action={actions[id]}
              count={menuCounts[id] ?? 0}
              onBeforeNavigate={onBeforeNavigate}
            />
          ))}
          <DropdownMenuItem testID="sidebar-import-session" onSelect={openImportSession}>
            {t("importSession.title")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <View testID="sidebar-help-menu">
            <SidebarHelpMenuItems />
          </View>
        </DropdownMenuContent>
      </DropdownMenu>
      {importSessionSheet}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
  },
  triggerSlot: { flex: 1, minWidth: 0 },
  triggerNamed: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "flex-start",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
  },
  name: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  triggerTouch: { width: 44, height: 44 },
  triggerIcon: { width: density.iconButton, height: density.iconButton },
  triggerHighlighted: { backgroundColor: theme.colors.surfaceSidebarHover },
  triggerFocused: {
    outlineColor: theme.colors.accentBright,
    outlineWidth: 2,
    outlineStyle: "solid",
    outlineOffset: -2,
  },
  picture: {
    width: 26,
    height: 26,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  count: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  tooltipText: {
    color: theme.colors.popoverForeground,
    fontSize: theme.fontSize.base,
  },
}));
