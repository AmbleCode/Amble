import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { BotConnectionMode } from "@getpaseo/protocol/bot-connections";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { BotsPolicyControls, type BotsPolicyActions } from "../capability-controls";
import type { Dot, DotsData } from "../model";
import { BotToolsAndSkills, type BotSheetPart } from "./bot-tools";
import { BotAccessNotice, ConnectionModeControl, saveError } from "./connections";
import type { BotAccessModel, BotAccessState, BotSettingsRow } from "./model";
import type { BotAccessAvailability } from "./use-bot-access";

const BOT_HINTS = {
  off: "botsSettings.botOffHint",
  ask: "botsSettings.botAskHint",
  allowed: "botsSettings.botAllowedHint",
} as const;

function BotConnectionRow({
  dotId,
  name,
  setUp,
  blocked,
  disabled,
  model,
  onReview,
}: {
  dotId: string;
  name: string;
  /** Whether this Bot has the connection, and whether it is on. Absent: never set up. */
  setUp: boolean | undefined;
  blocked: boolean;
  disabled: boolean;
  model: BotAccessModel;
  /** Opens this Bot's tool review, where a connection is set up. Absent: this device has no Bot. */
  onReview?: () => void;
}) {
  const { t } = useTranslation();
  const change = useCallback(
    (enabled: boolean) =>
      void model.change({ action: "access_set_bot_server", dotId, serverName: name, enabled }),
    [model, dotId, name],
  );
  if (setUp === undefined && !blocked) {
    if (!onReview) return null;
    return (
      <SettingsDetailRow
        label={name}
        hint={t("botsSettings.botServerNotSetUp")}
        onPress={onReview}
        testID={`bot-connection-${name}`}
      />
    );
  }
  let hint = setUp ? "botsSettings.botServerOn" : "botsSettings.botServerOff";
  if (blocked) hint = "botsSettings.blocked";
  return (
    <SettingsRow label={name} hint={t(hint)} testID={`bot-connection-${name}`}>
      <Switch
        value={setUp === true && !blocked}
        onValueChange={change}
        disabled={disabled || blocked}
        accessibilityLabel={name}
        testID={`bot-connection-${name}-switch`}
      />
    </SettingsRow>
  );
}

function BotConnections({
  row,
  availability,
  state,
  model,
  onReview,
}: {
  row: BotSettingsRow;
  availability: BotAccessAvailability;
  state: BotAccessState;
  model: BotAccessModel;
  onReview?: () => void;
}) {
  const { t } = useTranslation();
  const { dotId } = row;
  const setMode = useCallback(
    (mode: BotConnectionMode) => void model.change({ action: "access_set_bot", dotId, mode }),
    [model, dotId],
  );
  const access = availability === "ready" ? state.access : null;
  const saving = state.pending !== null;
  const failure = access ? saveError(state) : null;
  const saved = access?.bots.find((bot) => bot.dotId === dotId);
  let computerHint: string | undefined;
  if (access?.host.mode === "off") computerHint = t("botsSettings.computerOff");
  if (access?.host.mode === "ask" && row.mode === "allowed")
    computerHint = t("botsSettings.computerAsk");
  let hint = saving ? t("botsSettings.saving") : t(BOT_HINTS[row.mode]);
  if (!saving && computerHint) hint = computerHint;
  return (
    <SettingsSection title={t("botsSettings.connections")} testID="bot-sheet-connections">
      <SettingsCard>
        {access ? (
          <SettingsRow
            label={t("botsSettings.botConnections")}
            hint={hint}
            error={failure ? t(failure.key, { code: failure.code }) : undefined}
            stackOnCompact
          >
            <ConnectionModeControl
              value={row.mode}
              disabled={saving}
              onChange={setMode}
              testID="bot-mode"
            />
          </SettingsRow>
        ) : (
          <BotAccessNotice availability={availability} state={state} model={model} />
        )}
        {access?.connections.map((connection) => (
          <BotConnectionRow
            key={connection.name}
            dotId={dotId}
            name={connection.name}
            setUp={saved?.connections.find((entry) => entry.name === connection.name)?.enabled}
            blocked={!connection.allowed}
            disabled={saving || row.effective === "off"}
            model={model}
            onReview={onReview}
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}

/** One Bot's own settings on this computer. Everything else about the Bot stays on its Bots page. */
export function BotOverridesSheet({
  row,
  title,
  data,
  dot,
  serverId,
  admin,
  policy,
  availability,
  state,
  model,
  onOpenBot,
  onClose,
}: {
  row: BotSettingsRow;
  title: string;
  data: DotsData;
  /** Absent when this device does not know the Bot. */
  dot: Dot | undefined;
  serverId: string;
  /** The viewer administers this computer: its connection modes and Bot policy are theirs to set. */
  admin: boolean;
  policy: BotsPolicyActions;
  availability: BotAccessAvailability;
  state: BotAccessState;
  model: BotAccessModel;
  onOpenBot(dotId: string): void;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const header = useMemo(() => ({ title }), [title]);
  const [openPart, setOpenPart] = useState<BotSheetPart | null>(null);
  const reviewTools = useCallback(() => setOpenPart("tools"), []);
  const openBot = useCallback(() => onOpenBot(row.dotId), [onOpenBot, row.dotId]);
  return (
    <AdaptiveModalSheet visible onClose={onClose} header={header} testID="bot-settings-sheet">
      <View>
        {admin ? (
          <BotConnections
            row={row}
            availability={availability}
            state={state}
            model={model}
            onReview={dot ? reviewTools : undefined}
          />
        ) : null}
        {dot ? (
          <BotToolsAndSkills
            data={data}
            dot={dot}
            serverId={serverId}
            open={openPart}
            setOpen={setOpenPart}
          />
        ) : null}
        {dot && admin ? (
          <SettingsSection title={t("botsSettings.newChats")}>
            <SettingsCard>
              <View style={styles.block}>
                <BotsPolicyControls data={data} actions={policy} dot={dot} />
              </View>
            </SettingsCard>
          </SettingsSection>
        ) : null}
        {dot ? (
          <SettingsCard>
            <SettingsDetailRow
              label={t("botsSettings.openBotSettings")}
              hint={t("botsSettings.openBotSettingsHint")}
              onPress={openBot}
              testID="bot-sheet-open-bot"
            />
          </SettingsCard>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { padding: theme.spacing[4] },
}));
