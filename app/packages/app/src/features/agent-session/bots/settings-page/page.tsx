import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { BotIsolationSetting } from "@/features/conversations/context-handoff";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { PasswordManagers } from "@/features/connections/service-connections/password-managers";
import { SavedSignIns } from "@/features/connections/service-connections/saved-sign-ins";
import { BotLookChooser } from "../bot-look-chooser";
import { dotsRepository } from "../device-store";
import { BotsPolicyControls, type BotsPolicyActions } from "../capability-controls";
import { selectBotsLocation } from "../model";
import { HostBotLookProvider } from "../pets/look-store";
import { RunAuditSection } from "../run-audit";
import { BotsRuntimeSettings } from "../runtime-settings";
import { BotsAdvancedSection } from "./advanced";
import { BotOverridesSheet } from "./bot-sheet";
import { BotConnectionsSection } from "./connections";
import { botSettingsRows, type BotSettingsRow } from "./model";
import { useBotAccess } from "./use-bot-access";

const MODE_LABELS = {
  off: "botsSettings.modeOff",
  ask: "botsSettings.modeAsk",
  allowed: "botsSettings.modeAllowed",
} as const;

const policyActions: BotsPolicyActions = { change: dotsRepository.change, policyReady: true };

function BrowserRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config } = useDaemonConfig(serverId);
  const open = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "amble-tools")),
    [serverId],
  );
  const enabled = config?.browserTools?.enabled;
  if (typeof enabled !== "boolean") return null;
  return (
    <SettingsRow
      label={t("botsSettings.browser")}
      hint={t(enabled ? "botsSettings.browserOn" : "botsSettings.browserOff")}
    >
      <Button variant="outline" onPress={open} testID="bots-open-browser">
        {t("botsSettings.open")}
      </Button>
    </SettingsRow>
  );
}

function BotRow({
  row,
  title,
  showSummary,
  onOpen,
}: {
  row: BotSettingsRow;
  title: string;
  showSummary: boolean;
  onOpen(dotId: string): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(row.dotId), [onOpen, row.dotId]);
  return (
    <SettingsDetailRow
      label={title}
      hint={
        showSummary
          ? t("botsSettings.summary", {
              mode: t(MODE_LABELS[row.effective]),
              count: row.effective === "off" ? 0 : row.connectionsOn,
            })
          : undefined
      }
      onPress={open}
      testID={`bots-row-${row.dotId}`}
    />
  );
}

function ComputerBotsSettings({
  serverId,
  hostName,
  admin,
}: {
  serverId: string;
  hostName: string;
  admin: boolean;
}) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  useEffect(() => {
    void dotsRepository.load();
  }, []);
  const { availability, state, model } = useBotAccess(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const hostIds = useMemo(() => [serverId], [serverId]);
  const importHosts = useMemo(
    () => [{ serverId, label: hostName, available: connected }],
    [serverId, hostName, connected],
  );
  const runtimeSupported = useHostFeatureMap(hostIds, "botRuntime").get(serverId) === true;
  const runtimeHosts = useMemo(
    () => [{ hostId: serverId, name: hostName, online: connected, supported: runtimeSupported }],
    [serverId, hostName, connected, runtimeSupported],
  );
  // A link may name one Bot: /settings/hosts/<computer>/bots?bot=<id>.
  const params = useLocalSearchParams<{ bot?: string }>();
  const [openDot, setOpenDot] = useState(typeof params.bot === "string" ? params.bot : null);
  const close = useCallback(() => setOpenDot(null), []);
  const manage = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "integrations")),
    [serverId],
  );
  const openBots = useCallback(() => router.push("/dots"), []);
  const openBot = useCallback((dotId: string) => {
    setOpenDot(null);
    dotsRepository.change((current) => selectBotsLocation(current, { dotId }));
    router.push("/dots");
  }, []);
  const { data, ready } = snapshot;
  const access = availability === "ready" ? state.access : null;
  const rows = useMemo(() => botSettingsRows({ data, serverId, access }), [data, serverId, access]);
  const titleOf = (row: BotSettingsRow) => {
    if (row.name === null) return `${t("botsSettings.unknownBot")} (${row.dotId.slice(-6)})`;
    return row.name || t("botsSettings.unnamed");
  };
  const opened = rows.find((row) => row.dotId === openDot);
  return (
    <View testID="bots-settings-page">
      <View style={settingsStyles.section}>
        <Text style={settingsStyles.rowHint}>{t("botsSettings.scope", { host: hostName })}</Text>
      </View>
      {admin ? (
        <>
          <SettingsSection title={t("botsSettings.activity")} testID="bots-settings-runtime">
            <SettingsCard>
              <View style={styles.block}>
                <BotsRuntimeSettings data={data} hosts={runtimeHosts} />
              </View>
            </SettingsCard>
          </SettingsSection>
          <BotConnectionsSection
            availability={availability}
            state={state}
            model={model}
            onManage={manage}
          />
          <SettingsSection title={t("botsSettings.computer")} testID="bots-settings-computer">
            <SettingsCard>
              <BotIsolationSetting serverId={serverId} />
              <BrowserRow serverId={serverId} />
            </SettingsCard>
          </SettingsSection>
        </>
      ) : null}
      <SettingsSection title={t("botsSettings.eachBot")} testID="bots-settings-list">
        <SettingsCard>
          {rows.map((row) => (
            <BotRow
              key={row.dotId}
              row={row}
              title={titleOf(row)}
              showSummary={admin && access !== null}
              onOpen={setOpenDot}
            />
          ))}
          {ready && !rows.length ? (
            <SettingsRow label={t("botsSettings.noBots")}>
              <Button variant="outline" onPress={openBots}>
                {t("botsSettings.openBots")}
              </Button>
            </SettingsRow>
          ) : null}
          {!ready ? <SettingsRow label={t("botsSettings.loading")} /> : null}
        </SettingsCard>
      </SettingsSection>
      {ready && admin ? (
        <SettingsSection title={t("botsSettings.defaults")} testID="bots-settings-defaults">
          <SettingsCard>
            <View style={styles.block}>
              <BotsPolicyControls data={data} actions={policyActions} />
            </View>
            <View style={styles.block}>
              <HostBotLookProvider host={serverId}>
                <BotLookChooser />
              </HostBotLookProvider>
            </View>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {admin ? <RunAuditSection serverId={serverId} /> : null}
      {/* An administrator has these in Settings > Connections. */}
      {admin ? null : (
        <>
          <PasswordManagers serverId={serverId} />
          <SavedSignIns serverId={serverId} />
        </>
      )}
      {ready ? <BotsAdvancedSection data={data} hosts={importHosts} /> : null}
      {opened ? (
        <BotOverridesSheet
          row={opened}
          title={titleOf(opened)}
          data={data}
          dot={data.dots.find((dot) => dot.id === opened.dotId)}
          serverId={serverId}
          admin={admin}
          policy={policyActions}
          availability={availability}
          state={state}
          model={model}
          onOpenBot={openBot}
          onClose={close}
        />
      ) : null}
    </View>
  );
}

/**
 * Settings > Bots for one computer. Open to every grant; the computer's own Bot settings show only
 * to a viewer who administers it (`admin`).
 */
export function BotsSettingsPage({
  serverId,
  admin = true,
}: {
  serverId: string;
  admin?: boolean;
}) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  if (!host)
    return (
      <View style={settingsStyles.section}>
        <SettingsCard>
          <SettingsRow label={t("settings.host.notFound")} />
        </SettingsCard>
      </View>
    );
  return (
    <ComputerBotsSettings
      key={serverId}
      serverId={serverId}
      hostName={hostDisplayName(host)}
      admin={admin}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { padding: theme.spacing[4] },
}));
