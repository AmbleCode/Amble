// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// Conduit/Views/TurnFailureCard.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: ported from SwiftUI to React Native; Retry sends the message again through
// Amble's host client and Switch model opens Amble's model picker.
import * as Clipboard from "expo-clipboard";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Clock from "lucide-react-native/icons/clock";
import Copy from "lucide-react-native/icons/copy";
import Cpu from "lucide-react-native/icons/cpu";
import CreditCard from "lucide-react-native/icons/credit-card";
import FileX from "lucide-react-native/icons/file-x";
import Hourglass from "lucide-react-native/icons/hourglass";
import KeyRound from "lucide-react-native/icons/key-round";
import Play from "lucide-react-native/icons/play";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useActionRegistry } from "@/actions";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  diagnostics,
  findRetryTarget,
  formatResetTime,
  offersRetry,
  offersSwitchModel,
  timeUntil,
  type FailedReply,
  type FailedReplyKind,
  type RetryTarget,
} from "./model";

const ThemedCheck = withUnistyles(Check);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronUp = withUnistyles(ChevronUp);
const ThemedClock = withUnistyles(Clock);
const ThemedCopy = withUnistyles(Copy);
const ThemedCpu = withUnistyles(Cpu);
const ThemedCreditCard = withUnistyles(CreditCard);
const ThemedFileX = withUnistyles(FileX);
const ThemedHourglass = withUnistyles(Hourglass);
const ThemedKey = withUnistyles(KeyRound);
const ThemedRotate = withUnistyles(RotateCw);
const ThemedPlay = withUnistyles(Play);
const ThemedTriangle = withUnistyles(TriangleAlert);

const SYMBOLS: Record<FailedReplyKind, typeof ThemedTriangle> = {
  limit: ThemedHourglass,
  busy: ThemedHourglass,
  budget: ThemedCreditCard,
  outage: ThemedTriangle,
  rejected: ThemedTriangle,
  too_long: ThemedFileX,
  no_model: ThemedCpu,
  auth: ThemedKey,
  generic: ThemedTriangle,
};

const warningColor = (theme: Theme) => ({ color: theme.colors.statusWarning });
const errorColor = (theme: Theme) => ({ color: theme.colors.statusDanger });
const textColor = (theme: Theme) => ({ color: theme.colors.foreground });
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

// Amber for a wait that ends on its own, red for the rest.
const WAITS = new Set<FailedReplyKind>(["limit", "busy", "budget"]);

/** The reset time while it is still ahead, ticking until the line goes away. */
function useUpcomingReset(resetsAt: number | null): number | null {
  const [, tick] = useState(0);
  const upcoming = resetsAt !== null && resetsAt > Date.now() ? resetsAt : null;
  useEffect(() => {
    if (upcoming === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, [upcoming]);
  return upcoming;
}

function useSwitchModel(): () => void {
  const actions = useActionRegistry();
  return useCallback(() => {
    // The picker's action belongs to the focused message box.
    actions.dispatch("paseo/message-input.focus");
    setTimeout(() => {
      actions.dispatch("paseo/message-input.model-toggle");
    }, 120);
  }, [actions]);
}

interface ChatTarget {
  serverId: string | null | undefined;
  agentId: string;
  itemId: string;
  readOnly: boolean;
}

function useRetry(chat: ChatTarget, kind: FailedReplyKind) {
  const { t } = useTranslation();
  const { serverId, agentId, itemId, readOnly } = chat;
  const client = useHostRuntimeClient(serverId ?? "");
  const tail = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.agentStreamTail.get(agentId) : undefined,
  );
  const head = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.agentStreamHead.get(agentId) : undefined,
  );
  const running = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.agents.get(agentId)?.status === "running" : false,
  );
  const [sending, setSending] = useState(false);
  const target = useMemo<RetryTarget | null>(
    () =>
      readOnly || !offersRetry(kind)
        ? null
        : findRetryTarget([...(tail ?? []), ...(head ?? [])], itemId),
    [readOnly, kind, tail, head, itemId],
  );
  const retry = useCallback(async () => {
    if (!client || !target) return;
    if (
      target.ranTools &&
      !(await confirmDialog({
        title: t("failedReply.confirmRetry.title"),
        message: t("failedReply.confirmRetry.message"),
        confirmLabel: t("failedReply.retryAction"),
        cancelLabel: t("failedReply.confirmRetry.cancel"),
      }))
    )
      return;
    setSending(true);
    try {
      await client.sendAgentMessage(agentId, target.message.text, {
        messageId: crypto.randomUUID(),
        images: [],
        attachments: target.message.attachments ?? [],
      });
    } finally {
      setSending(false);
    }
  }, [client, target, agentId, t]);
  const press = useCallback(() => {
    void retry().catch((error: unknown) => console.error("[failed-reply] Retry failed", error));
  }, [retry]);
  // A reply cut off after steps ran can carry on instead of running them again.
  const carryOn = useCallback(async () => {
    if (!client) return;
    setSending(true);
    try {
      await client.sendAgentMessage(agentId, t("failedReply.continueMessage"), {
        messageId: crypto.randomUUID(),
        images: [],
        attachments: [],
      });
    } finally {
      setSending(false);
    }
  }, [client, agentId, t]);
  const pressContinue = useCallback(() => {
    void carryOn().catch((error: unknown) =>
      console.error("[failed-reply] Continue failed", error),
    );
  }, [carryOn]);
  return {
    shown: target !== null,
    canContinue: target?.ranTools === true,
    disabled: !client || running || sending,
    press,
    pressContinue,
  };
}

const retryIcon = <ThemedRotate size={14} uniProps={textColor} />;
const continueIcon = <ThemedPlay size={14} uniProps={textColor} />;
const switchIcon = <ThemedCpu size={14} uniProps={textColor} />;
const copyIcon = <ThemedCopy size={14} uniProps={mutedColor} />;
const copiedIcon = <ThemedCheck size={14} uniProps={mutedColor} />;
const chevronDown = <ThemedChevronDown size={14} uniProps={mutedColor} />;
const chevronUp = <ThemedChevronUp size={14} uniProps={mutedColor} />;
const expanded = { expanded: true };
const collapsed = { expanded: false };

function Details({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    void Clipboard.setStringAsync(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  }, [text]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <View style={styles.details}>
      <Text style={styles.detailText} selectable testID="failed-reply-details">
        {text}
      </Text>
      <Button
        variant="ghost"
        size="sm"
        style={styles.start}
        onPress={copy}
        leftIcon={copied ? copiedIcon : copyIcon}
        testID="failed-reply-copy"
      >
        {copied ? t("failedReply.copied") : t("failedReply.copy")}
      </Button>
    </View>
  );
}

function useResetLine(failure: FailedReply): string | null {
  const { t, i18n } = useTranslation();
  const resetsAt = useUpcomingReset(failure.resetsAt);
  if (resetsAt === null) return null;
  const now = Date.now();
  const left = timeUntil(resetsAt, now);
  const wait =
    left.hours > 0 ? t("failedReply.inHoursMinutes", left) : t("failedReply.inMinutes", left);
  return `${t("failedReply.resetsAt", { time: formatResetTime(resetsAt, now, i18n.language) })} · ${wait}`;
}

export function FailedReplyCard({ failure, ...chat }: { failure: FailedReply } & ChatTarget) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const { kind } = failure;
  const retry = useRetry(chat, kind);
  const reset = useResetLine(failure);
  const switchModel = useSwitchModel();
  const warning = WAITS.has(kind);
  const KindSymbol = SYMBOLS[kind];

  return (
    <View style={styles.frame} testID="failed-reply-card">
      <View style={[styles.tint, warning ? styles.tintWarning : styles.tintError]} />
      <View style={[styles.border, warning ? styles.borderWarning : styles.borderError]} />
      <View style={styles.heading}>
        <KindSymbol size={16} uniProps={warning ? warningColor : errorColor} />
        <Text style={styles.title} accessibilityRole="header" testID="failed-reply-title">
          {t(`failedReply.kind.${kind}.title`)}
        </Text>
      </View>
      <Text style={styles.body} selectable testID="failed-reply-hint">
        {t(`failedReply.kind.${kind}.body`)}
      </Text>
      {reset ? (
        <View style={styles.reset}>
          <ThemedClock size={13} uniProps={mutedColor} />
          <Text style={styles.resetText} testID="failed-reply-reset">
            {reset}
          </Text>
        </View>
      ) : null}
      <View style={styles.actions}>
        {retry.canContinue ? (
          <Button
            variant="outline"
            size="sm"
            onPress={retry.pressContinue}
            disabled={retry.disabled}
            leftIcon={continueIcon}
            testID="failed-reply-continue"
          >
            {t("failedReply.continueAction")}
          </Button>
        ) : null}
        {retry.shown ? (
          <Button
            variant="outline"
            size="sm"
            onPress={retry.press}
            disabled={retry.disabled}
            leftIcon={retryIcon}
            testID="failed-reply-retry"
          >
            {t("failedReply.retryAction")}
          </Button>
        ) : null}
        {offersSwitchModel(kind) && !chat.readOnly ? (
          <Button
            variant="outline"
            size="sm"
            onPress={switchModel}
            leftIcon={switchIcon}
            testID="failed-reply-switch-model"
          >
            {t("failedReply.switchModel")}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          style={styles.detailsButton}
          onPress={toggle}
          trailing={open ? chevronUp : chevronDown}
          accessibilityState={open ? expanded : collapsed}
          aria-expanded={open}
          testID="failed-reply-details-toggle"
        >
          {t("failedReply.details")}
        </Button>
      </View>
      {open ? <Details text={diagnostics(failure)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: {
    alignSelf: "stretch",
    gap: 10,
    padding: theme.spacing[3],
    marginVertical: theme.spacing[2],
  },
  // Hermes' card: the tint at 8% behind, and at 25% for the hairline.
  tint: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    opacity: 0.08,
    pointerEvents: "none",
  },
  tintWarning: { backgroundColor: theme.colors.statusWarning },
  tintError: { backgroundColor: theme.colors.statusDanger },
  border: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    borderWidth: 1,
    opacity: 0.25,
    pointerEvents: "none",
  },
  borderWarning: { borderColor: theme.colors.statusWarning },
  borderError: { borderColor: theme.colors.statusDanger },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  reset: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  resetText: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  // Retry, Switch model and Details share a line when they fit, and wrap when they do not.
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  detailsButton: { marginLeft: "auto" },
  start: { alignSelf: "flex-start" },
  details: {
    gap: 6,
    padding: theme.spacing[2],
    borderRadius: 8,
    backgroundColor: theme.colors.surface2,
  },
  detailText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
}));
