/**
 * "Ask a question" over the Bot activity log (ADR-0348). Portions
 * Copyright (c) 2026 CopilotKit (MIT;
 * see legal/third-party-notices.txt). It shows nothing by itself: the answer becomes
 * filters, in words, over the log's own rows.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { SongRunAuditAnswer } from "@getpaseo/protocol/song-run-audit";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { botsAskLogResources } from "@/i18n/resources/bots-ask-log";
import AsyncStorage from "@/storage/legacy-key-storage";
import { settingsStyles } from "@/styles/settings";
import {
  answerApplies,
  describeAnswerFilters,
  modelChoiceId,
  type AskModelChoice,
} from "./ask-model";
import type { RunAuditClient } from "./use-run-audit";

/** The model last asked, remembered on this device. It is a view preference and grants nothing. */
export const ASK_MODEL_KEY = "amble-run-audit-ask-model-v1";

const DEFAULTS: Record<string, string> = botsAskLogResources.en;

function useAskText() {
  const { t } = useTranslation();
  return useCallback(
    (key: keyof typeof botsAskLogResources.en, values?: Record<string, unknown>) =>
      t(`botsAskLog.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values }),
    [t],
  );
}

type Models = { status: "loading" | "failed" } | { status: "ready"; models: AskModelChoice[] };

function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** A remembered model that is gone leaves the choice empty rather than picking another. */
function offered(models: readonly AskModelChoice[], wanted: string | null): string | null {
  return models.some((row) => modelChoiceId(row) === wanted) ? wanted : null;
}

function useAskModels(client: RunAuditClient, open: boolean) {
  const [models, setModels] = useState<Models>({ status: "loading" });
  const [choice, setChoice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setModels({ status: "loading" });
    void (async () => {
      try {
        const [result, saved] = await Promise.all([
          client.songRunAudit({ action: "ask_models" }),
          Promise.resolve(AsyncStorage.getItem(ASK_MODEL_KEY)).catch(() => null),
        ]);
        if (!current) return;
        if (result.type !== "models") {
          setModels({ status: "failed" });
          return;
        }
        setModels({ status: "ready", models: result.models });
        setChoice((chosen) => offered(result.models, chosen ?? saved));
      } catch {
        if (current) setModels({ status: "failed" });
      }
    })();
    return () => {
      current = false;
    };
  }, [client, open, attempt]);
  const choose = useCallback((id: string) => {
    setChoice(id);
    void Promise.resolve(AsyncStorage.setItem(ASK_MODEL_KEY, id)).catch(() => undefined);
  }, []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { models, choice, choose, retry };
}

function AskForm({
  client,
  onAnswer,
}: {
  client: RunAuditClient;
  onAnswer(answer: SongRunAuditAnswer): void;
}) {
  const tx = useAskText();
  const { models, choice, choose, retry } = useAskModels(client, true);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);
  const sending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const list = models.status === "ready" ? models.models : null;
  const picked = list?.find((row) => modelChoiceId(row) === choice) ?? null;
  const options = useMemo<SelectFieldOption<string>[]>(
    () =>
      (list ?? []).map((row) => ({
        id: modelChoiceId(row),
        value: modelChoiceId(row),
        label: row.label,
      })),
    [list],
  );
  const display = useMemo(() => (picked ? { label: picked.label } : null), [picked]);
  const ready = question.trim().length > 0 && picked !== null && !asking;

  const ask = useCallback(async () => {
    const text = question.trim();
    if (!text || !picked || sending.current) return;
    sending.current = true;
    setAsking(true);
    setFailed(false);
    try {
      const timeZone = deviceTimeZone();
      const result = await client.songRunAudit({
        action: "ask",
        question: text,
        provider: picked.provider,
        model: picked.model,
        ...(timeZone ? { timeZone } : {}),
      });
      if (!mounted.current) return;
      if (result.type !== "answer") setFailed(true);
      else onAnswer(result);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      sending.current = false;
      if (mounted.current) setAsking(false);
    }
  }, [client, onAnswer, picked, question]);

  if (models.status === "failed")
    return (
      <View style={styles.block}>
        <Text style={settingsStyles.rowError} accessibilityRole="alert">
          {tx("modelsFailed")}
        </Text>
        <Button variant="outline" size="sm" onPress={retry} testID="run-audit-ask-retry">
          {tx("open")}
        </Button>
      </View>
    );
  if (list && list.length === 0)
    return (
      <View style={styles.block}>
        <Text style={settingsStyles.rowHint} testID="run-audit-ask-no-models">
          {tx("noModels")}
        </Text>
      </View>
    );
  return (
    <View style={styles.form}>
      <Field label={tx("question")}>
        <FormTextInput
          size="sm"
          initialValue={question}
          onChangeText={setQuestion}
          onSubmitEditing={ask}
          maxLength={500}
          placeholder={tx("placeholder")}
          editable={!asking}
          accessibilityLabel={tx("question")}
          testID="run-audit-ask-question"
        />
      </Field>
      <SelectField
        label={tx("model")}
        size="sm"
        value={picked ? choice : null}
        selectedDisplay={display}
        options={options}
        onChange={choose}
        placeholder={tx("modelPlaceholder")}
        emptyText={tx("modelPlaceholder")}
        loading={models.status === "loading"}
        searchable
        disabled={asking}
        hint={tx("sends")}
        testID="run-audit-ask-model"
      />
      <View style={styles.start}>
        <Button size="sm" onPress={ask} disabled={!ready} testID="run-audit-ask-send">
          {asking ? tx("asking") : tx("ask")}
        </Button>
      </View>
      {failed ? (
        <Text style={settingsStyles.rowError} accessibilityRole="alert">
          {tx("failed")}
        </Text>
      ) : null}
    </View>
  );
}

/** What the rows show for the last question, and what the log cannot answer. */
function AnswerNote({ answer, onClear }: { answer: SongRunAuditAnswer; onClear(): void }) {
  const tx = useAskText();
  const { t } = useTranslation();
  const applies = answerApplies(answer);
  const filters = describeAnswerFilters(answer.filters, answer.botName)
    .map((part) =>
      tx(part.key, {
        name: part.name,
        kind: part.kindLabel ? t(part.kindLabel) : undefined,
        time: part.at === undefined ? undefined : new Date(part.at).toLocaleString(),
      }),
    )
    .join(" · ");
  const selection = filters ? tx("showing", { filters }) : tx("showingAll");
  return (
    <View style={styles.block} testID="run-audit-ask-answer">
      <Text style={settingsStyles.rowTitle} accessibilityRole="alert">
        {applies ? selection : tx("cannot")}
      </Text>
      {answer.answerable === "partly" ? (
        <Text style={settingsStyles.rowHint}>{tx("partly")}</Text>
      ) : null}
      {answer.unanswered ? (
        <Text selectable style={settingsStyles.rowHint}>
          {answer.unanswered}
        </Text>
      ) : null}
      <Button variant="outline" size="sm" onPress={onClear} testID="run-audit-ask-clear">
        {applies ? tx("clear") : tx("close")}
      </Button>
    </View>
  );
}

export function AskActivityLog({
  client,
  answer,
  onAnswer,
}: {
  client: RunAuditClient;
  answer: SongRunAuditAnswer | null;
  onAnswer(answer: SongRunAuditAnswer | null): void;
}) {
  const tx = useAskText();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const clear = useCallback(() => onAnswer(null), [onAnswer]);
  return (
    <>
      <SettingsRow label={tx("open")}>
        <Button variant="outline" size="sm" onPress={toggle} testID="run-audit-ask-toggle">
          {open ? tx("close") : tx("ask")}
        </Button>
      </SettingsRow>
      {open ? <AskForm client={client} onAnswer={onAnswer} /> : null}
      {answer ? <AnswerNote answer={answer} onClear={clear} /> : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[3],
  },
  block: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
  start: { alignItems: "flex-start" },
}));
