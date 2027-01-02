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
  SettingsSwitch,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { BotIsolationSetting } from "@/features/conversations/context-handoff";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useAppSettings } from "@/hooks/use-settings";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { SignInsSection } from "@/features/connections/service-connections/saved-sections";
import { BotsAmbleControlSetting } from "@/features/safety/computer-use/bots-amble-control";
import { BotsComputerUseSetting } from "@/features/safety/computer-use/bots-computer-use";
import { BotApprovalsSheet } from "../approvals-settings/sheet";
import { BotLookChooser } from "../bot-look-chooser";
import { BotTakeoverSetting } from "../computer";
import { dotsRepository } from "../device-store";
import { ChordsExtensionSlot, useChordsScope } from "../extensions/index";
import { BotsPolicyControls, type BotsPolicyActions } from "../capability-controls";
import { HostBotLookProvider } from "../pets/look-store";
import { RunAuditSection } from "../run-audit";
import { BotsProactivitySection } from "../hermes";
import { useBotsWithheldHosts } from "../bots-withheld";
import { BotsRuntimeSettings } from "../runtime-settings";
import { BotsStyleScope } from "../style-scope";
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
  const needsPairing = useBotsWithheldHosts().has(serverId);
  const runtimeHosts = useMemo(
    () => [
      {
        hostId: serverId,
        name: hostName,
        online: connected,
        supported: runtimeSupported,
        needsPairing,
      },
    ],
    [serverId, hostName, connected, runtimeSupported, needsPairing],
  );
  // A link may name one Bot: /settings/hosts/<computer>/bots?bot=<id>.
  const params = useLocalSearchParams<{ bot?: string }>();
  const [openDot, setOpenDot] = useState(typeof params.bot === "string" ? params.bot : null);
  const close = useCallback(() => setOpenDot(null), []);
  const openBots = useCallback(() => router.push("/dots"), []);
  const [approvals, setApprovals] = useState(false);
  const openApprovals = useCallback(() => setApprovals(true), []);
  const closeApprovals = useCallback(() => setApprovals(false), []);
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
          <BotConnectionsSection availability={availability} state={state} model={model} />
          <SettingsSection title={t("botsSettings.approvals")} testID="bots-settings-approvals">
            <SettingsCard>
              <SettingsDetailRow
                label={t("botsSettings.approvalsOpen")}
                onPress={openApprovals}
                testID="bots-approvals-open"
              />
            </SettingsCard>
          </SettingsSection>
          <SettingsSection title={t("botsSettings.computer")} testID="bots-settings-computer">
            <SettingsCard>
              <BotIsolationSetting serverId={serverId} />
            </SettingsCard>
          </SettingsSection>
          <BotTakeoverSetting serverId={serverId} />
          <BotsComputerUseSetting serverId={serverId} />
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
      {approvals ? (
        <BotApprovalsSheet
          serverId={serverId}
          data={data}
          editable={admin}
          onClose={closeApprovals}
        />
      ) : null}
      {ready && admin ? (
        <SettingsSection title={t("botsSettings.defaults")} testID="bots-settings-defaults">
          <BotsPolicyControls data={data} actions={policyActions} heading={false} />
          <SettingsCard>
            <View style={styles.block}>
              <HostBotLookProvider host={serverId}>
                <BotLookChooser />
              </HostBotLookProvider>
            </View>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {/* Draws only for this computer's local owner, in the desktop app. */}
      <BotsAmbleControlSetting serverId={serverId} />
      {admin ? <BotsProactivitySection serverId={serverId} /> : null}
      {admin ? <RunAuditSection serverId={serverId} /> : null}
      {/* An administrator has these in Settings > Connections. */}
      {admin ? null : <SignInsSection key={serverId} serverId={serverId} />}
      <BotAddOnSettings serverId={serverId} />
      <BotCostHistorySetting />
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
          onClose={close}
        />
      ) : null}
    </View>
  );
}

const NO_SELECTION = {};

/** The settings sections add-ons on this computer give Bots. */
function BotAddOnSettings({ serverId }: { serverId: string }) {
  const scope = useChordsScope(serverId, NO_SELECTION);
  return <ChordsExtensionSlot {...scope} slot="settings" />;
}

/** Stored on this device, so everyone sees it whatever their access to the computer. */
function BotCostHistorySetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (value: boolean) => void updateSettings({ botCostHistory: value }),
    [updateSettings],
  );
  return (
    <SettingsSection title={t("settings.groups.app")}>
      <SettingsCard>
        <SettingsSwitch
          label={t("botCostHistory.settingTitle")}
          hint={t("botCostHistory.settingHint")}
          value={settings.botCostHistory}
          onValueChange={change}
          testID="settings-bot-cost-history"
        />
      </SettingsCard>
    </SettingsSection>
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
  return (
    <BotsStyleScope serverId={serverId} visible>
      {host ? (
        <ComputerBotsSettings
          key={serverId}
          serverId={serverId}
          hostName={hostDisplayName(host)}
          admin={admin}
        />
      ) : (
        <View style={settingsStyles.section}>
          <SettingsCard>
            <SettingsRow label={t("settings.host.notFound")} />
          </SettingsCard>
        </View>
      )}
    </BotsStyleScope>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { padding: theme.spacing[4] },
}));
