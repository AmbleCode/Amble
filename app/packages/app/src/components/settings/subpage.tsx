// In-panel detail pages under a settings page. A page stays mounted when it is not showing, so a
// form keeps what was typed and opening or leaving a page starts and stops nothing.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { AccessibilityInfo, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { SettingsBackLink } from "./detail-header";

/** What a page shell needs to draw a compact back header for the open page. */
export interface SettingsSubpageChrome {
  id: string;
  title: string;
  close: () => void;
}

/**
 * Provided by a page shell that draws headers. It drops its own title while a page is open, and on
 * compact layouts its back button closes the page. Absent, the page draws its header itself.
 */
export const SettingsSubpageChromeContext = createContext<
  ((chrome: SettingsSubpageChrome | null) => void) | null
>(null);

export interface SettingsSubpageNavigation {
  openId: string | null;
  /** `opener` is the row that leads here; it gets focus back when the page closes. */
  open: (id: string, opener?: RefObject<View | null>) => void;
  close: () => void;
}

const NavigationContext = createContext<
  (SettingsSubpageNavigation & { parentLabel: string }) | null
>(null);

export function focusSettingsRow(row: View | null | undefined) {
  if (!row) return;
  if (!isWeb) {
    AccessibilityInfo.sendAccessibilityEvent(row, "focus");
    return;
  }
  const element = row as unknown as HTMLElement;
  if (!element.isConnected) return;
  element.querySelector<HTMLElement>('[role="button"], button')?.focus();
}

/** `scope` is what the pages belong to, such as a computer; changing it leaves the open page. */
export function useSettingsSubpageState(scope: string | null = null): SettingsSubpageNavigation {
  const [page, setPage] = useState<{ id: string; scope: string | null } | null>(null);
  const openId = page && page.scope === scope ? page.id : null;
  const opener = useRef<RefObject<View | null> | undefined>(undefined);
  const restore = useRef(false);
  const open = useCallback(
    (id: string, from?: RefObject<View | null>) => {
      if (from) opener.current = from;
      setPage({ id, scope });
    },
    [scope],
  );
  const close = useCallback(() => {
    restore.current = true;
    setPage(null);
  }, []);
  useEffect(() => {
    if (openId !== null || !restore.current) return;
    restore.current = false;
    // After the page has been laid out again, or there is nothing to focus yet.
    const frame = requestAnimationFrame(() => focusSettingsRow(opener.current?.current));
    return () => cancelAnimationFrame(frame);
  }, [openId]);
  return useMemo(() => ({ openId, open, close }), [openId, open, close]);
}

export function SettingsSubpages({
  navigation,
  parentLabel,
  children,
}: {
  navigation: SettingsSubpageNavigation;
  /** The page these open from, named beside the back arrow. */
  parentLabel: string;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ ...navigation, parentLabel }), [navigation, parentLabel]);
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

const NO_PAGES = {
  openId: null,
  open: () => {},
  close: () => {},
  parentLabel: "",
};

/** Outside `SettingsSubpages` nothing opens, so a section rendered alone shows its rows only. */
export function useSettingsSubpages() {
  return useContext(NavigationContext) ?? NO_PAGES;
}

/** What the pages open from. Hidden, not unmounted, while one of them is showing. */
export function SettingsSubpageOverview({ children }: { children: ReactNode }) {
  const { openId } = useSettingsSubpages();
  return <View style={openId === null ? undefined : styles.hidden}>{children}</View>;
}

export function SettingsSubpage({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const { openId, close, parentLabel } = useSettingsSubpages();
  const setChrome = useContext(SettingsSubpageChromeContext);
  const compact = useIsCompactFormFactor();
  const open = openId === id;
  useLayoutEffect(() => {
    if (!open || !setChrome) return;
    setChrome({ id, title, close });
    return () => setChrome(null);
  }, [open, setChrome, id, title, close]);
  return (
    <View style={open ? styles.page : styles.hidden} testID={`settings-subpage-${id}`}>
      {setChrome && compact ? null : (
        <View style={styles.header}>
          <SettingsBackLink
            label={parentLabel}
            onPress={close}
            testID={`settings-subpage-${id}-back`}
          />
          <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: { width: "100%" },
  hidden: { display: "none" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    marginBottom: theme.spacing[6],
    paddingHorizontal: theme.spacing[1],
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
