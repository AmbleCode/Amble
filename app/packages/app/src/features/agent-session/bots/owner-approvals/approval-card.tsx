import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type {
  BotOwnerApprovalAnswer,
  BotOwnerApprovalRow,
} from "@getpaseo/protocol/bot-owner-approvals";
import { Button } from "@/components/ui/button";
import { ApprovalAnswerGroup, type ApprovalAnswer } from "./answer-group";
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { approvalArrivalGuard, useApprovalArmed } from "@/features/safety/approval-arrival";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { requestBotsOwnerApprovals, supportsBotsOwnerApprovals } from "../host-capabilities";
import {
  OWNER_APPROVAL_ASK_AGAIN_MESSAGE,
  ownerApprovalNeedsPolling,
  resolveOwnerApprovalState,
  type OwnerApprovalIntent,
  type OwnerApprovalRequest,
} from "./approval-card-model";

const ThemedShield = withUnistyles(ShieldCheck);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
/** Requests live ten minutes; a slow poll keeps a visible card from going stale. */
const POLL_MS = 10_000;

const expiryFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/**
 * Every card on a long transcript reads the same list. One read is shared for a few seconds so opening a
 * chat with many old calls costs one request, not one per call.
 */
const SHARED_READ_MS = 3_000;
const sharedReads = new Map<
  string,
  { at: number; read: Promise<readonly BotOwnerApprovalRow[]> }
>();
function readApprovals(serverId: string): Promise<readonly BotOwnerApprovalRow[]> {
  const cached = sharedReads.get(serverId);
  if (cached && Date.now() - cached.at < SHARED_READ_MS) return cached.read;
  const read = requestBotsOwnerApprovals(serverId, { action: "list" }).then((result) => {
    for (const row of result.approvals) approvalArrivalGuard.noteKnown(`bot-approval:${row.id}`);
    return result.approvals;
  });
  sharedReads.set(serverId, { at: Date.now(), read });
  // A failed read must not be served again.
  read.catch(() => {
    if (sharedReads.get(serverId)?.read === read) sharedReads.delete(serverId);
  });
  return read;
}

function failureCode(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * ADR-0108: a change an agent prepared waits here for the owner, under the tool call that
 * prepared it. The card never decides by itself and never trusts the old tool result: its text,
 * buttons and state come from the host's current list of pending approvals.
 */
export function OwnerApprovalCard({
  serverId,
  agentId,
  request,
  intent,
  active = true,
}: {
  serverId: string;
  agentId: string;
  /** The exact request the tool result named, when it did. */
  request: OwnerApprovalRequest | null;
  /** What the call asked for, read from its input; finds the request when the result names none. */
  intent: OwnerApprovalIntent | null;
  /** Hidden rows stop polling; they still show the last known state. */
  active?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const [rows, setRows] = useState<readonly BotOwnerApprovalRow[] | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [decided, setDecided] = useState<"approved" | "declined" | null>(null);
  const [answerChoice, setAnswerChoice] = useState<BotOwnerApprovalAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<"idle" | "sending" | "sent">("idle");
  const [now, setNow] = useState(() => Date.now());
  const cardKey =
    request?.approvalId ?? `${intent?.targetBotId ?? ""}:${intent?.kinds?.join(",") ?? ""}`;
  const current = useRef({ serverId, cardKey });
  current.current = { serverId, cardKey };

  const refresh = useCallback(async () => {
    const asking = { serverId, cardKey };
    const stale = () =>
      current.current.serverId !== asking.serverId || current.current.cardKey !== asking.cardKey;
    try {
      const approvals = await readApprovals(serverId);
      // A late answer never lands on a different host or request.
      if (stale()) return;
      setRows(approvals);
      setReadFailed(false);
      setNow(Date.now());
    } catch {
      if (stale()) return;
      setReadFailed(true);
    }
  }, [serverId, cardKey]);

  const state = resolveOwnerApprovalState({ request, intent, rows, readFailed, decided, now });
  const pendingId = state.kind === "pending" ? state.row.id : null;
  const polling = active && ownerApprovalNeedsPolling(state);
  const armed = useApprovalArmed(pendingId ? `bot-approval:${pendingId}` : null, {
    surface: `owner-card:${serverId}:${cardKey}`,
  });

  useEffect(() => {
    if (!supportsBotsOwnerApprovals(serverId)) {
      setReadFailed(true);
      return;
    }
    void refresh();
  }, [serverId, refresh]);

  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [polling, refresh]);

  const decide = useCallback(
    async (decision: "approve" | "decline", answer?: BotOwnerApprovalAnswer) => {
      if (!pendingId || !armed) return;
      setBusy(true);
      setError(null);
      try {
        const result = await requestBotsOwnerApprovals(serverId, {
          action: "decide",
          approvalId: pendingId,
          decision,
          // Only a standing answer is new; a plain approve stays the request every host knows.
          ...(answer && answer !== "once" ? { answer } : {}),
        });
        sharedReads.delete(serverId);
        setRows(result.approvals);
        setAnswerChoice(answer ?? null);
        setDecided(result.outcome === "approved" ? "approved" : "declined");
        void dismissChatNotifications({ serverId, agentId });
      } catch (caught) {
        setError(failureCode(caught, "BOT_OWNER_APPROVAL_UNAVAILABLE"));
        // A stale or expired request is gone from the host; show what it says now.
        void refresh();
      } finally {
        setBusy(false);
      }
    },
    [serverId, agentId, pendingId, armed, refresh],
  );
  const approve = useCallback(() => void decide("approve", "once"), [decide]);
  const decline = useCallback(() => void decide("decline"), [decide]);
  const pick = useCallback(
    (choice: ApprovalAnswer) => {
      if (choice === "deny") void decide("decline");
      else void decide("approve", choice);
    },
    [decide],
  );

  const askAgain = useCallback(async () => {
    const client = getHostRuntimeStore().getClient(serverId);
    if (!client) {
      setError("BOT_CAPABILITY_UNAVAILABLE");
      return;
    }
    setAsked("sending");
    setError(null);
    try {
      await client.sendAgentMessage(agentId, OWNER_APPROVAL_ASK_AGAIN_MESSAGE, {
        messageId: crypto.randomUUID(),
        images: [],
        attachments: [],
      });
      setAsked("sent");
    } catch (caught) {
      setAsked("idle");
      setError(failureCode(caught, "BOT_ASK_AGAIN_FAILED"));
    }
  }, [serverId, agentId]);
  const ask = useCallback(() => void askAgain(), [askAgain]);

  if (state.kind === "none") return null;

  let title = t("Approval needed");
  let detail: string;
  if (state.kind === "pending") {
    title = state.row.summary;
    detail = `${t("Prepared by an agent. Approving applies it once.")} ${t("Expires")} ${expiryFormat.format(new Date(state.row.expiresAt))}`;
  } else if (state.kind === "checking") detail = t("Checking this request");
  else if (state.kind === "unavailable")
    detail = t("This request waits for you in Bots settings. It could not be shown here.");
  else if (state.kind === "approved")
    detail =
      answerChoice === "conversation"
        ? t("botsApprovalCard.state.allowedConversation")
        : answerChoice === "always"
          ? t("botsApprovalCard.state.allowedAlways")
          : t("botsActions.approved");
  else if (state.kind === "declined") detail = t("Declined");
  else if (state.kind === "expired") detail = t("This request expired before it was decided.");
  else detail = t("This request is no longer waiting for approval.");
  const offered = state.kind === "pending" ? (state.row.answers ?? []) : [];
  const kindLabel =
    state.kind === "pending" && state.row.actionKind && state.row.actionKind !== "other"
      ? t(`botsApprovalCard.kind.${state.row.actionKind}`)
      : null;

  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel={t("Approval request")}
      testID={`owner-approval-card-${pendingId ?? request?.approvalId ?? cardKey}`}
    >
      <View style={styles.leading}>
        <ThemedShield size={16} uniProps={mutedIconMapping} />
      </View>
      <View style={styles.stack}>
        <Text style={styles.eyebrow}>{t("Approval request")}</Text>
        <Text style={styles.title} numberOfLines={3}>
          {title}
        </Text>
        {kindLabel ? <Text style={styles.muted}>{kindLabel}</Text> : null}
        <Text
          style={styles.muted}
          testID="owner-approval-card-state"
          accessibilityLiveRegion="polite"
        >
          {detail}
        </Text>
        {state.kind === "pending" ? (
          <View style={styles.actions}>
            {offered.length > 0 ? (
              <ApprovalAnswerGroup
                choices={offered}
                busy={busy}
                held={!armed}
                onAnswer={pick}
                testIdPrefix="owner-approval-answer"
                hints={false}
                denyVariant="secondary"
              />
            ) : (
              <>
                <Button size="sm" disabled={busy || !armed} onPress={approve}>
                  {t("botsActions.approve")}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy || !armed} onPress={decline}>
                  {t("botsActions.decline")}
                </Button>
              </>
            )}
          </View>
        ) : null}
        {state.kind === "expired" ? (
          <View style={styles.actions}>
            <Button size="sm" variant="secondary" disabled={asked !== "idle"} onPress={ask}>
              {asked === "sent" ? t("Asked the agent") : t("Ask the agent again")}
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
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
}));
