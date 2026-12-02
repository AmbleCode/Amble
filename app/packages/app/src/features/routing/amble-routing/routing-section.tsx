import { useCallback, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { AmbleRoutingView, type AmbleRoutingViewProps } from "./amble-routing-view";

/** A tab another feature or an installed plugin adds beside Amble Routing. */
export interface RoutingTabContribution {
  /** Stable across sessions; the tab keeps its place and drafts under this id. */
  id: string;
  label: string;
  render: () => ReactNode;
}

export interface RoutingSectionProps extends AmbleRoutingViewProps {
  /** Contributed tabs. With none, the tab strip is not shown. */
  extraTabs?: readonly RoutingTabContribution[];
}

const CORE_TAB = "amble-routing";
const NO_TABS: readonly RoutingTabContribution[] = [];

/**
 * Settings > AI & agents > Routing. Amble Routing is the core tab; contributed tabs mount when
 * first opened and stay mounted (hidden) so their drafts survive switching.
 */
export function RoutingSection({ extraTabs = NO_TABS, ...view }: RoutingSectionProps) {
  const { t } = useTranslation();
  const panelVisible = usePanelVisible();
  const [selected, setSelected] = useState(CORE_TAB);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([CORE_TAB]));
  const active = selected === CORE_TAB || extraTabs.some((tab) => tab.id === selected);
  const current = active ? selected : CORE_TAB;

  const select = useCallback((id: string) => {
    setSelected(id);
    setVisited((previous) => (previous.has(id) ? previous : new Set(previous).add(id)));
  }, []);
  const options = useMemo(
    () => [
      { value: CORE_TAB, label: t("ambleRouting.tab"), testID: "routing-tab-amble-routing" },
      ...extraTabs.map((tab) => ({
        value: tab.id,
        label: tab.label,
        testID: `routing-tab-${tab.id}`,
      })),
    ],
    [extraTabs, t],
  );

  return (
    <View testID="routing-section">
      {extraTabs.length > 0 ? (
        <View style={styles.tabs}>
          <SegmentedControl
            options={options}
            value={current}
            onValueChange={select}
            testID="routing-tabs"
          />
        </View>
      ) : null}
      <PanelVisibilityProvider visible={panelVisible && current === CORE_TAB}>
        <View style={current === CORE_TAB ? undefined : styles.hidden}>
          <AmbleRoutingView {...view} />
        </View>
      </PanelVisibilityProvider>
      {extraTabs
        .filter((tab) => visited.has(tab.id))
        .map((tab) => (
          <PanelVisibilityProvider key={tab.id} visible={panelVisible && current === tab.id}>
            <View style={current === tab.id ? undefined : styles.hidden}>{tab.render()}</View>
          </PanelVisibilityProvider>
        ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tabs: { marginBottom: theme.spacing[4], alignItems: "flex-start" },
  hidden: { display: "none" },
}));
