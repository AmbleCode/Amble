import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import type { BotStandingIntent } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import type { BotsPersonFactsPort } from "../person-memory/panel";
import { createStandingIntentsModel, isLiveIntent, type StandingIntentsModel } from "./model";

function useStandingIntents(serverId: string, port: BotsPersonFactsPort, active: boolean) {
  const portRef = useRef(port);
  portRef.current = port;
  const model = useMemo<StandingIntentsModel>(
    () =>
      createStandingIntentsModel({
        request: (request) => portRef.current.request(serverId, request),
        isCurrent: () => portRef.current.supported(serverId),
      }),
    [serverId],
  );
  useEffect(() => {
    if (!active) return undefined;
    void model.load();
    return () => model.dispose();
  }, [model, active]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  return { model, state };
}

function IntentRow({
  intent,
  first,
  busy,
  botName,
  onCancel,
}: {
  intent: BotStandingIntent;
  first: boolean;
  busy: boolean;
  botName: string | null;
  onCancel(intent: BotStandingIntent): void;
}) {
  const { t } = useTranslation();
  const cancel = useCallback(() => onCancel(intent), [onCancel, intent]);
  const where =
    intent.scope === "conversation"
      ? t("botsStandingIntents.scopeConversation", { defaultValue: "One chat" })
      : intent.scope === "channel"
        ? t("botsStandingIntents.scopeChannel", { defaultValue: "One connection" })
        : t("botsStandingIntents.scopeAnywhere", { defaultValue: "Every chat" });
  const who =
    intent.senderScope === "sender"
      ? t("botsStandingIntents.whoSender", { defaultValue: "the person who asked" })
      : t("botsStandingIntents.whoAnyone", { defaultValue: "anyone" });
  const state = t(`botsStandingIntents.status.${intent.status}`, {
    defaultValue: intent.status,
  });
  return (
    <View
      style={[styles.row, !first && settingsStyles.rowBorder]}
      testID={`standing-intent-${intent.id}`}
    >
      <Text style={[styles.text, !isLiveIntent(intent) && styles.textDone]} numberOfLines={4}>
        {intent.description}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {t("botsStandingIntents.when", {
          defaultValue: "When: {{words}}",
          words: intent.triggerKeywords.join(" · "),
        })}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {[
          botName,
          where,
          who,
          state,
          t("botsStandingIntents.fires", {
            defaultValue: "{{count}} of {{max}} used",
            count: intent.fireCount,
            max: intent.maxFires,
          }),
          t("botsStandingIntents.until", {
            defaultValue: "until {{date}}",
            date: new Date(intent.expiresAt).toLocaleDateString(),
          }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {isLiveIntent(intent) ? (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onPress={cancel}
            testID={`standing-intent-cancel-${intent.id}`}
          >
            {t("botsStandingIntents.cancel", { defaultValue: "Cancel" })}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function StandingIntentsLive({
  serverId,
  port,
  active,
  botNames,
}: {
  serverId: string;
  port: BotsPersonFactsPort;
  active: boolean;
  botNames: ReadonlyMap<string, string>;
}) {
  const { t } = useTranslation();
  const { model, state } = useStandingIntents(serverId, port, active);
  const reload = useCallback(() => void model.load(), [model]);
  const cancel = useCallback((intent: BotStandingIntent) => void model.cancel(intent), [model]);
  const ordered = useMemo(
    () =>
      [...state.intents].sort(
        (a, b) => Number(isLiveIntent(b)) - Number(isLiveIntent(a)) || a.createdAt - b.createdAt,
      ),
    [state.intents],
  );
  const trailing = useMemo(
    () => (
      <Button
        size="sm"
        variant="ghost"
        leftIcon={RefreshCw}
        accessibilityLabel={t("botsStandingIntents.refresh", {
          defaultValue: "Refresh standing intents",
        })}
        onPress={reload}
        disabled={state.busy}
      />
    ),
    [t, reload, state.busy],
  );
  const note =
    state.status === "loading"
      ? t("botsStandingIntents.loading", { defaultValue: "Loading standing intents…" })
      : state.status === "denied"
        ? t("botsStandingIntents.denied", {
            defaultValue: "Only the owner of this computer can see or cancel standing intents.",
          })
        : state.status === "error"
          ? t("botsStandingIntents.loadError", {
              defaultValue: "Couldn't load standing intents. This computer may need an update.",
            })
          : ordered.length
            ? null
            : t("botsStandingIntents.empty", {
                defaultValue:
                  "None yet. In a chat, ask: “When the launch checklist comes up, remind me to confirm the rollback owner.”",
              });
  return (
    <SettingsSection
      title={t("botsStandingIntents.title", { defaultValue: "Standing intents" })}
      info={t("botsStandingIntents.hint", {
        defaultValue:
          "Reminders a Bot brings up when a topic appears in a chat, instead of at a set time. Each has a limit on how often it fires and an end date. Cancel one here to stop it.",
      })}
      trailing={trailing}
      testID="standing-intents"
    >
      {state.failed ? (
        <View style={styles.failure} accessibilityRole="alert" testID="standing-intents-failure">
          <Text style={styles.failureText}>
            {t("botsStandingIntents.failed", { defaultValue: "Couldn't cancel it. Try again." })}
          </Text>
        </View>
      ) : null}
      <View style={settingsStyles.card}>
        {ordered.map((intent, index) => (
          <IntentRow
            key={intent.id}
            intent={intent}
            first={index === 0}
            busy={state.busy}
            botName={intent.botId ? (botNames.get(intent.botId) ?? null) : null}
            onCancel={cancel}
          />
        ))}
        {note ? (
          <View style={[styles.row, ordered.length > 0 && settingsStyles.rowBorder]}>
            <Text style={settingsStyles.rowHint} testID="standing-intents-note">
              {note}
            </Text>
            {state.status === "error" ? (
              <View style={styles.actions}>
                <Button size="sm" variant="outline" onPress={reload} disabled={state.busy}>
                  {t("botsStandingIntents.retry", { defaultValue: "Try again" })}
                </Button>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </SettingsSection>
  );
}

/**
 * Standing intents on the Memory page, beside the facts shared with all Bots: a list with Cancel.
 * Creating one is done by asking a Bot in a chat. An offline computer shows nothing here.
 */
export function BotsStandingIntents({
  serverId,
  port,
  active,
  botNames,
}: {
  serverId: string;
  port: BotsPersonFactsPort;
  active: boolean;
  botNames: ReadonlyMap<string, string>;
}) {
  if (!port.supported(serverId)) return null;
  return (
    <StandingIntentsLive serverId={serverId} port={port} active={active} botNames={botNames} />
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { padding: theme.spacing[4], gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  textDone: { color: theme.colors.foregroundMuted },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  failure: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.statusDanger,
    backgroundColor: theme.colors.surface1,
  },
  failureText: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
