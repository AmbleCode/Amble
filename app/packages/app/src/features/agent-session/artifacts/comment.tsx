// Handing a comment on an artifact to a Bot is adapted from OpenBot
// (app/src/components/artifacts/comments/send-to-bot.tsx), Copyright (c) CopilotKit, MIT
// License. Changed by Amble: no comment threads; the comment goes to the Bot's chat as the
// person's own message. See legal/licenses/openbot-e888463-MIT.txt.
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { dotsRepository } from "@/features/agent-session/bots/device-store";
import { deliverTags, type TagClient } from "@/features/agent-session/bots/mentions/deliver";
import { tagTargets } from "@/features/agent-session/bots/mentions/targets";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { generateMessageId } from "@/types/stream";
import { commentMessage } from "./comment-message";

const COMMENT_MAX = 4000;
const NOWHERE = { serverId: "", agentId: "" };

function readBots() {
  const snapshot = dotsRepository.getSnapshot();
  return snapshot.ready ? snapshot.data : null;
}

/** The Bots with a chat on the computer that holds the item. */
function useBotsOn(serverId: string) {
  const data = useSyncExternalStore(dotsRepository.subscribe, readBots, readBots);
  return useMemo(
    () =>
      tagTargets(data, [], NOWHERE).flatMap(({ agentId, ...target }) =>
        target.serverId === serverId && agentId ? [{ ...target, serverId, agentId }] : [],
      ),
    [data, serverId],
  );
}

type Bot = ReturnType<typeof useBotsOn>[number];
type Outcome = { sent: string } | { failed: string } | null;

export function ArtifactComment({
  serverId,
  artifact,
  version,
}: {
  serverId: string;
  artifact: Artifact;
  version: ArtifactVersion;
}) {
  const { t } = useTranslation();
  const bots = useBotsOn(serverId);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  // The same comment sent again keeps its id, so the computer never delivers it twice.
  const attempt = useRef({ of: "", id: "" });
  const toggle = useCallback(() => {
    setOutcome(null);
    setOpen((value) => !value);
  }, []);
  const send = useCallback(
    async (bot: Bot) => {
      const message = commentMessage(artifact, version, comment);
      const of = `${bot.key}\n${message.text}`;
      if (attempt.current.of !== of) attempt.current = { of, id: generateMessageId() };
      const messageId = attempt.current.id;
      setSending(true);
      setOutcome(null);
      const { failed } = await deliverTags({
        targets: [bot],
        text: message.text,
        getClient: (id) => {
          const client = getHostRuntimeStore().getClient(id) as TagClient | null | undefined;
          if (!client) return client;
          return {
            fetchAgent: (input) => client.fetchAgent(input),
            sendAgentMessage: (agentId, text, options) =>
              client.sendAgentMessage(agentId, text, {
                ...options,
                attachments: message.attachments,
              }),
          };
        },
        messageId: () => messageId,
      });
      setSending(false);
      if (failed[0]) {
        setOutcome({ failed: failed[0].reason });
        return;
      }
      attempt.current = { of: "", id: "" };
      setComment("");
      setOpen(false);
      setOutcome({ sent: bot.name });
    },
    [artifact, version, comment],
  );

  return (
    <View style={styles.area}>
      <Button variant="ghost" size="sm" style={styles.start} onPress={toggle}>
        {t("artifactsLibrary.comment")}
      </Button>
      {open && bots.length === 0 ? (
        <Text style={styles.note}>{t("artifactsLibrary.commentNoBot")}</Text>
      ) : null}
      {open && bots.length > 0 ? (
        <>
          <FormTextInput
            accessibilityLabel={t("artifactsLibrary.comment")}
            placeholder={t("artifactsLibrary.commentHint")}
            initialValue={comment}
            onChangeText={setComment}
            size="sm"
            editable={!sending}
            multiline
            maxLength={COMMENT_MAX}
          />
          <View style={styles.bots}>
            {bots.map((bot) => (
              <SendButton
                key={bot.key}
                bot={bot}
                disabled={sending || !comment.trim()}
                onSend={send}
              />
            ))}
          </View>
        </>
      ) : null}
      {outcome ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {"sent" in outcome
            ? t("artifactsLibrary.commentSent", { name: outcome.sent })
            : t("artifactsLibrary.commentFailed", { reason: outcome.failed })}
        </Text>
      ) : null}
    </View>
  );
}

function SendButton({
  bot,
  disabled,
  onSend,
}: {
  bot: Bot;
  disabled: boolean;
  onSend(bot: Bot): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => onSend(bot), [bot, onSend]);
  return (
    <Button variant="outline" size="sm" disabled={disabled} onPress={press}>
      {t("artifactsLibrary.commentSendTo", { name: bot.name })}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  area: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  start: { alignSelf: "flex-start" },
  bots: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
