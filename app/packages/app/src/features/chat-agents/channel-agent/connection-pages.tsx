import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { TFunction } from "i18next";
import { AppearanceText as Text } from "@/appearance/text";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import { SettingsBlock, SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsServiceRow, type ServiceStatus } from "@/components/settings/service-row";
import { SettingsSubpage, useSettingsSubpages } from "@/components/settings/subpage";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ChatAppsOfflineNotice } from "../offline-notice";
import { lastKnownStatus } from "../status";
import { channelPlatformName, PlatformMark } from "./platforms";
import { ChannelRoomsPanel, useShowsChannelRooms } from "./rooms-panel";
import { channelDiagnosticState, type ChannelSetupForm } from "./setup-model";

export const connectionPageId = (connectionId: string) => `channel:conn:${connectionId}`;

const STATES: Record<
  ChannelAgentConnectionStatus["state"],
  { key: string; variant: StatusBadgeVariant }
> = {
  disabled: { key: "chatApps.stateDisabled", variant: "muted" },
  starting: { key: "chatApps.stateStarting", variant: "warning" },
  online: { key: "chatApps.stateOnline", variant: "success" },
  setup_required: { key: "chatApps.stateSetupRequired", variant: "warning" },
  failed: { key: "chatApps.stateFailed", variant: "error" },
};

function connectionStatus(
  t: TFunction,
  connection: ChannelAgentConnectionStatus,
  online: boolean,
): ServiceStatus {
  const { key, variant } = STATES[connection.state];
  return lastKnownStatus(t, { label: t(key), variant }, online);
}

/** Where a saved connection sends its messages. */
function destinationLabel(
  t: TFunction,
  connection: ChannelAgentConnectionStatus,
  offered: {
    bots: readonly { agentId: string; name: string }[];
    projects: readonly { id: string; name: string }[];
  },
) {
  if (connection.bot) {
    const bot = offered.bots.find(({ agentId }) => agentId === connection.bot?.agentId);
    return bot ? t("chatApps.destinationBot", { name: bot.name }) : t("chatApps.aBot");
  }
  if (connection.mode === "chat") return t("chatApps.generalChat");
  const project = offered.projects.find(({ id }) => id === connection.projectId);
  return t("chatApps.destinationProject", { name: project?.name ?? connection.projectId });
}

/** The overview row of a saved connection. The diagnostic code itself stays on its page. */
export function ConnectionRow({
  connection,
  model,
}: {
  connection: ChannelAgentConnectionStatus;
  model: ChannelSetupForm;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const pages = useSettingsSubpages();
  const open = useCallback(
    (row: View | null) => pages.open(connectionPageId(connection.connectionId), { current: row }),
    [pages, connection.connectionId],
  );
  const mark = useMemo(
    () => <PlatformMark platform={connection.platform} />,
    [connection.platform],
  );
  const hint = [
    destinationLabel(t, connection, state),
    t("chatApps.approvedPeople", { count: connection.allowedUserIds.length }),
    t("chatApps.approvedChannels", { count: connection.allowedChannelIds.length }),
  ].join(" · ");
  const waiting =
    state.accessPolicy && connection.dmPolicy === "pairing"
      ? (connection.pendingPairingCount ?? 0)
      : 0;
  const diagnostic = channelDiagnosticState(connection.diagnosticCode);
  return (
    <SettingsServiceRow
      title={channelPlatformName(connection.platform)}
      mark={mark}
      hint={hint}
      footer={
        <>
          {waiting > 0 ? (
            <Text style={styles.waiting}>{t("chatApps.pairingRequests", { count: waiting })}</Text>
          ) : null}
          {connection.diagnosticCode ? (
            <Text style={styles.note}>
              {diagnostic ? t(`chatApps.${diagnostic}`) : t("chatApps.needsAttention")}
            </Text>
          ) : null}
        </>
      }
      status={connectionStatus(t, connection, state.online)}
      onOpen={open}
      testID={`chat-app-connection-${connection.connectionId}`}
    />
  );
}

/** The open pairing and forum-topic forms, drawn under their rows. */
export interface ConnectionPanels {
  pairing: ReactNode;
  topics: ReactNode;
}

/** One saved connection: what it allows, who can reach it, and how to change or remove it. */
export function ConnectionPage({
  serverId,
  connection,
  model,
  onReplace,
  panels,
}: {
  serverId: string | null;
  connection: ChannelAgentConnectionStatus;
  model: ChannelSetupForm;
  onReplace: (connection: ChannelAgentConnectionStatus) => void;
  panels: ConnectionPanels;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.online || state.phase === "saving";
  const platform = channelPlatformName(connection.platform);
  const replaceCredentials = useCallback(() => onReplace(connection), [onReplace, connection]);
  const remove = useCallback(() => {
    void model.remove(connection.connectionId);
  }, [model, connection.connectionId]);
  return (
    <SettingsSubpage id={connectionPageId(connection.connectionId)} title={platform}>
      {!state.online ? (
        <SettingsBlock>
          <ChatAppsOfflineNotice />
        </SettingsBlock>
      ) : null}
      <ConnectionSummary connection={connection} model={model} />
      <ConnectionAccess serverId={serverId} connection={connection} model={model} panels={panels} />
      <SettingsSection title={t("chatApps.connection")}>
        <SettingsCard>
          <SettingsRow
            label={t("chatApps.credentials")}
            hint={t("chatApps.credentialsHint")}
            stackOnCompact
          >
            <Button
              variant="outline"
              size={size}
              disabled={disabled}
              onPress={replaceCredentials}
              accessibilityLabel={"Replace " + platform + " credentials"}
            >
              {t("chatApps.replaceCredentials")}
            </Button>
          </SettingsRow>
          <SettingsRow label={t("chatApps.disconnectPlatform", { platform })} stackOnCompact>
            <Button
              variant="outline"
              size={size}
              disabled={disabled}
              onPress={remove}
              accessibilityLabel={"Disconnect " + platform}
            >
              {t("chatApps.disconnect")}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
    </SettingsSubpage>
  );
}

function ConnectionSummary({
  connection,
  model,
}: {
  connection: ChannelAgentConnectionStatus;
  model: ChannelSetupForm;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const status = connectionStatus(t, connection, state.online);
  const diagnostic = channelDiagnosticState(connection.diagnosticCode);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const mark = useMemo(
    () => <PlatformMark platform={connection.platform} />,
    [connection.platform],
  );
  const badge = useMemo(
    () => <StatusBadge label={status.label} variant={status.variant} />,
    [status.label, status.variant],
  );
  return (
    <SettingsBlock>
      <SettingsCard>
        <SettingsRow
          label={channelPlatformName(connection.platform)}
          leading={mark}
          labelAccessory={badge}
          hint={state.phase === "loading" ? t("chatApps.refreshing") : t("chatApps.statusHint")}
        >
          <Button
            variant="outline"
            size={size}
            leftIcon={RefreshCw}
            disabled={!state.online || state.phase !== "idle"}
            onPress={refresh}
          >
            {t("chatApps.refresh")}
          </Button>
        </SettingsRow>
        <View style={styles.facts}>
          <Fact
            wide={compact}
            label={t("chatApps.destinationLabel")}
            value={destinationLabel(t, connection, state)}
          />
          <Fact
            label={t("chatApps.approvedPeopleLabel")}
            value={String(connection.allowedUserIds.length)}
          />
          <Fact
            label={t("chatApps.approvedChannelsLabel")}
            value={String(connection.allowedChannelIds.length)}
          />
        </View>
        {connection.diagnosticCode ? (
          <SettingsRow
            hint={diagnostic ? t(`chatApps.${diagnostic}`) : undefined}
            error={connection.diagnosticCode}
          />
        ) : null}
        {state.error ? <SettingsRow error={state.error} /> : null}
      </SettingsCard>
    </SettingsBlock>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={wide ? styles.wideFact : styles.fact}>
      <Text style={styles.note}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** Pairing, rooms and forum topics. Left out when none applies to this connection. */
function ConnectionAccess({
  serverId,
  connection,
  model,
  panels,
}: {
  serverId: string | null;
  connection: ChannelAgentConnectionStatus;
  model: ChannelSetupForm;
  panels: ConnectionPanels;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.online || state.phase === "saving";
  const platform = channelPlatformName(connection.platform);
  const rooms = useShowsChannelRooms(serverId, connection);
  const pairingEnabled = state.accessPolicy && connection.dmPolicy === "pairing";
  const topicsEnabled = state.telegramTopics && connection.platform === "telegram";
  const reviewPairing = useCallback(() => {
    void model.openPairing(connection.connectionId);
  }, [model, connection.connectionId]);
  const manageTopics = useCallback(() => {
    void model.openTopics(connection.connectionId);
  }, [model, connection.connectionId]);
  if (!rooms && !pairingEnabled && !topicsEnabled) return null;
  return (
    <SettingsSection title={t("chatApps.access")}>
      <SettingsCard>
        {pairingEnabled ? (
          <SettingsRow
            label={platform + " pairing requests"}
            stackOnCompact
            hint={
              (connection.pendingPairingCount ?? 0) === 0
                ? "No one is waiting. A new person who messages the bot is sent a code to read out to you."
                : (connection.pendingPairingCount ?? 0) + " waiting for approval"
            }
          >
            <Button
              variant="outline"
              size={size}
              disabled={disabled}
              onPress={reviewPairing}
              accessibilityLabel={"Review " + platform + " pairing requests"}
            >
              Review requests
            </Button>
          </SettingsRow>
        ) : null}
        {pairingEnabled && state.pairing.connectionId === connection.connectionId
          ? panels.pairing
          : null}
        {rooms && serverId ? (
          <ChannelRoomsPanel serverId={serverId} connection={connection} disabled={disabled} />
        ) : null}
        {topicsEnabled ? (
          <SettingsRow
            label="Telegram forum topics"
            stackOnCompact
            hint="Create or rename topics in an approved group or an approved person's private chat."
          >
            <Button
              variant="outline"
              size={size}
              disabled={disabled}
              onPress={manageTopics}
              accessibilityLabel="Manage Telegram forum topics"
            >
              Manage topics
            </Button>
          </SettingsRow>
        ) : null}
        {topicsEnabled && state.topics.connectionId === connection.connectionId
          ? panels.topics
          : null}
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  note: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  value: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[1],
  },
  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[4],
    padding: theme.spacing[4],
  },
  fact: { flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 0 },
  wideFact: { width: "100%" },
  waiting: {
    color: theme.colors.statusWarning,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
}));
