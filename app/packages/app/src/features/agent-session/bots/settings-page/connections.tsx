import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type {
  SongBotAccessSnapshot,
  SongBotConnectionMode,
} from "@getpaseo/protocol/song-connections";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import type { BotAccessModel, BotAccessState } from "./model";
import type { BotAccessAvailability } from "./use-bot-access";

/** The order and names for this choice: Ask every time, Always allow, Never. */
const MODES = [
  ["ask", "botsSettings.modeAsk"],
  ["allowed", "botsSettings.modeAllowed"],
  ["off", "botsSettings.modeOff"],
] as const;

function ModeOption({
  mode,
  label,
  selected,
  onSelect,
  testID,
}: {
  mode: SongBotConnectionMode;
  label: string;
  selected: boolean;
  onSelect(mode: SongBotConnectionMode): void;
  testID: string;
}) {
  const select = useCallback(() => onSelect(mode), [mode, onSelect]);
  return (
    <DropdownMenuItem selected={selected} onSelect={select} testID={testID}>
      {label}
    </DropdownMenuItem>
  );
}

/** A drop-down: the three names are too long to sit side by side on a phone. */
export function ConnectionModeControl({
  value,
  disabled,
  onChange,
  testID,
}: {
  value: SongBotConnectionMode;
  disabled: boolean;
  onChange(mode: SongBotConnectionMode): void;
  testID: string;
}) {
  const { t } = useTranslation();
  const selectedLabel = t(MODES.find(([mode]) => mode === value)![1]);
  const choose = useCallback(
    (mode: SongBotConnectionMode) => {
      if (mode !== value) onChange(mode);
    },
    [value, onChange],
  );
  return (
    <DropdownMenu>
      <DropdownTrigger
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${t("botsSettings.botConnections")}: ${selectedLabel}`}
        testID={testID}
      >
        {selectedLabel}
      </DropdownTrigger>
      <DropdownMenuContent side="bottom" align="end" width={220}>
        {MODES.map(([mode, label]) => (
          <ModeOption
            key={mode}
            mode={mode}
            label={t(label)}
            selected={mode === value}
            onSelect={choose}
            testID={`${testID}-${mode}`}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Why the settings cannot be shown or changed, in the card's place. */
export function BotAccessNotice({
  availability,
  state,
  model,
}: {
  availability: BotAccessAvailability;
  state: BotAccessState;
  model: BotAccessModel;
}) {
  const { t } = useTranslation();
  const retry = useCallback(() => void model.load(), [model]);
  if (availability !== "ready")
    return (
      <SettingsRow
        label={t("botsSettings.botConnections")}
        hint={t(availability === "offline" ? "botsSettings.offline" : "botsSettings.update")}
        testID={`bots-settings-${availability}`}
      />
    );
  if (state.status === "failed")
    return (
      <SettingsRow
        label={t("botsSettings.botConnections")}
        error={t("botsSettings.failed", { code: state.error })}
        testID="bots-settings-failed"
      >
        <Button variant="outline" onPress={retry}>
          {t("botsSettings.retry")}
        </Button>
      </SettingsRow>
    );
  return <SettingsRow label={t("botsSettings.botConnections")} hint={t("botsSettings.loading")} />;
}

export function saveError(state: BotAccessState) {
  if (!state.error) return null;
  return {
    key:
      state.error === "SONG_CONNECTIONS_CONFLICT"
        ? "botsSettings.conflict"
        : "botsSettings.saveFailed",
    code: state.error,
  };
}

const HOST_HINTS = {
  off: "botsSettings.hostOffHint",
  ask: "botsSettings.hostAskHint",
  allowed: "botsSettings.hostAllowedHint",
} as const;

function HostConnectionRow({
  connection,
  disabled,
  model,
}: {
  connection: SongBotAccessSnapshot["connections"][number];
  disabled: boolean;
  model: BotAccessModel;
}) {
  const { t } = useTranslation();
  const { name } = connection;
  const change = useCallback(
    (allowed: boolean) =>
      void model.change({ action: "access_set_host_server", serverName: name, allowed }),
    [model, name],
  );
  let hint = connection.supported ? "botsSettings.available" : "botsSettings.unsupported";
  if (!connection.allowed) hint = "botsSettings.blocked";
  return (
    <SettingsRow label={name} hint={t(hint)} testID={`bots-connection-${name}`}>
      <Switch
        value={connection.allowed}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel={name}
        testID={`bots-connection-${name}-switch`}
      />
    </SettingsRow>
  );
}

export function BotConnectionsSection({
  availability,
  state,
  model,
  onManage,
}: {
  availability: BotAccessAvailability;
  state: BotAccessState;
  model: BotAccessModel;
  onManage(): void;
}) {
  const { t } = useTranslation();
  const setMode = useCallback(
    (mode: SongBotConnectionMode) => void model.change({ action: "access_set_host", mode }),
    [model],
  );
  const access = availability === "ready" ? state.access : null;
  const saving = state.pending !== null;
  const failure = access ? saveError(state) : null;
  return (
    <SettingsSection title={t("botsSettings.connections")} testID="bots-settings-connections">
      <SettingsCard>
        {access ? (
          <SettingsRow
            label={t("botsSettings.botConnections")}
            hint={saving ? t("botsSettings.saving") : t(HOST_HINTS[access.host.mode])}
            error={failure ? t(failure.key, { code: failure.code }) : undefined}
            stackOnCompact
          >
            <ConnectionModeControl
              value={access.host.mode}
              disabled={saving}
              onChange={setMode}
              testID="bots-host-mode"
            />
          </SettingsRow>
        ) : (
          <BotAccessNotice availability={availability} state={state} model={model} />
        )}
        {access?.connections.map((connection) => (
          <HostConnectionRow
            key={connection.name}
            connection={connection}
            disabled={saving || access.host.mode === "off"}
            model={model}
          />
        ))}
        <SettingsRow
          label={t("botsSettings.manageConnections")}
          hint={access && !access.connections.length ? t("botsSettings.noConnections") : undefined}
        >
          <Button variant="outline" onPress={onManage} testID="bots-manage-connections">
            {t("botsSettings.open")}
          </Button>
        </SettingsRow>
        {/* What these switches do not cover is said here, never only in a tooltip. */}
        <View style={styles.note}>
          <Text style={settingsStyles.rowHint} testID="bots-settings-scope-note">
            {t("botsSettings.scopeNote")}
          </Text>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  note: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
}));
