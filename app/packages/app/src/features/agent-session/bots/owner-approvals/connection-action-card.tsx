import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type {
  BotConnectionAction,
  BotConnectionsRequest,
  BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import { Button } from "@/components/ui/button";
import { actionDetails } from "./action-details";
import { ApprovalAnswerGroup } from "./answer-group";
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { approvalArrivalGuard, useApprovalArmed } from "@/features/safety/approval-arrival";
import type { Theme } from "@/styles/theme";
import { requestBotsConnections } from "../host-capabilities";
import {
  CONNECTION_ASK_AGAIN_MESSAGE,
  connectionCardNeedsPolling,
  previewArguments,
  resolveConnectionCardState,
  type ConnectionAnswer,
  type ConnectionCardState,
  type HeldConnectionAction,
} from "./connection-action-card-model";
import { connectionWhyKey } from "./why-asked";

const ThemedShield = withUnistyles(ShieldCheck);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
/** Held actions live an hour; a slow poll keeps a visible card from going stale. */
const POLL_MS = 10_000;
const expiryFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

export interface ConnectionCardPorts {
  request(serverId: string, request: BotConnectionsRequest): Promise<BotConnectionsResult>;
  askAgain(serverId: string, agentId: string, message: string): Promise<void>;
  now(): number;
}

const defaultPorts: ConnectionCardPorts = {
  request: requestBotsConnections,
  askAgain: async (serverId, agentId, message) => {
    // Loaded on use so a card that is only drawn never pulls the runtime in with it.
    const { getHostRuntimeStore } = await import("@/runtime/host-runtime");
    const client = getHostRuntimeStore().getClient(serverId);
    if (!client) throw new Error("BOT_CAPABILITY_UNAVAILABLE");
    await client.sendAgentMessage(agentId, message, {
      messageId: crypto.randomUUID(),
      images: [],
      attachments: [],
    });
  },
  now: Date.now,
};

/** A card that has just appeared under the finger does not take an answer yet. */
function useCardArmed(pending: boolean, actionId: string, key: string): boolean {
  return useApprovalArmed(pending ? `bot-action:${actionId}` : null, {
    surface: `connection-card:${key}`,
  });
}

function failureCode(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

const ANSWER_DONE = {
  once: "botsApprovalCard.state.allowedOnce",
  conversation: "botsApprovalCard.state.allowedConversation",
  always: "botsApprovalCard.state.allowedAlways",
} as const;
const OUTCOME_TEXT = {
  done: "botsApprovalCard.state.done",
  unknown: "botsApprovalCard.state.unknown",
  failed: "botsApprovalCard.state.notDone",
} as const;

/** The one line under the card's title that says where the request stands. */
function describeState(state: ConnectionCardState, t: Translate): string {
  switch (state.kind) {
    case "checking":
      return t("botsApprovalCard.state.checking");
    case "offline":
      return t("botsApprovalCard.state.offline");
    case "failed":
      return t("botsApprovalCard.state.failed", { code: state.code });
    case "pending":
      return t("botsApprovalCard.expires", {
        time: expiryFormat.format(new Date(state.action.expiresAt)),
      });
    case "allowed":
      return `${t(ANSWER_DONE[state.answer])}. ${t(OUTCOME_TEXT[state.outcome])}`;
    case "denied":
      return t("botsApprovalCard.state.denied");
    case "expired":
      return t("botsApprovalCard.state.expired");
    case "settled":
      return state.outcome === "unknown"
        ? `${t("botsApprovalCard.state.settled")} ${t("botsApprovalCard.state.unknown")}`
        : t("botsApprovalCard.state.settled");
  }
}

/** The command, recipients, subject and text, then the exact arguments the Owner is allowing. */
function ActionArguments({ args }: { args: Record<string, unknown> }): ReactElement {
  const { t } = useTranslation();
  const details = useMemo(() => actionDetails(args), [args]);
  const preview = useMemo(() => previewArguments(args), [args]);
  return (
    <>
      {details.command || details.lines.length || details.message ? (
        <View style={styles.details} testID="connection-action-card-rows">
          {details.lines.map((line) => (
            <View key={line.label} style={styles.line}>
              <Text style={styles.lineLabel}>{line.label}</Text>
              <Text selectable style={styles.lineValue}>
                {line.value}
              </Text>
            </View>
          ))}
          {details.command ? (
            <>
              <Text style={styles.muted}>{t("botsApprovalCard.command")}</Text>
              <Text selectable style={styles.code}>
                {details.command}
              </Text>
            </>
          ) : null}
          {details.message ? (
            <ScrollView style={styles.codeScroll} nestedScrollEnabled>
              <Text selectable style={styles.lineValue}>
                {details.message}
              </Text>
            </ScrollView>
          ) : null}
        </View>
      ) : null}
      <View style={styles.details}>
        <Text style={styles.muted}>{t("botsApprovalCard.details")}</Text>
        <ScrollView style={styles.codeScroll} nestedScrollEnabled>
          <Text selectable style={styles.code}>
            {preview}
          </Text>
        </ScrollView>
      </View>
    </>
  );
}

/**
 * A connection action the Bot prepared and the host is holding for the Owner, drawn under the tool
 * call that prepared it. The approval card offers Allow once, Allow for this
 * conversation, Always allow here, Deny. The card holds no authority. Its text, buttons and state
 * come from the host's current record; the host rechecks the Owner, the digest, the kind and every
 * revision before it runs anything or keeps a standing answer. Owner-only chrome: never drawn in a
 * read-only or hidden transcript.
 */
export function ConnectionActionCard({
  serverId,
  agentId,
  held,
  active = true,
  ports = defaultPorts,
}: {
  serverId: string;
  agentId: string;
  held: HeldConnectionAction;
  /** Hidden rows stop polling; they still show the last known state. */
  active?: boolean;
  ports?: ConnectionCardPorts;
}): ReactElement {
  const { t } = useTranslation();
  const [action, setAction] = useState<BotConnectionAction | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [decided, setDecided] = useState<{
    answer: ConnectionAnswer | "deny";
    action: BotConnectionAction | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<"idle" | "sending" | "sent">("idle");
  const [now, setNow] = useState(() => ports.now());
  const key = `${serverId}:${held.actionId}`;
  const current = useRef(key);
  current.current = key;

  const refresh = useCallback(async () => {
    const asking = key;
    try {
      const result = await ports.request(serverId, {
        action: "read_action",
        target: held.target,
        actionId: held.actionId,
      });
      // A late answer never lands on a different host or request.
      if (current.current !== asking) return;
      if (result.type !== "action") throw new Error("BOT_CONNECTIONS_UNKNOWN");
      approvalArrivalGuard.noteKnown(`bot-action:${held.actionId}`);
      setAction(result.action);
      setReadError(null);
      setNow(ports.now());
    } catch (caught) {
      if (current.current !== asking) return;
      setReadError(failureCode(caught, "BOT_CONNECTIONS_UNAVAILABLE"));
    }
  }, [ports, serverId, held.target, held.actionId, key]);

  const state = resolveConnectionCardState({
    action,
    readError,
    decided,
    now,
  });
  const polling = active && connectionCardNeedsPolling(state);
  const armed = useCardArmed(state.kind === "pending", held.actionId, key);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [polling, refresh]);

  const answerNow = useCallback(
    async (choice: ConnectionAnswer | "deny") => {
      if (state.kind !== "pending") return;
      setBusy(true);
      setError(null);
      try {
        const result = await ports.request(serverId, {
          action: "decide_action",
          target: held.target,
          actionId: held.actionId,
          expectedDigest: state.action.digest,
          decision: choice === "deny" ? "decline" : "approve",
          // A plain approve stays the request every host understands; only a standing answer is new.
          ...(choice === "conversation" || choice === "always" ? { answer: choice } : {}),
        });
        if (current.current !== key) return;
        setDecided({ answer: choice, action: result.type === "action" ? result.action : null });
        void dismissChatNotifications({ serverId, agentId });
      } catch (caught) {
        if (current.current !== key) return;
        setError(failureCode(caught, "BOT_CONNECTIONS_UNAVAILABLE"));
        // A stale or expired record is gone or changed on the host; show what it says now.
        void refresh();
      } finally {
        setBusy(false);
      }
    },
    [state, ports, serverId, agentId, held.target, held.actionId, key, refresh],
  );

  const answer = useCallback(
    (choice: ConnectionAnswer | "deny") => void answerNow(choice),
    [answerNow],
  );
  const askAgainNow = useCallback(async () => {
    setAsked("sending");
    setError(null);
    try {
      await ports.askAgain(serverId, agentId, CONNECTION_ASK_AGAIN_MESSAGE);
      setAsked("sent");
    } catch (caught) {
      setAsked("idle");
      setError(failureCode(caught, "BOT_ASK_AGAIN_FAILED"));
    }
  }, [ports, serverId, agentId]);
  const askAgain = useCallback(() => void askAgainNow(), [askAgainNow]);

  const shown = state.kind === "pending" ? state.action : action;
  const kindLabel =
    shown?.kind && shown.kind !== "other" ? t(`botsApprovalCard.kind.${shown.kind}`) : null;
  // While it waits, say why it asks; afterwards, what kind of action it was.
  const reason = state.kind === "pending" ? t(connectionWhyKey(state.action.kind)) : kindLabel;
  const tool = shown?.toolName ?? "";
  const server = shown?.serverName ?? "";

  const detail = describeState(state, t);

  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel={t("botsApprovalCard.eyebrow")}
      testID={`connection-action-card-${held.actionId}`}
    >
      <View style={styles.leading}>
        <ThemedShield size={16} uniProps={mutedIconMapping} />
      </View>
      <View style={styles.stack}>
        <Text style={styles.eyebrow}>{t("botsApprovalCard.eyebrow")}</Text>
        {shown ? (
          <Text style={styles.title} numberOfLines={3}>
            {t("botsApprovalCard.title", { tool, server })}
          </Text>
        ) : null}
        {reason ? (
          <Text style={styles.kind} testID="connection-action-card-kind">
            {reason}
          </Text>
        ) : null}
        {state.kind === "pending" ? <ActionArguments args={state.action.arguments} /> : null}
        <Text
          style={styles.muted}
          testID="connection-action-card-state"
          accessibilityLiveRegion="polite"
        >
          {detail}
        </Text>
        {state.kind === "pending" ? (
          <ApprovalAnswerGroup
            choices={state.answers}
            busy={busy}
            held={!armed}
            onAnswer={answer}
            testIdPrefix="connection-action-answer"
            hints
          />
        ) : null}
        {state.kind === "expired" ? (
          <View style={styles.actions}>
            <Button size="sm" variant="secondary" disabled={asked !== "idle"} onPress={askAgain}>
              {asked === "sent" ? t("botsApprovalCard.askedAgain") : t("botsApprovalCard.askAgain")}
            </Button>
          </View>
        ) : null}
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    marginTop: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  leading: { paddingTop: theme.spacing[1] },
  stack: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  eyebrow: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  kind: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  details: { gap: theme.spacing[1], paddingVertical: theme.spacing[1] },
  codeScroll: { maxHeight: 180 },
  line: { flexDirection: "row", gap: theme.spacing[2] },
  lineLabel: { width: 88, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  lineValue: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  code: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: "monospace",
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
}));
