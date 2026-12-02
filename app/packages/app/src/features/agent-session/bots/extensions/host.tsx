import { StyleSheet } from "react-native-unistyles";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  useCallback,
  type ReactNode,
} from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import type { Dot, DotChat } from "../model";
import { chordsContributionRegistry } from "./bridge";
import { ChordsExtensionSlot, type ChordsExtensionScope } from "./slot";

type Environment = Pick<ChordsExtensionScope, "access" | "visible" | "registry">;
const EnvironmentContext = createContext<Environment>({ access: "unavailable", visible: false });
export function ChordsExtensionEnvironment({
  children,
  access,
  visible,
  registry,
}: Environment & { children: ReactNode }) {
  const environment = useMemo(() => ({ access, visible, registry }), [access, visible, registry]);
  return <EnvironmentContext.Provider value={environment}>{children}</EnvironmentContext.Provider>;
}
export function useChordsScope(
  serverId: string | null,
  selection: ChordsExtensionScope["selection"],
  visible = true,
): ChordsExtensionScope {
  const environment = useContext(EnvironmentContext);
  const retained = useRetainedPanelActive();
  return {
    ...environment,
    serverId,
    selection,
    visible: environment.visible && retained && visible,
  };
}
export function useChordsBotScope(dot: Dot | undefined, chats: readonly DotChat[]) {
  const selection = useMemo(() => (dot ? { bot: { id: dot.id, name: dot.name } } : {}), [dot]);
  return useChordsScope(
    resolveDotComputerServerId(dot, chats) ?? dot?.profileBinding?.serverId ?? null,
    selection,
  );
}
export function ChordsBotBadges({
  dot,
  chats,
  location,
}: {
  dot: Dot;
  chats: readonly DotChat[];
  location: "bot-row" | "overview";
}) {
  const scope = useChordsBotScope(dot, chats);
  return <ChordsExtensionSlot {...scope} slot="badges" location={location} render={renderBadge} />;
}
const badgeStyles = StyleSheet.create((theme) => ({
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
function renderBadge(badge: { text: string }, key: string) {
  return (
    <Text key={key} style={badgeStyles.label}>
      {badge.text}
    </Text>
  );
}

export function ChordsQuickActions({
  scope,
  fillDraft,
  style,
}: {
  scope: ChordsExtensionScope;
  style?: StyleProp<ViewStyle>;
  fillDraft(text: string): void;
}) {
  const compact = useIsCompactFormFactor();
  const render = useMemo(
    () =>
      ({
        contribution,
        activate,
      }: Parameters<
        Extract<import("./slot").ChordsExtensionSlotProps, { slot: "quick-actions" }>["render"]
      >[0]) => (
        <Button variant="ghost" size={compact ? "md" : "sm"} onPress={activate}>
          {contribution.label}
        </Button>
      ),
    [compact],
  );
  const registry = scope.registry ?? chordsContributionRegistry;
  const entries = useSyncExternalStore(
    registry.subscribe,
    registry.getSnapshot,
    registry.getSnapshot,
  );
  const contributes = entries.some(
    (entry) =>
      entry.owner.serverId === scope.serverId && entry.contribution.kind === "quick-action",
  );
  if (
    scope.access !== "allowed" ||
    !scope.visible ||
    !scope.serverId ||
    !scope.selection.bot ||
    !contributes
  )
    return null;
  return (
    <View style={style}>
      <ChordsExtensionSlot {...scope} slot="quick-actions" fillDraft={fillDraft} render={render} />
    </View>
  );
}

export function ChordsPanels({
  scope,
  location,
  label,
  children,
}: {
  scope: ChordsExtensionScope;
  location: "space" | "page";
  label: string;
  children: ReactNode;
}) {
  const registry = scope.registry ?? chordsContributionRegistry;
  const entries = useSyncExternalStore(
    registry.subscribe,
    registry.getSnapshot,
    registry.getSnapshot,
  );
  const [selection, select] = useState<{ identity: string; key: string } | null>(null);
  const identity = JSON.stringify([
    scope.serverId,
    scope.selection.space?.id,
    scope.selection.page?.id,
  ]);
  const matches = entries.filter(
    (entry) =>
      entry.owner.serverId === scope.serverId &&
      entry.contribution.kind === "panel" &&
      entry.contribution.location === location,
  );
  const admitted = scope.access === "allowed" && scope.visible && matches.length > 0;
  const selected =
    admitted &&
    selection?.identity === identity &&
    matches.some((entry) => entry.key === selection.key)
      ? selection.key
      : null;
  const builtIn = useCallback(() => select(null), []);
  const selectPanel = useCallback((key: string) => select({ identity, key }), [identity]);
  const compact = useIsCompactFormFactor();
  const renderTab = useCallback<
    Extract<import("./slot").ChordsExtensionSlotProps, { slot: "panels" }>["renderTab"]
  >(
    ({ contribution, activate, key }) => (
      <Button
        size={compact ? "md" : "sm"}
        variant={key === selected ? "secondary" : "ghost"}
        aria-pressed={key === selected}
        onPress={activate}
      >
        {contribution.label}
      </Button>
    ),
    [compact, selected],
  );
  return (
    <>
      {admitted && (
        <View style={panelTabs}>
          <Button
            size={compact ? "md" : "sm"}
            variant={selected ? "ghost" : "secondary"}
            aria-pressed={!selected}
            onPress={builtIn}
          >
            {label}
          </Button>
          <ChordsExtensionSlot
            {...scope}
            slot="panels"
            location={location}
            selectedPanelKey={selected}
            selectPanel={selectPanel}
            renderTab={renderTab}
            presentation="tabs"
          />
        </View>
      )}
      {children}
      <ChordsExtensionSlot
        {...scope}
        slot="panels"
        location={location}
        selectedPanelKey={selected}
        selectPanel={selectPanel}
        renderTab={renderTab}
        presentation="content"
      />
    </>
  );
}
const panelTabs = { flexDirection: "row", flexWrap: "wrap" } as const;
