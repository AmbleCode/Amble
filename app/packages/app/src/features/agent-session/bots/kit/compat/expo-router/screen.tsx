// One shared screen as the frame shows it: its place on the stack, and the header its
// `Stack.Screen` options describe, drawn with Amble's header pieces on every platform.
import { ArrowLeft } from "lucide-react-native";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useBotsStrings } from "../../strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { botsColor } from "../../tokens";
import { buttonGlyph, type KitIcon } from "../../components/icon";
import { IconButton } from "../../components/icon-button";
import { ContentSizedScreen } from "../../components/screen";
import { Text } from "../../components/text";
import type { SharedLocation } from "./locations";
import { router } from "./navigation";

/** A header button a screen asks for. */
export interface HeaderItem {
  type?: "button" | "menu" | "spacing";
  label: string;
  icon?: KitIcon | { type?: string; name?: string };
  onPress?: () => void;
  testID?: string;
}

/** What a screen sets through `Stack.Screen options`. Unknown native options are ignored. */
export interface ScreenOptions {
  title?: string;
  headerTitle?: string | ((props: { children: string }) => ReactNode);
  headerShown?: boolean;
  presentation?: string;
  sheetAllowedDetents?: unknown;
  headerSearchBarOptions?: {
    placeholder?: string;
    onChangeText?: (event: { nativeEvent: { text: string } }) => void;
    /** Where a platform draws its search button, and its colors: the frame's header has its own. */
    placement?: string;
    headerIconColor?: string;
    textColor?: string;
    hintTextColor?: string;
    onCancelButtonPress?: () => void;
    onClose?: () => void;
  };
  headerLeft?: () => ReactNode;
  headerRight?: () => ReactNode;
  unstable_headerLeftItems?: () => HeaderItem[];
  unstable_headerRightItems?: () => HeaderItem[];
  [option: string]: unknown;
}

/** Page or sheet: a form sheet and a modal open as a sheet beside the work. */
export function screenPresentation(options: ScreenOptions): "page" | "sheet" {
  const sheet =
    options.sheetAllowedDetents !== undefined ||
    ["formSheet", "modal", "pageSheet", "transparentModal"].includes(String(options.presentation));
  return sheet ? "sheet" : "page";
}

interface ScreenState {
  location: SharedLocation;
  focused: boolean;
  setOptions: (options: ScreenOptions) => void;
}

export const ScreenContext = createContext<ScreenState | null>(null);

export function useScreenState(): ScreenState | null {
  return useContext(ScreenContext);
}

function isKitIcon(icon: HeaderItem["icon"]): icon is KitIcon {
  return (
    typeof icon === "function" || (typeof icon === "object" && icon !== null && "$$typeof" in icon)
  );
}

function HeaderButton({ item }: { item: HeaderItem }) {
  const press = useCallback(() => item.onPress?.(), [item]);
  if (item.type === "spacing") return null;
  if (isKitIcon(item.icon))
    return (
      <IconButton icon={item.icon} label={item.label} onPress={press} testID={item.testID} />
    );
  return (
    <Button variant="ghost" size="sm" onPress={press}>
      {item.label}
    </Button>
  );
}

const BACK = buttonGlyph(ArrowLeft);

/** The header a screen's options describe: back, title, the screen's buttons and its search. */
export function SharedScreenHeader({
  options,
  actions,
}: {
  options: ScreenOptions;
  /** The frame's own buttons, drawn before the screen's. */
  actions?: readonly HeaderItem[];
}) {
  const { t } = useBotsStrings();
  const [query, setQuery] = useState("");
  const search = options.headerSearchBarOptions;
  const searchChanged = useCallback(
    (text: string) => {
      setQuery(text);
      search?.onChangeText?.({ nativeEvent: { text } });
    },
    [search],
  );
  const back = useCallback(() => router.back(), []);
  if (options.headerShown === false) return null;
  const title =
    typeof options.headerTitle === "string" ? options.headerTitle : (options.title ?? "");
  const canGoBack = router.canGoBack();
  const extras = [
    options.headerLeft,
    options.headerRight,
    options.unstable_headerLeftItems,
    options.unstable_headerRightItems,
    search,
  ];
  // A screen that asks for no header draws none, not an empty bar with its divider.
  if (!title && !canGoBack && !extras.some(Boolean)) return null;
  return (
    <View style={styles.header}>
      <View style={styles.bar}>
        {canGoBack ? (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={BACK}
            onPress={back}
            accessibilityLabel={t("Back")}
          >
            {t("Back")}
          </Button>
        ) : null}
        {options.headerLeft?.()}
        {options.unstable_headerLeftItems?.().map((item) => (
          <HeaderButton key={item.label} item={item} />
        ))}
        <Text variant="label" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {actions?.map((item) => (
          <HeaderButton key={item.label} item={item} />
        ))}
        {options.unstable_headerRightItems?.().map((item) => (
          <HeaderButton key={item.label} item={item} />
        ))}
        {options.headerRight?.()}
      </View>
      {search ? (
        <SearchField
          value={query}
          onChangeText={searchChanged}
          placeholder={t(search.placeholder ?? "Search")}
          clearAccessibilityLabel={t("Clear search")}
          fullWidth
        />
      ) : null}
    </View>
  );
}

/**
 * Hosts one shared screen: it hears the screen's `Stack.Screen` options and draws its header
 * over it. `focused` is whether this screen is the one the person is looking at.
 */
export function SharedScreen({
  location,
  focused = true,
  actions,
  children,
}: {
  location: SharedLocation;
  focused?: boolean;
  actions?: readonly HeaderItem[];
  children: ReactNode;
}) {
  const [options, setOptions] = useState<ScreenOptions>({});
  const state = useMemo(() => ({ location, focused, setOptions }), [focused, location]);
  const fitted = useContext(ContentSizedScreen);
  return (
    <ScreenContext.Provider value={state}>
      <View style={fitted ? undefined : styles.screen}>
        <SharedScreenHeader options={options} actions={actions} />
        <View style={fitted ? undefined : styles.body}>{children}</View>
      </View>
    </ScreenContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  header: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  bar: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: { flex: 1, minWidth: 0 },
  body: { flex: 1, minHeight: 0 },
}));
