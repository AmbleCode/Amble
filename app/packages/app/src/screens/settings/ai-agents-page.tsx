// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  SELF_REPORTING_SECTIONS,
  markSectionSwitch,
  reportSectionContent,
} from "@/features/navigation/settings-timing";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import {
  HostAiConnectionsPage,
  HostProvidersPage,
  HostRoutingPage,
  HostUsagePage,
} from "./host-page";
import { HostAgentSkillsPage } from "./amble-host-pages";
import { HostOrchestrationPage } from "./orchestration-page";
import type { Theme } from "@/styles/theme";
import type { AiAgentsTab } from "./ai-agents-tabs";

export { aiAgentsTabForHostSection, type AiAgentsTab } from "./ai-agents-tabs";

const AI_AGENTS_TABS: readonly AiAgentsTab[] = [
  "agentSoftware",
  "connections",
  "orchestration",
  "skills",
  "routing",
  "usage",
];

const TAB_LABEL_KEYS: Record<AiAgentsTab, string> = {
  connections: "settings.aiAgents.tabs.connections",
  agentSoftware: "settings.aiAgents.tabs.agentSoftware",
  orchestration: "settings.host.orchestration.title",
  skills: "settings.host.skills.docs",
  routing: "settings.aiAgents.tabs.routing",
  usage: "settings.aiAgents.tabs.usage",
};

function AiAgentsTabButton({
  tab,
  label,
  selected,
  onSelect,
}: {
  tab: AiAgentsTab;
  label: string;
  selected: boolean;
  onSelect: (tab: AiAgentsTab) => void;
}) {
  const select = useCallback(() => onSelect(tab), [onSelect, tab]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={[styles.tab, selected && styles.tabSelected]}>
      <Button
        size="sm"
        variant="ghost"
        onPress={select}
        accessibilityRole="tab"
        accessibilityState={accessibilityState}
        focusable
        testID={`ai-agents-tab-${tab}`}
      >
        {label}
      </Button>
    </View>
  );
}

const ThemedChevronDown = withUnistyles(ChevronDown);
const chevronMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function AiAgentsChooserItem({
  candidate,
  selected,
  onSelect,
}: {
  candidate: AiAgentsTab;
  selected: boolean;
  onSelect: (tab: AiAgentsTab) => void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(candidate), [candidate, onSelect]);
  return (
    <DropdownMenuItem
      selected={selected}
      testID={`ai-agents-chooser-${candidate}`}
      onSelect={select}
    >
      {t(TAB_LABEL_KEYS[candidate])}
    </DropdownMenuItem>
  );
}

/**
 * Compact page chooser. Destinations no longer wrap into multiple tab rows on a
 * phone; the current page is named on the trigger and the rest stay reachable in
 * the menu. The desktop tab strip is unchanged.
 */
function AiAgentsTabChooser({
  tab,
  tabs,
  onSelect,
}: {
  tab: AiAgentsTab;
  tabs: readonly AiAgentsTab[];
  onSelect: (tab: AiAgentsTab) => void;
}) {
  const { t } = useTranslation();
  const currentLabel = t(TAB_LABEL_KEYS[tab]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        testID="ai-agents-page-chooser"
        accessibilityRole="button"
        accessibilityLabel={t("settings.aiAgents.choosePage", { page: currentLabel })}
        style={styles.chooserTrigger}
      >
        <Text style={styles.chooserLabel} numberOfLines={1}>
          {currentLabel}
        </Text>
        <ThemedChevronDown size={16} uniProps={chevronMapping} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" width={240} testID="ai-agents-page-chooser-menu">
        {tabs.map((candidate) => (
          <AiAgentsChooserItem
            key={candidate}
            candidate={candidate}
            selected={candidate === tab}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function HostAiAgentsPage({
  serverId,
  focused = true,
  initialTab = "agentSoftware",
  revealRequestId,
}: {
  serverId: string;
  focused?: boolean;
  initialTab?: AiAgentsTab;
  revealRequestId?: number;
}) {
  // Key the stateful body by serverId so switching hosts remounts it and a
  // retained panel or draft from one server can never leak into another.
  return (
    <AiAgentsPageBody
      key={serverId}
      serverId={serverId}
      focused={focused}
      initialTab={initialTab}
      revealRequestId={revealRequestId}
    />
  );
}

function AiAgentsPageBody({
  serverId,
  focused,
  initialTab = "agentSoftware",
  revealRequestId,
}: {
  serverId: string;
  focused: boolean;
  initialTab?: AiAgentsTab;
  revealRequestId?: number;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const firstTab = initialTab;
  const [tab, setTab] = useState<AiAgentsTab>(firstTab);
  const currentTab = useRef<AiAgentsTab>(firstTab);
  const previousInitialTab = useRef(initialTab);
  const previousRevealId = useRef(revealRequestId);
  // A tab mounts the first time it is opened and then stays mounted (hidden) so
  // visited owners keep their drafts and do not reload when the user returns.
  const [visited, setVisited] = useState<Set<AiAgentsTab>>(() => new Set([firstTab]));

  useEffect(() => {
    const tabChanged = previousInitialTab.current !== initialTab;
    const searchRequested =
      revealRequestId !== undefined && previousRevealId.current !== revealRequestId;
    previousRevealId.current = revealRequestId;
    if (!tabChanged && !searchRequested) return;
    previousInitialTab.current = initialTab;
    if (tabChanged) {
      markSectionSwitch(currentTab.current, initialTab);
      currentTab.current = initialTab;
    }
    setTab(initialTab);
    setVisited((previous) => {
      if (previous.has(initialTab)) return previous;
      const next = new Set(previous);
      next.add(initialTab);
      return next;
    });
  }, [initialTab, revealRequestId]);

  const selectTab = useCallback((next: AiAgentsTab) => {
    markSectionSwitch(currentTab.current, next);
    currentTab.current = next;
    setTab(next);
    setVisited((previous) => {
      if (previous.has(next)) return previous;
      const updated = new Set(previous);
      updated.add(next);
      return updated;
    });
  }, []);

  // Tabs that load host data report their own state; the rest are ready as soon as they mount.
  useEffect(() => {
    if (SELF_REPORTING_SECTIONS.has(tab)) return;
    reportSectionContent(tab, "ready");
  }, [tab]);

  const panelStyle = useCallback(
    (candidate: AiAgentsTab) => (tab === candidate ? undefined : styles.hidden),
    [tab],
  );
  // Every panel is retained after its first visit so drafts survive tab switches, which means
  // `tab === candidate` alone stays true long after Settings loses the route. Polling owners
  // read that visibility, so the route gate belongs here once and reaches all panels
  // rather than only Connections.
  const panelVisible = useCallback(
    (candidate: AiAgentsTab) => focused && tab === candidate,
    [focused, tab],
  );
  const visibleTabs = AI_AGENTS_TABS;

  return (
    <View testID="ai-agents-page">
      {/* The page chrome already names this destination (desktop detail title or
          compact back header), so the page does not repeat the title. */}
      <Text style={styles.subtitle}>{t("settings.aiAgents.subtitle")}</Text>
      {isCompact ? (
        <View style={styles.chooserRow}>
          <AiAgentsTabChooser tab={tab} tabs={visibleTabs} onSelect={selectTab} />
        </View>
      ) : (
        <View style={styles.tabs} accessibilityRole="tablist">
          {visibleTabs.map((candidate) => (
            <AiAgentsTabButton
              key={candidate}
              tab={candidate}
              label={t(TAB_LABEL_KEYS[candidate])}
              selected={tab === candidate}
              onSelect={selectTab}
            />
          ))}
        </View>
      )}
      {visited.has("connections") ? (
        <PanelVisibilityProvider visible={panelVisible("connections")}>
          <View
            style={panelStyle("connections")}
            testID="ai-agents-panel-connections"
            tabIndex={-1}
          >
            <HostAiConnectionsPage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("agentSoftware") ? (
        <PanelVisibilityProvider visible={panelVisible("agentSoftware")}>
          <View
            style={panelStyle("agentSoftware")}
            testID="ai-agents-panel-agentSoftware"
            tabIndex={-1}
          >
            <HostProvidersPage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("orchestration") ? (
        <PanelVisibilityProvider visible={panelVisible("orchestration")}>
          <View
            style={panelStyle("orchestration")}
            testID="ai-agents-panel-orchestration"
            tabIndex={-1}
          >
            <HostOrchestrationPage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("skills") ? (
        <PanelVisibilityProvider visible={panelVisible("skills")}>
          <View style={panelStyle("skills")} testID="ai-agents-panel-skills" tabIndex={-1}>
            <HostAgentSkillsPage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("routing") ? (
        <PanelVisibilityProvider visible={panelVisible("routing")}>
          <View style={panelStyle("routing")} testID="ai-agents-panel-routing" tabIndex={-1}>
            <HostRoutingPage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("usage") ? (
        <PanelVisibilityProvider visible={panelVisible("usage")}>
          <View style={panelStyle("usage")} testID="ai-agents-panel-usage" tabIndex={-1}>
            <HostUsagePage serverId={serverId} />
          </View>
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    marginBottom: theme.spacing[4],
  },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    marginBottom: theme.spacing[6],
  },
  chooserRow: {
    marginBottom: theme.spacing[6],
  },
  chooserTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  chooserLabel: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  tab: {
    paddingBottom: theme.spacing[2],
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabSelected: {
    borderBottomColor: theme.colors.foreground,
  },
  hidden: {
    display: "none",
  },
}));
