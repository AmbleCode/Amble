// Edit Bot > Events: connector event rules that bring a matching email, Slack or
// other connected-service message into this Bot's chat as a notice or a turn, and
// the recent events a rule matched. Adapted from Hermes Conduit desktop
// BotEvents.tsx / state/connectorEvents.ts (MIT, Copyright (c) 2026 Hermes Conduit),
// changed for Amble's host requests and short UI. Event content is outside content
// and grants nothing; a rule only chooses what reaches this Bot's chat.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type {
  BotKnowledgeResult,
  ConnectorEventLog,
  ConnectorEventModel,
  ConnectorEventRule,
} from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { useHostFeature } from "@/runtime/host-features";
import { ConditionModelRow } from "./connector-condition-model";
import { PaneInset, PaneNote, PaneText } from "./settings/pane-fields";
import { requestBotsKnowledge, supportsBotsKnowledge } from "./host-capabilities";

const SOURCES = ["email", "slack", "telegram", "discord", "whatsapp", "signal", "sms"] as const;

interface Draft {
  ruleId?: string;
  source: string;
  senders: string;
  words: string;
  delivery: "notice" | "wake";
  condition: string;
  conditionModel: ConnectorEventModel | null;
}
type TestResults = Extract<BotKnowledgeResult, { type: "connector-test" }>["results"];

const NEW_DRAFT: Draft = {
  source: "email",
  senders: "",
  words: "",
  delivery: "notice",
  condition: "",
  conditionModel: null,
};
const HELD_KEY = {
  condition: "botsCheckIns.eventHeldCondition",
  unchecked: "botsCheckIns.eventUnchecked",
  limit: "botsCheckIns.eventHeldLimit",
  filters: "botsCheckIns.eventTestFilters",
} as const;
const splitList = (text: string) =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

function TestOutcome({ results }: { results: TestResults }) {
  const { t } = useTranslation();
  return (
    <PaneInset>
      {results.length === 0 ? (
        <Text style={styles.hint}>{t("botsCheckIns.eventTestNone")}</Text>
      ) : (
        results.map((result) => (
          <Text key={`${result.at}:${result.headline}`} style={styles.hint}>
            {result.headline} ·{" "}
            {t(result.wouldWake ? "botsCheckIns.eventTestWake" : "botsCheckIns.eventTestSkip")}
            {result.detail ? ` · ${t(HELD_KEY[result.detail])}` : ""}
            {result.reason ? ` · ${result.reason}` : ""}
          </Text>
        ))
      )}
    </PaneInset>
  );
}

/** "Only if" and Test for the rule being edited. Nothing is delivered by a test. */
function ConditionFields({
  enabled,
  serverId,
  agentId,
  draft,
  onChange,
}: {
  enabled: boolean;
  serverId: string;
  agentId: string;
  draft: Draft;
  onChange(patch: Partial<Draft>): void;
}) {
  const { t } = useTranslation();
  const [results, setResults] = useState<TestResults | null>(null);
  const [failed, setFailed] = useState(false);
  const [testing, setTesting] = useState(false);
  const test = useCallback(async () => {
    setTesting(true);
    setFailed(false);
    setResults(null);
    try {
      const result = await requestBotsKnowledge(serverId, {
        action: "connector_test",
        agentId,
        source: draft.source,
        senders: splitList(draft.senders),
        words: splitList(draft.words),
        condition: draft.condition,
        conditionModel: draft.conditionModel,
      });
      if (result.type === "connector-test") setResults(result.results);
    } catch {
      setFailed(true);
    } finally {
      setTesting(false);
    }
  }, [agentId, draft, serverId]);
  const changeCondition = useCallback((condition: string) => onChange({ condition }), [onChange]);
  const changeModel = useCallback(
    (conditionModel: ConnectorEventModel | null) => onChange({ conditionModel }),
    [onChange],
  );
  if (!enabled) return null;
  return (
    <>
      <PaneText
        label={t("botsCheckIns.eventOnlyIf")}
        initialValue={draft.condition}
        onChangeText={changeCondition}
        placeholder={t("botsCheckIns.eventOnlyIfHint")}
        testID="bot-event-condition-row"
        inputTestID="bot-event-condition"
      />
      {draft.condition.trim() ? (
        <ConditionModelRow
          serverId={serverId}
          agentId={agentId}
          value={draft.conditionModel}
          onChange={changeModel}
        />
      ) : null}
      <PaneInset>
        <Button
          size="sm"
          variant="outline"
          style={styles.start}
          disabled={testing}
          onPress={() => void test()}
          testID="bot-event-test"
        >
          {t("botsCheckIns.eventTest")}
        </Button>
      </PaneInset>
      {failed ? (
        <PaneInset>
          <Text accessibilityRole="alert" style={styles.error}>
            {t("botsCheckIns.eventTestFailed")}
          </Text>
        </PaneInset>
      ) : null}
      {results ? <TestOutcome results={results} /> : null}
    </>
  );
}

function RecentEvents({ events }: { events: ConnectorEventLog[] }) {
  const { t } = useTranslation();
  return (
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
                {event.detail ? ` · ${t(HELD_KEY[event.detail])}` : ""}
              </Text>
            ))
          )}
        </PaneInset>
      </SettingsCard>
    </View>
  );
}

export function BotConnectorEvents({
  serverId,
  agentId,
  triggers,
}: {
  serverId: string | null;
  agentId: string | null;
  /** Webhook, GitHub, Linear and Sentry triggers, shown and added in this same section. */
  triggers?: { list: ReactNode; form?(done: () => void): ReactNode };
}) {
  const { t } = useTranslation();
  const [rules, setRules] = useState<ConnectorEventRule[]>([]);
  const [events, setEvents] = useState<ConnectorEventLog[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [addingTrigger, setAddingTrigger] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = Boolean(serverId) && supportsBotsKnowledge(serverId!);
  // An older host would drop the condition and wake on everything, so it isn't offered there.
  const conditions = useHostFeature(serverId, "botEventConditions") === true;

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
      const result = await requestBotsKnowledge(serverId, {
        action: "connector_save",
        agentId,
        ...(draft.ruleId ? { ruleId: draft.ruleId } : {}),
        source: draft.source,
        senders: splitList(draft.senders),
        words: splitList(draft.words),
        delivery: draft.delivery,
        // An older host drops this.
        condition: draft.condition,
        conditionModel: draft.conditionModel,
        enabled: true,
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
      condition: rule.condition ?? "",
      conditionModel: rule.conditionModel ?? null,
    });
  }, []);

  const closeTrigger = useCallback(() => setAddingTrigger(false), []);
  if (!serverId) return null;
  if (!supported && !triggers) return null;
  if (!agentId)
    return (
      <View style={styles.block} testID="bot-events">
        <Text style={styles.subtitle}>{t("Events")}</Text>
        <PaneNote>
          {t("Send this Bot a message first: its event rules belong to its chat.")}
        </PaneNote>
      </View>
    );
  const adding = draft !== null || addingTrigger;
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
    <View style={styles.block} testID="bot-events">
      <View style={styles.header}>
        <Text style={styles.subtitle}>{t("Events")}</Text>
        {supported ? refresh : null}
      </View>
      {triggers?.list}
      {supported ? (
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
              label={[rule.source, rule.senders.join(", "), rule.words.join(", "), rule.condition]
                .filter(Boolean)
                .join(" · ")}
              hint={rule.delivery === "wake" ? t("Turn") : t("Notice")}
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
      ) : null}
      {addingTrigger && triggers?.form ? triggers.form(closeTrigger) : null}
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
            <ConditionFields
              enabled={conditions}
              serverId={serverId}
              agentId={agentId}
              draft={draft}
              onChange={(patch) => setDraft({ ...draft, ...patch })}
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
      ) : null}
      {!adding ? (
        <View style={styles.row}>
          {supported ? (
            <Button
              size="sm"
              variant="outline"
              onPress={() => setDraft(NEW_DRAFT)}
              testID="bot-event-new"
            >
              {t("Add from a connected service")}
            </Button>
          ) : null}
          {triggers?.form ? (
            <Button
              size="sm"
              variant="outline"
              onPress={() => setAddingTrigger(true)}
              testID="bot-trigger-new"
            >
              {t("Add webhook or code host")}
            </Button>
          ) : null}
        </View>
      ) : null}
      {supported ? <RecentEvents events={events} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  subtitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  start: { alignSelf: "flex-start" },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  editor: { marginTop: theme.spacing[3] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
