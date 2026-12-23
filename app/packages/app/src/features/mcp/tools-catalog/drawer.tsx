import {
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { ScrollView } from "@/components/ui/scroll-view";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { ToolsCatalogColumns } from "./layout";

// Only the list is capped; header, action and search remain above its viewport.
const LIST_MAX_HEIGHT = 360;
const ThemedChevron = withUnistyles(ChevronDown);
const chevronColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface ToolsCatalogDrawerProps {
  title: string;
  subtitle?: string;
  searchLabel: string;
  query: string;
  onQueryChange(query: string): void;
  /** Optional controlled expansion. Omit to keep independent local state, initially open. */
  expanded?: boolean;
  onExpandedChange?(expanded: boolean): void;
  action?: ReactNode;
  /** Scope controls, such as a workspace picker, kept above the scrolling list. */
  toolbar?: ReactNode;
  children: ReactNode;
  testID?: string;
}

function drawerLayoutStyle(twoColumns: boolean, open: boolean) {
  if (!twoColumns) return styles.stacked;
  return open ? styles.column : [styles.column, styles.collapsedColumn];
}

/** Layout only: callers retain filtering, statuses, permissions and feature actions. */
export function ToolsCatalogDrawer({
  title,
  subtitle,
  searchLabel,
  query,
  onQueryChange,
  expanded,
  onExpandedChange,
  action,
  toolbar,
  children,
  testID,
}: ToolsCatalogDrawerProps) {
  const { t } = useTranslation();
  const twoColumns = useContext(ToolsCatalogColumns);
  const parentVisible = usePanelVisible();
  const compact = useIsCompactFormFactor();
  const [localExpanded, setLocalExpanded] = useState(true);
  const open = expanded ?? localExpanded;
  const id = useId();
  const toggleId = `${id}-toggle`;
  const bodyId = `${id}-body`;
  const toggleRef = useRef<View>(null);
  const bodyRef = useRef<View>(null);
  const inputRef = useRef<EditingTextInputHandle>(null);
  const previousOpen = useRef(open);

  // SearchField's editing surface owns typing and IME. Only external query changes
  // replace its text; echoing a committed edit must not move the caret.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input && input.getText() !== query) input.replaceText(query);
  }, [query]);

  useLayoutEffect(() => {
    const wasOpen = previousOpen.current;
    previousOpen.current = open;
    if (!isWeb || !wasOpen || open) return;
    const body = bodyRef.current as unknown as HTMLElement | null;
    if (body?.contains(document.activeElement)) toggleRef.current?.focus();
  }, [open]);

  const toggle = useCallback(() => {
    const next = !open;
    if (expanded === undefined) setLocalExpanded(next);
    onExpandedChange?.(next);
  }, [open, expanded, onExpandedChange]);
  const expandedState = useMemo(() => ({ expanded: open }), [open]);
  const chevron = useMemo(
    () => (
      <View style={open ? styles.chevronOpen : undefined}>
        <ThemedChevron size={16} uniProps={chevronColor} />
      </View>
    ),
    [open],
  );
  const controlledRegion = isWeb ? { "aria-controls": bodyId } : undefined;
  const namedRegion = isWeb ? { "aria-labelledby": toggleId } : undefined;

  return (
    <View
      style={[settingsStyles.card, styles.drawer, drawerLayoutStyle(twoColumns, open)]}
      testID={testID}
    >
      <View style={styles.header}>
        <Button
          {...controlledRegion}
          ref={toggleRef}
          nativeID={toggleId}
          variant="ghost"
          size={compact ? "md" : "sm"}
          accessibilityLabel={title}
          accessibilityState={expandedState}
          onPress={toggle}
          style={styles.toggle}
          textStyle={styles.title}
          testID={testID ? `${testID}-toggle` : undefined}
          trailing={chevron}
        >
          {title}
        </Button>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <PanelVisibilityProvider visible={parentVisible && open}>
        <View
          ref={bodyRef}
          nativeID={bodyId}
          style={[styles.body, !open && styles.hidden]}
          aria-hidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          pointerEvents={open ? "auto" : "none"}
        >
          {toolbar}
          <SearchField
            value={query}
            inputRef={inputRef}
            onChangeText={onQueryChange}
            placeholder={searchLabel}
            accessibilityLabel={searchLabel}
            clearAccessibilityLabel={t("sessions.actions.clearSearch")}
            size={compact ? "md" : "sm"}
            style={styles.search}
            testID={testID ? `${testID}-search` : undefined}
            clearTestID={testID ? `${testID}-clear-search` : undefined}
          />
          <ScrollView
            {...namedRegion}
            role={isWeb ? "region" : undefined}
            accessibilityLabel={title}
            tabIndex={isWeb ? 0 : undefined}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            style={styles.list}
            testID={testID ? `${testID}-list` : undefined}
          >
            {children}
          </ScrollView>
        </View>
      </PanelVisibilityProvider>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  drawer: { minWidth: 0, maxWidth: "100%" },
  column: { flex: 1 },
  collapsedColumn: { alignSelf: "flex-start" },
  stacked: { width: "100%" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
  },
  toggle: { flex: 1, minWidth: 0, justifyContent: "space-between" },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    textAlign: "left",
  },
  action: { flexShrink: 0 },
  subtitle: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[3],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
  body: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    gap: theme.spacing[3],
  },
  search: { maxWidth: "100%", flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
  list: { maxHeight: LIST_MAX_HEIGHT, minHeight: 0, flexGrow: 0 },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  hidden: { display: "none" },
}));
