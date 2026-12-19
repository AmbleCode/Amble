// Edit Bot > Events: connector event rules that bring a matching email, Slack or
// other connected-service message into this Bot's chat as a notice or a turn, and
// the recent events a rule matched. Adapted from Hermes Conduit desktop
// BotEvents.tsx / state/connectorEvents.ts (MIT, Copyright (c) 2026 Hermes Conduit),
// changed for Amble's host requests and short UI. Event content is outside content
// and grants nothing; a rule only chooses what reaches this Bot's chat.
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react-native";
import type { ConnectorEventLog, ConnectorEventRule } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { PaneInset, PaneNote, PaneText } from "./settings/pane-fields";
import { requestBotsKnowledge, supportsBotsKnowledge } from "./host-capabilities";

const SOURCES = ["email", "slack", "telegram", "discord", "whatsapp", "signal", "sms"] as const;

interface Draft {
  ruleId?: string;
  source: string;
  senders: string;
  words: string;
  delivery: "notice" | "wake";
  enabled: boolean;
}

const NEW_DRAFT: Draft = {
  source: "email",
  senders: "",
  words: "",
  delivery: "notice",
  enabled: true,
};

export function BotConnectorEvents({
  serverId,
  agentId,
}: {
  serverId: string | null;
  agentId: string | null;
}) {
  const { t } = useTranslation();
  const [rules, setRules] = useState<ConnectorEventRule[]>([]);
  const [events, setEvents] = useState<ConnectorEventLog[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = Boolean(serverId) && supportsBotsKnowledge(serverId!);

  const load = useCallback(async () => {
    if (!serverId || !agentId || !supported) return;
    setBusy(true);
    setError("");
    try {
      const list = await requestBotsKnowledge(serverId, {
        action: "connector_list",
        agentId,
      });
      if (list.type === "connector-rules") setRules(list.rules);
      const recent = await requestBotsKnowledge(serverId, {
        action: "connector_recent",
        agentId,
      });
      if (recent.type === "connector-events") setEvents(recent.events);
    } catch {
      setError(t("Couldn't read this Bot's events."));
    } finally {
      setBusy(false);
    }
  }, [agentId, serverId, supported, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    if (!serverId || !agentId || !draft) return;
    setBusy(true);
    setError("");
    try {
      const split = (text: string) =>
        text
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
      const result = await requestBotsKnowledge(serverId, {
        action: "connector_save",
        agentId,
        ...(draft.ruleId ? { ruleId: draft.ruleId } : {}),
        source: draft.source,
        senders: split(draft.senders),
        words: split(draft.words),
        delivery: draft.delivery,
        enabled: draft.enabled,
      });
      if (result.type === "connector-rule")
        setRules((current) =>
          current.some((rule) => rule.id === result.rule.id)
            ? current.map((rule) => (rule.id === result.rule.id ? result.rule : rule))
            : [...current, result.rule],
        );
      setDraft(null);
      void load();
    } catch {
      setError(t("That event rule could not be saved."));
    } finally {
      setBusy(false);
    }
  }, [agentId, draft, load, serverId, t]);

  const remove = useCallback(
    async (ruleId: string) => {
      if (!serverId || !agentId) return;
      try {
        await requestBotsKnowledge(serverId, {
          action: "connector_remove",
          agentId,
          ruleId,
        });
        setRules((current) => current.filter((rule) => rule.id !== ruleId));
        void load();
      } catch {
        setError(t("That event rule could not be removed."));
      }
    },
    [agentId, load, serverId, t],
  );

  const edit = useCallback((rule: ConnectorEventRule) => {
    setDraft({
      ruleId: rule.id,
      source: rule.source,
      senders: rule.senders.join(", "),
      words: rule.words.join(", "),
      delivery: rule.delivery,
      enabled: rule.enabled,
    });
  }, []);

  if (!serverId) return null;
  if (!supported) return null;
  if (!agentId)
    return (
      <SettingsSection title={t("Events")} testID="bot-events">
        <SettingsCard>
          <PaneNote>
            {t("Send this Bot a message first: its event rules belong to its chat.")}
          </PaneNote>
        </SettingsCard>
      </SettingsSection>
    );
  // oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- the button follows `busy`.
  const refresh = (
    <Button
      size="sm"
      variant="ghost"
      leftIcon={RefreshCw}
      disabled={busy}
      onPress={() => void load()}
      testID="bot-events-refresh"
    >
      {t("Refresh")}
    </Button>
  );
  return (
    <SettingsSection title={t("Events")} trailing={refresh} testID="bot-events">
      <SettingsCard>
        <PaneNote>
          {t(
            "Messages from connected services that match a rule come into this Bot's chat. They stay outside content, never your words, and grant no actions or permissions.",
          )}
        </PaneNote>
        {error ? (
          <PaneInset>
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          </PaneInset>
        ) : null}
        {rules.map((rule) => (
          <SettingsRow
            key={rule.id}
            label={[rule.source, rule.senders.join(", "), rule.words.join(", ")]
              .filter(Boolean)
              .join(" · ")}
            hint={!rule.enabled ? t("Off") : rule.delivery === "wake" ? t("Turn") : t("Notice")}
            stackOnCompact
            testID={`bot-event-rule-${rule.id}`}
          >
            <View style={styles.row}>
              <Button variant="outline" onPress={() => edit(rule)}>
                {t("Edit")}
              </Button>
              <Button variant="ghost" onPress={() => void remove(rule.id)}>
                {t("Remove")}
              </Button>
            </View>
          </SettingsRow>
        ))}
      </SettingsCard>
      {draft ? (
        <View style={styles.editor} testID="bot-event-editor">
          <SettingsCard>
            <PaneInset>
              <View style={styles.row}>
                {SOURCES.map((source) => (
                  <Button
                    key={source}
                    size="sm"
                    variant={draft.source === source ? "default" : "outline"}
                    onPress={() => setDraft({ ...draft, source })}
                    testID={`bot-event-source-${source}`}
                  >
                    {source}
                  </Button>
                ))}
              </View>
            </PaneInset>
            <PaneText
              label={t("Senders")}
              initialValue={draft.senders}
              onChangeText={(senders) => setDraft({ ...draft, senders })}
              placeholder={t("Senders, separated by commas (optional)")}
              testID="bot-event-senders-row"
              inputTestID="bot-event-senders"
            />
            <PaneText
              label={t("Words")}
              initialValue={draft.words}
              onChangeText={(words) => setDraft({ ...draft, words })}
              placeholder={t("Words that must all appear (optional)")}
              testID="bot-event-words-row"
              inputTestID="bot-event-words"
            />
            <PaneInset>
              <View style={styles.row}>
                {(["notice", "wake"] as const).map((delivery) => (
                  <Button
                    key={delivery}
                    size="sm"
                    variant={draft.delivery === delivery ? "default" : "outline"}
                    onPress={() => setDraft({ ...draft, delivery })}
                    testID={`bot-event-delivery-${delivery}`}
                  >
                    {delivery === "wake" ? t("Turn") : t("Notice")}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant={draft.enabled ? "default" : "outline"}
                  onPress={() => setDraft({ ...draft, enabled: !draft.enabled })}
                  testID="bot-event-enabled"
                >
                  {draft.enabled ? t("On") : t("Off")}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onPress={() => void save()}
                  testID="bot-event-save"
                >
                  {t("Save")}
                </Button>
                <Button size="sm" variant="ghost" onPress={() => setDraft(null)}>
                  {t("Cancel")}
                </Button>
              </View>
            </PaneInset>
          </SettingsCard>
        </View>
      ) : (
        <View style={styles.editor}>
          <Button variant="outline" onPress={() => setDraft(NEW_DRAFT)} testID="bot-event-new">
            {t("New rule")}
          </Button>
        </View>
      )}
      <View style={styles.editor}>
        <SettingsCard>
          <PaneInset>
            <Text style={styles.subtitle}>{t("Recent events")}</Text>
            {events.length === 0 ? (
              <Text style={styles.hint}>{t("No matched events yet.")}</Text>
            ) : (
              events.slice(0, 5).map((event) => (
                <Text key={event.id} style={styles.hint}>
                  {event.source} · {event.headline}
                  {event.sender ? ` · ${event.sender}` : ""} · {event.outcome}
                </Text>
              ))
            )}
          </PaneInset>
        </SettingsCard>
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  subtitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  editor: { marginTop: theme.spacing[3] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
