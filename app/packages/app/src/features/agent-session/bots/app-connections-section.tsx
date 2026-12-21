import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SongBotAccessSnapshot } from "@getpaseo/protocol/song-connections";
import { SettingsCard, SettingsDetailRow, SettingsRow } from "@/components/settings";
import { ServiceBrandMark } from "@/components/icons/service-brand-marks";
import { Switch } from "@/components/ui/switch";
import { BotSettingsGroupTitle } from "./bot-settings-pane";
import type { Dot } from "./model";
import { effectiveBotMode } from "./settings-page/model";
import { useBotAccess } from "./settings-page/use-bot-access";

const CONNECTOR_PREFIX = "amble-connector-";
const BRAND_NAMES: Record<string, string> = {
  gmail: "Gmail",
  github: "GitHub",
  gitlab: "GitLab",
  slack: "Slack",
  notion: "Notion",
  linear: "Linear",
  figma: "Figma",
  stripe: "Stripe",
  supabase: "Supabase",
  sentry: "Sentry",
  airtable: "Airtable",
  asana: "Asana",
  trello: "Trello",
  jira: "Jira",
  discord: "Discord",
  outlook: "Outlook",
  "google-calendar": "Google Calendar",
  "google-drive": "Google Drive",
};

function connectionAppId(name: string): string | null {
  return name.startsWith(CONNECTOR_PREFIX) ? name.slice(CONNECTOR_PREFIX.length) : null;
}

function connectionDisplayName(name: string): string {
  const appId = connectionAppId(name);
  const base = appId ?? name;
  const known = BRAND_NAMES[base.toLocaleLowerCase()];
  if (known) return known;
  const words = base.split(/[-_]+/).filter(Boolean);
  if (words.length === 0) return name;
  return words.map((word) => `${word[0]!.toLocaleUpperCase()}${word.slice(1)}`).join(" ");
}

function connectionMark(appId: string | null, name: string) {
  return <ServiceBrandMark providerId={appId ?? name} size={20} />;
}

type ConnectorAccess = SongBotAccessSnapshot["connections"][number];

function connectionRowHint(input: {
  t: ReturnType<typeof useTranslation>["t"];
  enabled: boolean;
  allowed: boolean;
  saved: boolean;
  effectiveOff: boolean;
}): string {
  if (!input.allowed) return input.t("Blocked on this computer");
  if (!input.saved) return input.t("Not set up for this bot");
  if (input.effectiveOff) return input.t("Off in this computer's Bot connections");
  return input.enabled ? input.t("Connected") : input.t("Off");
}

function BotConnectionRow({
  connection,
  savedEnabled,
  saved,
  effectiveOff,
  saving,
  toggle,
}: {
  connection: ConnectorAccess;
  savedEnabled: boolean;
  saved: boolean;
  effectiveOff: boolean;
  saving: boolean;
  toggle(serverName: string, enabled: boolean): void;
}) {
  const { t } = useTranslation();
  const appId = connectionAppId(connection.name);
  const label = connectionDisplayName(connection.name);
  const enabled = savedEnabled && connection.allowed && !effectiveOff;
  const disabled = saving || !saved || !connection.allowed || effectiveOff;
  const change = useCallback(
    (value: boolean) => toggle(connection.name, value),
    [connection.name, toggle],
  );
  const hint = connectionRowHint({
    t,
    enabled,
    allowed: connection.allowed,
    saved,
    effectiveOff,
  });
  return (
    <SettingsRow
      label={label}
      hint={hint}
      leading={connectionMark(appId, connection.name)}
      testID={`song-settings-app-${connection.name}`}
    >
      <Switch
        value={enabled}
        disabled={disabled}
        accessibilityLabel={t("Use {{name}} with this bot", { name: label })}
        testID={`song-settings-app-${connection.name}-switch`}
        onValueChange={change}
      />
    </SettingsRow>
  );
}

/**
 * The apps and registered connections this Bot can use on its computer. Host policy still owns
 * every connection; this card only exposes the Bot's existing per-connection switches and links
 * to the computer's Connections page for setup.
 */
export function BotAppsConnectionsSection({
  dot,
  serverId,
  computerName,
  onManage,
}: {
  dot: Dot;
  serverId: string | null;
  computerName: string;
  onManage?: () => void;
}) {
  const { t } = useTranslation();
  const { availability, state, model } = useBotAccess(serverId ?? "");
  const access = availability === "ready" ? state.access : null;
  const bot = useMemo(
    () => access?.bots.find((entry) => entry.dotId === dot.id),
    [access?.bots, dot.id],
  );
  const effectiveMode = effectiveBotMode(access?.host.mode ?? "off", bot?.mode ?? "off");
  const connections = useMemo(
    () => (access?.connections ?? []).filter((connection) => connection.supported),
    [access?.connections],
  );
  const savedConnections = useMemo(
    () => new Map((bot?.connections ?? []).map((entry) => [entry.name, entry.enabled])),
    [bot?.connections],
  );
  const saving = state.pending !== null;
  const toggle = useCallback(
    (serverName: string, enabled: boolean) => {
      if (!serverId) return;
      void model.change({
        action: "access_set_bot_server",
        dotId: dot.id,
        serverName,
        enabled,
      });
    },
    [dot.id, model, serverId],
  );
  let unavailableHint = t("Loading connections...");
  if (availability === "offline") {
    unavailableHint = t("Reconnect this computer to manage its connections.");
  } else if (availability === "update") {
    unavailableHint = t("Update Amble on this computer to manage its connections.");
  }
  if (!serverId && !onManage) return null;
  return (
    <View>
      <BotSettingsGroupTitle>{t("Apps & connections")}</BotSettingsGroupTitle>
      <SettingsCard testID="song-settings-apps">
        {connections.map((connection) => {
          const saved = savedConnections.has(connection.name);
          return (
            <BotConnectionRow
              key={connection.name}
              connection={connection}
              savedEnabled={Boolean(savedConnections.get(connection.name))}
              saved={saved}
              effectiveOff={effectiveMode === "off"}
              saving={saving}
              toggle={toggle}
            />
          );
        })}
        {!access ? (
          <SettingsRow
            label={t("Connections")}
            hint={unavailableHint}
            testID="song-settings-apps-unavailable"
          />
        ) : null}
        {access && connections.length === 0 ? (
          <SettingsRow
            label={t("No apps or connections registered yet")}
            hint={t("Set up apps on this computer's Connections page.")}
            testID="song-settings-apps-empty"
          />
        ) : null}
        {!!state.error && (
          <SettingsRow
            label={t("Could not update app connections")}
            hint={state.error}
            testID="song-settings-apps-error"
          />
        )}
        {onManage ? (
          <SettingsDetailRow
            label={t("Manage connections on {{computer}}", { computer: computerName })}
            onPress={onManage}
            testID="song-settings-manage-connections"
          />
        ) : null}
      </SettingsCard>
    </View>
  );
}
