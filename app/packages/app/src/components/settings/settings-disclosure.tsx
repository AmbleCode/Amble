import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import type { Theme } from "@/styles/theme";
import { settingsStyles } from "@/styles/settings";
import { isWeb } from "@/constants/platform";
import { PanelVisibilityProvider, usePanelVisible } from "./panel-visibility";

const ThemedChevron = withUnistyles(ChevronDown);
const chevronColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const PlainDisclosureContext = createContext(false);

/**
 * Draws every `SettingsDisclosureRow` under it as a plain row on the surface behind it: no border,
 * no fill, a chevron at the end. For panes whose content sits on the pane background rather than
 * in cards. Behaviour, test IDs and accessibility are unchanged.
 */
export function SettingsDisclosurePlain({ children }: { children: ReactNode }) {
  return <PlainDisclosureContext.Provider value>{children}</PlainDisclosureContext.Provider>;
}

/**
 * A collapsed settings group. The title row states the owner and what it covers;
 * the content mounts on first open and then stays mounted-but-hidden so a visited
 * owner keeps its drafts and is told to pause polling while collapsed. Use it to
 * keep advanced owners reachable without letting them dominate the page.
 */
export function SettingsDisclosureRow({
  title,
  description,
  defaultOpen = false,
  initiallyOpen = false,
  open: controlledOpen,
  onOpenChange,
  testID,
  children,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  /** Opens the row when a route/deep link targets this owner. */
  initiallyOpen?: boolean;
  /** Controlled expansion. Omit to keep independent local state. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  testID?: string;
  children: ReactNode;
}) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? localOpen;
  const [visited, setVisited] = useState(open);
  // Respect the containing tab: a disclosure that is open inside a hidden panel
  // must not report its owners visible. Only the intersection is visible.
  const parentVisible = usePanelVisible();
  const plain = useContext(PlainDisclosureContext);

  useEffect(() => {
    setVisited((previous) => previous || open);
  }, [open]);

  // A deep link to this owner opens it without remounting the page, so sibling
  // visited disclosures keep their drafts. It never force-collapses on the way out.
  useEffect(() => {
    if (initiallyOpen) {
      if (controlledOpen === undefined) setLocalOpen(true);
      else onOpenChange?.(true);
    }
  }, [initiallyOpen, controlledOpen, onOpenChange]);

  const toggle = useCallback(() => {
    const next = !open;
    if (controlledOpen === undefined) setLocalOpen(next);
    onOpenChange?.(next);
  }, [controlledOpen, onOpenChange, open]);
  const headerStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.header,
      plain && styles.headerPlain,
      (hovered || pressed) && styles.headerActive,
    ],
    [plain],
  );
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const webExpandedProps = isWeb ? { "aria-expanded": open } : undefined;

  return (
    <View style={plain ? undefined : styles.card} testID={testID}>
      <Pressable
        {...webExpandedProps}
        accessibilityRole="button"
        accessibilityState={accessibilityState}
        onPress={toggle}
        style={headerStyle}
        testID={testID ? `${testID}-toggle` : undefined}
      >
        <View style={styles.headerContent}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          {description ? <Text style={settingsStyles.rowHint}>{description}</Text> : null}
        </View>
        <View style={open ? styles.chevronOpen : undefined}>
          <ThemedChevron size={18} uniProps={chevronColor} />
        </View>
      </Pressable>
      {visited ? (
        <PanelVisibilityProvider visible={parentVisible && open}>
          <View style={[styles.body, open ? undefined : styles.hidden]}>{children}</View>
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  card: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
  },
  headerPlain: {
    borderRadius: theme.borderRadius.lg,
  },
  headerActive: {
    backgroundColor: theme.colors.surface2,
  },
  headerContent: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  chevronOpen: {
    transform: [{ rotate: "180deg" }],
  },
  body: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  hidden: {
    display: "none",
  },
}));
