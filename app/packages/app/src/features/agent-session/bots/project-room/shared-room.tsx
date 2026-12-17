import { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { RoomMemberStatus } from "@getpaseo/protocol/bot-room";
import type {
  RoomTranscriptEntry,
  RoomTranscriptMember,
} from "@getpaseo/protocol/bot-room-transcript";
import { Composer } from "@/composer";
import { ComposerDock } from "@/composer/dock";
import { ComposerPurposeProvider } from "@/composer/purpose";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import type { ComposerTextSource } from "@/composer/text-source";
import type { MessagePayload, TextReplacement } from "@/composer/types";
import type { UserComposerAttachment } from "@/attachments/types";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { BotsProject } from "../model";
import { RoomEntryCard } from "./room-entry";
import { tx } from "./transcript-access";
import { dedupeRoomEntries, latestRoomTurn, statusFor, type RoomFailure } from "./transcript-model";
import { useRoomShared, type RoomSharedClient, type RoomSharedModel } from "./use-room-shared";

const FAILURE_KEYS: Record<RoomFailure, string> = {
  unavailable: "unavailable",
  denied: "denied",
  notFound: "notFound",
  error: "loadError",
  limit: "limitError",
};

const STATUS_KEYS: Record<RoomMemberStatus, string> = {
  answered: "statusAnswered",
  passed: "statusPassed",
  working: "statusWorking",
  idle: "statusIdle",
  unavailable: "statusUnavailable",
  failed: "statusFailed",
};

const STATUS_VARIANTS: Record<RoomMemberStatus, StatusBadgeVariant> = {
  answered: "success",
  passed: "warning",
  working: "warning",
  idle: "muted",
  unavailable: "muted",
  failed: "error",
};

function statusText(t: ReturnType<typeof useTranslation>["t"], status: RoomMemberStatus): string {
  return tx(t, STATUS_KEYS[status]);
}

function failureText(t: ReturnType<typeof useTranslation>["t"], failure: RoomFailure): string {
  return tx(t, FAILURE_KEYS[failure]);
}

/**
 * The shared room's composer is the normal chat composer, mounted over the room's own draft. It
 * sends only text to the host's room RPC; attachments wait until room messages carry them.
 */
export function BotsRoomComposer({
  serverId,
  projectId,
  active,
  sending,
  error,
  onSend,
}: {
  serverId: string;
  projectId: string;
  active: boolean;
  sending: boolean;
  error: string | null;
  onSend(text: string): Promise<RoomFailure | null>;
}) {
  const { t } = useTranslation();
  const textRef = useRef("");
  const revision = useRef(0);
  const listeners = useRef(new Set<() => void>());
  const emit = useCallback(() => {
    for (const listener of listeners.current) listener();
  }, []);
  const [replacement, setReplacement] = useState<TextReplacement>(() => ({
    kind: "initial",
    key: `room:${projectId}:0`,
    text: "",
  }));
  const [attachments, setAttachments] = useState<UserComposerAttachment[]>([]);
  const textSource = useMemo<ComposerTextSource>(
    () => ({
      getSnapshot: () => textRef.current,
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
      consumeSubmitted: () => {
        textRef.current = "";
        revision.current += 1;
        emit();
      },
    }),
    [emit],
  );
  const setText = useCallback(
    (text: string) => {
      textRef.current = text;
      revision.current += 1;
      emit();
    },
    [emit],
  );
  const clearDraft = useCallback(
    (_lifecycle: "sent" | "abandoned") => {
      textRef.current = "";
      revision.current += 1;
      setAttachments([]);
      emit();
    },
    [emit],
  );
  const getRevision = useCallback(() => revision.current, []);
  const changeAttachments = useCallback(
    (
      updater:
        | UserComposerAttachment[]
        | ((prev: UserComposerAttachment[]) => UserComposerAttachment[]),
    ) => {
      setAttachments(updater);
    },
    [],
  );
  const submit = useCallback(
    async (payload: MessagePayload) => {
      if (payload.attachments.length > 0) throw new Error(tx(t, "attachmentsUnsupported"));
      const failure = await onSend(payload.text);
      if (failure) throw new Error(failureText(t, failure));
    },
    [onSend, t],
  );
  const sessionKey = `room:${projectId}`;
  return (
    <ComposerPurposeProvider purpose="assistant">
      <WorkspaceComposerEditingSessionsProvider workspaceKey={sessionKey} tabIds={[sessionKey]}>
        <ComposerEditingScope tabId={sessionKey} targetKey={sessionKey}>
          <ComposerDock embedded>
            {null}
            <Composer
              agentId={sessionKey}
              serverId={serverId}
              isPaneFocused={active}
              onSubmitMessage={submit}
              submitButtonAccessibilityLabel={tx(t, "send")}
              submitButtonTestID="bot-shared-send"
              submitIcon="arrow"
              isSubmitLoading={sending}
              submitBehavior="clear"
              blurOnSubmit={true}
              textSource={textSource}
              onChangeText={setText}
              textReplacement={replacement}
              attachments={attachments}
              onChangeAttachments={changeAttachments}
              cwd=""
              getDraftRevision={getRevision}
              clearDraft={clearDraft}
              placeholder={tx(t, "placeholder")}
              error={error}
              onMessageSent={() => {
                setReplacement({
                  kind: "replace",
                  key: `room:${projectId}:${revision.current}`,
                  text: "",
                });
              }}
            />
          </ComposerDock>
        </ComposerEditingScope>
      </WorkspaceComposerEditingSessionsProvider>
    </ComposerPurposeProvider>
  );
}

function MemberStrip({
  model,
  t,
}: {
  model: RoomSharedModel;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  if (model.members.length === 0) return null;
  return (
    <View style={styles.members} testID="bot-shared-members" accessibilityRole="list">
      {model.members.map((member) => {
        const status = statusFor(model.statuses, member.botId);
        return (
          <View
            key={member.botId}
            style={styles.member}
            testID={`bot-shared-member-${member.botId}`}
          >
            <Text style={styles.memberName} numberOfLines={1}>
              {member.name}
            </Text>
            <View testID={`bot-shared-status-${member.botId}`}>
              <StatusBadge
                label={statusText(t, status)}
                variant={STATUS_VARIANTS[status]}
                size="xs"
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function AnswerColumn({
  member,
  status,
  reply,
  t,
}: {
  member: RoomTranscriptMember;
  status: RoomMemberStatus;
  reply: RoomTranscriptEntry | undefined;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const body = reply
    ? reply.text
    : status === "working"
      ? tx(t, "statusWorking")
      : status === "unavailable"
        ? tx(t, "statusUnavailable")
        : statusText(t, status);
  return (
    <View style={styles.answer} testID={`bot-shared-answer-${member.botId}`}>
      <View style={styles.answerHeader}>
        <Text style={styles.answerName} numberOfLines={1}>
          {member.name}
        </Text>
        <StatusBadge label={statusText(t, status)} variant={STATUS_VARIANTS[status]} size="xs" />
      </View>
      <Text selectable style={styles.answerBody}>
        {body}
      </Text>
      {reply?.truncated ? (
        <Text style={styles.hint}>{tx(t, "shortened", { bot: member.name })}</Text>
      ) : null}
    </View>
  );
}

function Failure({
  model,
  t,
}: {
  model: RoomSharedModel;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  if (
    model.phase !== "unavailable" &&
    model.phase !== "denied" &&
    model.phase !== "notFound" &&
    model.phase !== "error"
  )
    return null;
  return (
    <View style={styles.failure}>
      <Text style={styles.error} accessibilityRole="alert">
        {failureText(t, model.phase)}
      </Text>
      {model.phase === "error" || model.phase === "unavailable" ? (
        <Button size="sm" variant="outline" onPress={model.refresh}>
          {tx(t, "retry")}
        </Button>
      ) : null}
    </View>
  );
}

/**
 * The shared Project room, drawn from a host result. Each Bot's answer sits in its own column
 * side by side with the others; the status strip shows who answered, passed or is still working.
 */
export function BotsSharedRoomPanel({
  serverId,
  project,
  active,
}: {
  serverId: string;
  project: BotsProject;
  active: boolean;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const model = useRoomShared({
    client: client as unknown as RoomSharedClient | null,
    projectId: project.id,
    active,
  });
  const latest = useMemo(() => latestRoomTurn(model.entries), [model.entries]);
  const shownEntries = useMemo(() => dedupeRoomEntries(model.entries), [model.entries]);
  const sendError = model.sendError
    ? model.sendError === "limit"
      ? tx(t, "limitError")
      : tx(t, "sendError")
    : null;
  const send = useCallback(
    async (text: string) => {
      if (!text.trim()) return "error" as const;
      return model.send(text);
    },
    [model],
  );
  return (
    <View style={styles.root} testID="bot-shared-room">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            {tx(t, "sharedTitle")}
          </Text>
          <Button
            size="sm"
            variant="ghost"
            onPress={model.refresh}
            disabled={model.phase === "loading"}
            testID="bot-shared-refresh"
          >
            {tx(t, "refresh")}
          </Button>
        </View>
        <Text style={styles.hint}>{tx(t, "sharedHint")}</Text>
        {model.phase === "loading" && model.entries.length === 0 ? (
          <Text style={styles.hint} accessibilityRole="progressbar">
            {tx(t, "loading")}
          </Text>
        ) : null}
        <Failure model={model} t={t} />
        <MemberStrip model={model} t={t} />
        {latest ? (
          <View style={styles.turn} testID="bot-shared-latest">
            <View style={[styles.turnMessage, styles.ownerCard]} testID="bot-shared-you">
              <Text style={styles.turnLabel}>{tx(t, "you")}</Text>
              <Text selectable style={styles.turnText}>
                {latest.text}
              </Text>
            </View>
            <View style={styles.answers} accessibilityRole="list">
              {model.members.map((member) => (
                <AnswerColumn
                  key={member.botId}
                  member={member}
                  status={statusFor(model.statuses, member.botId)}
                  reply={latest.replies.get(member.botId)}
                  t={t}
                />
              ))}
            </View>
          </View>
        ) : null}
        {model.phase === "ready" && shownEntries.length === 0 ? (
          <Text style={styles.hint}>{tx(t, "empty")}</Text>
        ) : null}
        {model.hasOlder ? (
          <View style={styles.row}>
            <Button
              size="sm"
              variant="outline"
              onPress={model.loadOlder}
              disabled={model.loadingOlder}
              testID="bot-shared-older"
            >
              {model.loadingOlder ? tx(t, "olderLoading") : tx(t, "older")}
            </Button>
            {model.olderFailed ? (
              <Text style={styles.error} accessibilityRole="alert">
                {tx(t, "loadError")}
              </Text>
            ) : null}
          </View>
        ) : null}
        {shownEntries.length > 0 ? (
          <View style={styles.list} accessibilityRole="list">
            {shownEntries.map((entry) => (
              <RoomEntryCard key={entry.id} entry={entry} ownerLabel={tx(t, "you")} />
            ))}
          </View>
        ) : null}
        {model.windowLimited ? <Text style={styles.hint}>{tx(t, "windowNote")}</Text> : null}
        {model.membersLimited ? <Text style={styles.hint}>{tx(t, "membersNote")}</Text> : null}
      </ScrollView>
      <View style={styles.composer}>
        <BotsRoomComposer
          serverId={serverId}
          projectId={project.id}
          active={active}
          sending={model.sending}
          error={sendError}
          onSend={send}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1, minHeight: 0 },
  content: {
    gap: theme.spacing[3],
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  failure: { gap: theme.spacing[2], alignItems: "flex-start" },
  members: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  member: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  memberName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    maxWidth: 160,
  },
  turn: { gap: theme.spacing[2] },
  turnMessage: {
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  ownerCard: {},
  turnLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  turnText: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  answer: {
    flexGrow: 1,
    flexBasis: 220,
    minWidth: 0,
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  answerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  answerName: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  answerBody: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  list: { gap: theme.spacing[2] },
  composer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    paddingHorizontal: theme.spacing[3],
  },
}));
