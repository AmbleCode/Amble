import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useBotsStrings } from "../kit/strings";
import { DotMascot } from "../mascot";
import type { Dot, DotChat } from "../model";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";
import type { BotRowFacts } from "./row-facts-model";

/** Sent as the person's own message; a new turn starts with a fresh running-time allowance. */
export const KEEP_GOING_MESSAGE = "Keep going from where you stopped.";
export const STOP_HERE_MESSAGE =
  "Stop here. Answer from what you have so far, without doing more work.";

export interface LimitStop {
  dot: Dot;
  chat: DotChat;
}

/** Bots whose newest conversation the host stopped at its running-time limit. */
export function limitStops(
  bots: readonly Dot[],
  facts: ReadonlyMap<string, BotRowFacts>,
  chats: ReadonlyMap<string, DotChat>,
): LimitStop[] {
  return bots.flatMap((dot) => {
    const stop = facts.get(dot.id)?.budgetStop;
    const chat = chats.get(dot.id);
    // Only a confirmed stop is offered; a requested or refused one may still be running.
    return stop?.state === "stopped" && stop.reason === "running_time" && chat
      ? [{ dot, chat }]
      : [];
  });
}

export type SendToChat = (chat: DotChat, message: string) => Promise<void>;

const sendToChat: SendToChat = async (chat, message) => {
  const client = getHostRuntimeStore().getClient(chat.serverId ?? "");
  if (!client || !chat.agentId) throw new Error("BOT_CAPABILITY_UNAVAILABLE");
  await client.sendAgentMessage(chat.agentId, message, {
    messageId: crypto.randomUUID(),
    images: [],
    attachments: [],
  });
};

function LimitStopRow({
  stop,
  send,
  onAnswered,
}: {
  stop: LimitStop;
  send: SendToChat;
  onAnswered(chat: DotChat): void;
}) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const answer = useCallback(
    async (message: string) => {
      setBusy(true);
      setFailed(false);
      try {
        await send(stop.chat, message);
        onAnswered(stop.chat);
      } catch {
        setFailed(true);
        setBusy(false);
      }
    },
    [send, stop.chat, onAnswered],
  );
  const keepGoing = useCallback(() => void answer(KEEP_GOING_MESSAGE), [answer]);
  const stopHere = useCallback(() => void answer(STOP_HERE_MESSAGE), [answer]);
  const name = stop.dot.name.trim() || t("Unnamed bot");
  return (
    <View style={hubStyles.needsEntry} testID={`bot-limit-${stop.dot.id}`}>
      <View style={hubStyles.needsHead}>
        <DotMascot identity={stop.dot.id} size={32} />
        <View style={hubStyles.needsText}>
          <Text style={styles.botRowName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.botRowSecondary}>
            {failed ? t("Couldn't do that. Try again.") : t("Stopped at its time limit")}
          </Text>
        </View>
        <Button size="sm" variant="outline" disabled={busy} onPress={keepGoing}>
          {t("Keep going")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={stopHere}>
          {t("Stop here")}
        </Button>
      </View>
    </View>
  );
}

export function LimitStops({
  stops,
  send = sendToChat,
}: {
  stops: readonly LimitStop[];
  send?: SendToChat;
}) {
  // An answered stop leaves the list at once; the next facts read confirms it.
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const onAnswered = useCallback(
    (chat: DotChat) => setAnswered((current) => new Set(current).add(chat.draftId)),
    [],
  );
  const open = stops.filter((stop) => !answered.has(stop.chat.draftId));
  if (!open.length) return null;
  return (
    <View style={hubStyles.needsCard} testID="bot-hub-limits">
      {open.map((stop, index) => (
        <View key={stop.dot.id} style={index > 0 ? hubStyles.needsDivider : undefined}>
          <LimitStopRow stop={stop} send={send} onAnswered={onAnswered} />
        </View>
      ))}
    </View>
  );
}
