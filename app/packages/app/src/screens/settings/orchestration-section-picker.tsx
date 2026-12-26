import { useCallback, type KeyboardEvent } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line";
import Monitor from "lucide-react-native/icons/monitor";
import Network from "lucide-react-native/icons/network";
import { ChoiceCard } from "@/components/ui/choice-card";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  nextOrchestrationSection,
  ORCHESTRATION_SECTIONS,
  type OrchestrationSettingsSection,
} from "./orchestration-navigation";

const labels = {
  local: "orchestrate.mode.local.title",
  "cross-host": "orchestrate.mode.crossHost.title",
  "remote-agent": "orchestrate.mode.remoteAgent.title",
} as const;
const icons = { local: Monitor, "cross-host": Network, "remote-agent": ArrowDownToLine };

function SectionCard({
  id,
  selected,
  panelId,
  onSelect,
}: {
  id: OrchestrationSettingsSection;
  selected: boolean;
  panelId: string;
  onSelect: (section: OrchestrationSettingsSection) => void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(id), [id, onSelect]);
  const keyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const next = nextOrchestrationSection(id, event.key);
      if (!next) return;
      event.preventDefault();
      const group = event.currentTarget.closest('[role="tablist"]');
      onSelect(next);
      group?.querySelector<HTMLElement>(`[data-testid="orchestration-nav-${next}"]`)?.focus();
    },
    [id, onSelect],
  );
  return (
    <ChoiceCard
      title={t(labels[id])}
      description={t(`settings.aiAgents.orchestration.navigation.${id}`)}
      Icon={icons[id]}
      selected={selected}
      role="tab"
      panelId={panelId}
      testID={`orchestration-nav-${id}`}
      checkTestID="orchestration-nav-selected"
      onPress={select}
      onKeyDown={keyDown}
    />
  );
}

export function OrchestrationSectionPicker({
  section,
  panelIdPrefix,
  onSelect,
}: {
  section: OrchestrationSettingsSection;
  panelIdPrefix: string;
  onSelect: (section: OrchestrationSettingsSection) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  return (
    <SettingsSection
      title={t("settings.aiAgents.orchestration.navigation.heading")}
      testID="orchestration-section-picker"
    >
      <View
        style={[styles.rows, !compact && styles.wide]}
        accessibilityRole="tablist"
        accessibilityLabel={t("settings.aiAgents.orchestration.navigation.heading")}
      >
        {ORCHESTRATION_SECTIONS.map((id) => (
          <SectionCard
            key={id}
            id={id}
            selected={section === id}
            panelId={`${panelIdPrefix}-${id}`}
            onSelect={onSelect}
          />
        ))}
      </View>
    </SettingsSection>
  );
}
const styles = StyleSheet.create((theme) => ({
  rows: { gap: theme.spacing[2] },
  wide: { flexDirection: "row" },
}));
