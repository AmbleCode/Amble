import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { RemoteModelsSection } from "@/features/models/remote-models";
import { HostPermissionsLink } from "@/features/safety/permissions-settings";
import { CrossHostOrchestrationSubsection } from "@/features/cross-host/cross-host-orchestration";
import { RetainedPanel } from "@/components/retained-panel";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { clearSettingsReveal, getSettingsReveal, useSettingsRevealIntent } from "./settings-reveal";
import {
  orchestrationSectionForAnchor,
  type OrchestrationSettingsSection,
} from "./orchestration-navigation";
import { OrchestrationSectionPicker } from "./orchestration-section-picker";
import { OrchestrationSection } from "./orchestration-section";
import { OrchestrationAgentSettings } from "./orchestration-agent-settings";

/** Navigation only; each settings feature keeps its own state and host authority. */
export function HostOrchestrationPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  if (!host) {
    return (
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>{t("settings.host.notFound")}</Text>
        </View>
      </View>
    );
  }
  return <OrchestrationPageBody key={serverId} serverId={serverId} />;
}

function OrchestrationPageBody({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const parentVisible = usePanelVisible();
  const panelIdPrefix = useId();
  const [section, setSection] = useState<OrchestrationSettingsSection>("local");
  const [visited, setVisited] = useState<ReadonlySet<OrchestrationSettingsSection>>(
    () => new Set(["local"]),
  );
  const [modelSaving, setModelSaving] = useState(false);
  const reveal = useSettingsRevealIntent();
  const handledReveal = useRef<number | null>(null);

  const selectSection = useCallback((next: OrchestrationSettingsSection) => {
    setSection(next);
    setVisited((previous) => (previous.has(next) ? previous : new Set([...previous, next])));
  }, []);
  const selectFromMenu = useCallback(
    (next: OrchestrationSettingsSection) => {
      if (!parentVisible) return;
      const pending = getSettingsReveal();
      if (
        pending?.kind === "host-section" &&
        pending.section === "orchestration" &&
        pending.serverId === serverId
      )
        clearSettingsReveal(pending.id);
      selectSection(next);
    },
    [parentVisible, selectSection, serverId],
  );

  useEffect(() => {
    if (
      !parentVisible ||
      !reveal ||
      reveal.kind !== "host-section" ||
      reveal.section !== "orchestration" ||
      reveal.serverId !== serverId ||
      reveal.id === handledReveal.current
    )
      return;
    const target = orchestrationSectionForAnchor(reveal.anchor);
    if (!target) return;
    handledReveal.current = reveal.id;
    selectSection(target);
  }, [parentVisible, reveal, selectSection, serverId]);

  return (
    <View testID="orchestration-settings-page">
      <OrchestrationSectionPicker
        section={section}
        panelIdPrefix={panelIdPrefix}
        onSelect={selectFromMenu}
      />
      {visited.has("local") ? (
        <PanelVisibilityProvider visible={parentVisible && section === "local"}>
          <RetainedPanel
            active={parentVisible && section === "local"}
            testID="orchestration-settings-local"
          >
            <View
              nativeID={`${panelIdPrefix}-local`}
              role="tabpanel"
              accessibilityLabel={t("orchestrate.mode.local.title")}
            >
              <OrchestrationSection serverId={serverId} onSavingChange={setModelSaving} />
              <OrchestrationAgentSettings serverId={serverId} />
            </View>
          </RetainedPanel>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("cross-host") ? (
        <PanelVisibilityProvider visible={parentVisible && section === "cross-host"}>
          <RetainedPanel
            active={parentVisible && section === "cross-host"}
            testID="orchestration-settings-cross-host"
          >
            <View
              nativeID={`${panelIdPrefix}-cross-host`}
              role="tabpanel"
              accessibilityLabel={t("orchestrate.mode.crossHost.title")}
              testID="orchestration-across-computers"
            >
              <View style={settingsStyles.section}>
                <CrossHostOrchestrationSubsection
                  primaryServerId={serverId}
                  disabled={modelSaving}
                />
              </View>
              <HostPermissionsLink
                serverId={serverId}
                capability="orchestration"
                hint="Choose which connected computers may hand off tasks here."
              />
            </View>
          </RetainedPanel>
        </PanelVisibilityProvider>
      ) : null}
      {visited.has("remote-agent") ? (
        <PanelVisibilityProvider visible={parentVisible && section === "remote-agent"}>
          <RetainedPanel
            active={parentVisible && section === "remote-agent"}
            testID="orchestration-settings-remote-agent"
          >
            <View
              nativeID={`${panelIdPrefix}-remote-agent`}
              role="tabpanel"
              accessibilityLabel={t("orchestrate.mode.remoteAgent.title")}
            >
              <RemoteModelsSection serverId={serverId} />
            </View>
          </RetainedPanel>
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}
