// The phone's tab bar as shared layouts describe it. Amble's frame draws the Bots tabs itself;
// this draws a plain tab row from the same description for screens that render it directly, with
// each tab's name, its count and the open one marked.
import Bell from "lucide-react-native/icons/bell";
import Bot from "lucide-react-native/icons/bot";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import UserRound from "lucide-react-native/icons/user-round";
import {
  Children,
  isValidElement,
  useCallback,
  useMemo,
  type ReactElement,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../../tokens";
import { Icon, type KitIcon } from "../../components/icon";
import { PressRow } from "../../components/press-row";
import { Text } from "../../components/text";
import { router, useSharedNavigation } from "./navigation";
import { viewOfPath } from "./locations";

const TAB_ICONS: Record<string, KitIcon> = {
  conversations: MessagesSquare,
  bots: Bot,
  notifications: Bell,
  account: UserRound,
};

function Label(_props: { children: ReactNode; hidden?: boolean }) {
  return null;
}
function TabIcon(_props: Record<string, unknown>) {
  return null;
}
function Badge(_props: { children?: ReactNode }) {
  return null;
}

interface TriggerProps {
  name: string;
  accessibilityLabel?: string;
  hidden?: boolean;
  children?: ReactNode;
}

function Trigger(_props: TriggerProps) {
  return null;
}

/** The text inside a trigger's label or badge child. */
function childText(children: ReactNode, type: unknown): string | undefined {
  let found: string | undefined;
  Children.forEach(children, (child) => {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === type) {
      found = String(child.props.children ?? "");
    }
  });
  return found;
}

function Tab({ trigger, open }: { trigger: TriggerProps; open: boolean }) {
  const view = viewOfPath(trigger.name);
  const label = childText(trigger.children, Label) ?? trigger.accessibilityLabel ?? trigger.name;
  const badge = childText(trigger.children, Badge);
  const go = useCallback(() => router.navigate(`/${trigger.name}`), [trigger.name]);
  const icon = TAB_ICONS[trigger.name.replace(/[()]/g, "")] ?? Bot;
  const state = useMemo(() => ({ selected: open, disabled: !view }), [open, view]);
  return (
    <PressRow
      accessibilityRole="tab"
      accessibilityLabel={trigger.accessibilityLabel ?? label}
      accessibilityState={state}
      aria-selected={open}
      disabled={!view}
      onPress={go}
      style={styles.tab}
    >
      <Icon icon={icon} size={16} color={open ? "foreground" : "muted-foreground"} />
      <Text variant="caption" tone={open ? "default" : "muted"} numberOfLines={1}>
        {label}
      </Text>
      {badge ? (
        <View style={styles.badge}>
          <Text variant="caption" style={styles.badgeText}>
            {badge}
          </Text>
        </View>
      ) : null}
    </PressRow>
  );
}

function NativeTabsRoot({ children }: { children?: ReactNode; [option: string]: unknown }) {
  const { stack } = useSharedNavigation();
  const root = stack[0]?.view;
  // The bar sits on the window's bottom edge, so it keeps its tabs above the home indicator.
  const { bottom } = useSafeAreaInsets();
  const inset = useMemo(() => ({ paddingBottom: bottom }), [bottom]);
  const triggers: TriggerProps[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement<TriggerProps>(child) && child.type === Trigger && !child.props.hidden) {
      triggers.push(child.props);
    }
  });
  return (
    <View accessibilityRole="tablist" style={[styles.bar, inset]}>
      {triggers.map((trigger) => (
        <Tab key={trigger.name} trigger={trigger} open={viewOfPath(trigger.name) === root} />
      ))}
    </View>
  );
}

export const NativeTabs = Object.assign(NativeTabsRoot, {
  Trigger: Object.assign(Trigger, { Label, Icon: TabIcon, Badge }),
}) as typeof NativeTabsRoot & {
  Trigger: ((props: TriggerProps) => ReactElement | null) & {
    Label: typeof Label;
    Icon: typeof TabIcon;
    Badge: typeof Badge;
  };
};

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "background"),
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1],
    minHeight: 48,
    paddingVertical: theme.spacing[1.5],
  },
  badge: {
    position: "absolute",
    top: theme.spacing[1],
    right: "30%",
    minWidth: 16,
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    backgroundColor: botsColor(theme, "warning"),
  },
  badgeText: { color: botsColor(theme, "status-foreground"), textAlign: "center" },
}));
