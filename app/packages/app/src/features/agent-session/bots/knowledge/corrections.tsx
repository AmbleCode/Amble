// Rules suggested from the owner's corrections, at the top of the Bot's Skills sheet: what waits,
// the owner's own words behind it, the rules in use, and the one switch. The computer decides
// every request; this only shows and asks.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Trash2 from "lucide-react-native/icons/trash";
import type {
  BotCorrectionRule,
  BotCorrectionsRequest,
  BotCorrectionsResult,
} from "@getpaseo/protocol/bot-corrections";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { useFetchQueries } from "@/data/query";
import { IconButton } from "../kit/components/icon-button";
import { useCorrectionsText } from "./corrections-strings";
import { styles } from "./styles";

export interface BotCorrectionsPort {
  /** Computers that hold this Bot's chats, can keep rules, and that this person owns. */
  serverIds: readonly string[];
  request(serverId: string, request: BotCorrectionsRequest): Promise<BotCorrectionsResult>;
}

const keyOf = (serverId: string, dotId: string) => ["bot-corrections", serverId, dotId];

interface Waiting {
  serverId: string;
  item: BotCorrectionRule;
}

function useBotCorrections(dotId: string, port: BotCorrectionsPort, active: boolean) {
  const results = useFetchQueries<BotCorrectionsResult>(
    port.serverIds.map((serverId) => ({
      queryKey: keyOf(serverId, dotId),
      queryFn: () => port.request(serverId, { action: "get", dotId }),
      enabled: active,
      staleTimeMs: 0,
      dataShape: "value",
    })),
  );
  const read = results.flatMap((result, index) =>
    result.data ? [{ serverId: port.serverIds[index]!, data: result.data }] : [],
  );
  return {
    read,
    suggestions: read.flatMap(({ serverId, data }) =>
      data.suggestions.map((item): Waiting => ({ serverId, item })),
    ),
    rules: read.flatMap(({ serverId, data }) =>
      data.rules.map((item): Waiting => ({ serverId, item })),
    ),
  };
}

/** How many suggestions wait, for the badge on the Bot's Skills row. */
export function useWaitingRuleCount(dotId: string, port: BotCorrectionsPort): number {
  return useBotCorrections(dotId, port, true).suggestions.length;
}

export function BotCorrectionsSection({
  dotId,
  port,
  active,
}: {
  dotId: string;
  port: BotCorrectionsPort;
  active: boolean;
}) {
  const c = useCorrectionsText();
  const client = useQueryClient();
  const { read, suggestions, rules } = useBotCorrections(dotId, port, active);
  const change = useMutation({
    mutationFn: async (calls: { serverId: string; request: BotCorrectionsRequest }[]) => {
      for (const { serverId, request } of calls) await port.request(serverId, request);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["bot-corrections"] }),
  });
  const { mutate, isPending } = change;
  const send = useCallback(
    (serverId: string, request: BotCorrectionsRequest) => mutate([{ serverId, request }]),
    [mutate],
  );
  const toggle = useCallback(
    (enabled: boolean) =>
      mutate(
        port.serverIds.map((serverId) => ({
          serverId,
          request: { action: "set" as const, dotId, enabled },
        })),
      ),
    [mutate, port.serverIds, dotId],
  );
  // Nothing to offer: no computer of this Bot can keep rules.
  if (!read.length) return null;
  const enabled = read.every(({ data }) => data.enabled);
  const problem = read.find(({ data }) => data.problem)?.data.problem;
  return (
    <View style={styles.section} testID="bot-corrections">
      {suggestions.length > 0 && (
        <>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={styles.text}>
              {c("rulesTitle")}
            </Text>
            <StatusBadge label={String(suggestions.length)} variant="warning" />
          </View>
          {suggestions.map(({ serverId, item }) => (
            <Suggestion
              key={item.id}
              serverId={serverId}
              item={item}
              disabled={isPending}
              send={send}
            />
          ))}
        </>
      )}
      {rules.length > 0 && (
        <>
          <Text accessibilityRole="header" style={styles.text}>
            {c("rulesActive")}
          </Text>
          {rules.map(({ serverId, item }) => (
            <ActiveRule
              key={item.id}
              serverId={serverId}
              item={item}
              disabled={isPending}
              send={send}
            />
          ))}
        </>
      )}
      <View style={styles.record}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{c("rulesSwitch")}</Text>
          <Switch
            value={enabled}
            onValueChange={toggle}
            disabled={isPending}
            accessibilityLabel={c("rulesSwitch")}
            testID="bot-corrections-switch"
          />
        </View>
        <Text style={styles.muted}>{c("rulesSwitchHint")}</Text>
        {enabled && !suggestions.length && <Text style={styles.muted}>{c("rulesEmpty")}</Text>}
        {!!problem && (
          <Text style={styles.error} accessibilityRole="alert">
            {c(problem === "model" ? "rulesProblemModel" : "rulesProblemFailed")}
          </Text>
        )}
        {change.error && (
          <Text style={styles.error} accessibilityRole="alert">
            {c("rulesFailed", { code: errorCode(change.error) })}
          </Text>
        )}
      </View>
    </View>
  );
}

function errorCode(error: unknown): string {
  const found = error instanceof Error ? /BOT_[A-Z_]+/u.exec(error.message)?.[0] : undefined;
  return found ?? "BOT_CORRECTIONS_UNAVAILABLE";
}

interface RuleProps {
  serverId: string;
  item: BotCorrectionRule;
  disabled: boolean;
  send(serverId: string, request: BotCorrectionsRequest): void;
}

function Suggestion({ serverId, item, disabled, send }: RuleProps) {
  const c = useCorrectionsText();
  const [draft, setDraft] = useState<string | null>(null);
  const edit = useCallback(
    () => setDraft((value) => (value === null ? item.rule : null)),
    [item.rule],
  );
  const approve = useCallback(() => {
    const rule = draft?.trim();
    send(serverId, {
      action: "approve",
      id: item.id,
      expectedRevision: item.revision,
      ...(rule && rule !== item.rule ? { rule } : {}),
    });
  }, [draft, send, serverId, item]);
  const dismiss = useCallback(
    () => send(serverId, { action: "dismiss", id: item.id }),
    [send, serverId, item.id],
  );
  return (
    <View style={styles.record} testID="bot-correction-suggestion">
      {draft === null ? (
        <Text selectable style={styles.text}>
          {item.rule}
        </Text>
      ) : (
        <FormTextInput
          accessibilityLabel={c("rulesEditLabel")}
          initialValue={draft}
          onChangeText={setDraft}
          maxLength={300}
          multiline
          testID="bot-correction-edit"
        />
      )}
      <Text style={styles.muted}>{c("rulesEvidence")}</Text>
      {item.evidence.map((row) => (
        <Text key={`${row.at}:${row.quote}`} selectable style={styles.muted}>
          {`“${row.quote}” · ${new Date(row.at).toLocaleDateString()}`}
        </Text>
      ))}
      <View style={styles.row}>
        <Button
          size="sm"
          disabled={disabled || draft?.trim() === ""}
          onPress={approve}
          testID="bot-correction-approve"
        >
          {c("rulesApprove")}
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} onPress={edit}>
          {c("rulesEdit")}
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onPress={dismiss}>
          {c("rulesDismiss")}
        </Button>
      </View>
    </View>
  );
}

function ActiveRule({ serverId, item, disabled, send }: RuleProps) {
  const c = useCorrectionsText();
  const remove = useCallback(
    () => send(serverId, { action: "remove", id: item.id }),
    [send, serverId, item.id],
  );
  const label = useMemo(() => `${c("rulesRemove")}: ${item.rule}`, [c, item.rule]);
  return (
    <View style={styles.record} testID="bot-correction-rule">
      <View style={styles.headerRow}>
        <Text selectable style={styles.title}>
          {item.rule}
        </Text>
        <IconButton icon={Trash2} label={label} onPress={remove} disabled={disabled} />
      </View>
    </View>
  );
}
