import { useCallback, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeClient,
} from "@/runtime/host-runtime";
import { eventTriggersResources } from "@/i18n/resources/event-triggers";
import { prepareBotsSchedule } from "../../agent-session/bots";
import { botsConversationTarget, validateBotsConversationTarget } from "../../agent-session/bots";
import type { Dot, DotChat } from "../../agent-session/bots";
import type { EventTriggerEditorSlot } from "../../agent-session/bots";
import { EventTriggerForm, EventTriggerList } from "./editor";
import { useEventTriggers, type EventTriggersModel } from "./use-event-triggers";

function ListBlock({ model }: { model: EventTriggersModel }) {
  const { t } = useTranslation();
  return (
    <View style={styles.block} testID="bot-event-triggers">
      <Text style={styles.title}>
        {t("eventTriggers.listTitle", { defaultValue: eventTriggersResources.en.listTitle })}
      </Text>
      <EventTriggerList model={model} />
    </View>
  );
}

/**
 * COMPAT(eventTriggers, ADR-0184): the editor for one Bot's event triggers, for the trigger picker
 * to use in place of its hand-off to Tasks. Returns nothing on a host that does not advertise the
 * capability, and nothing is requested from it. Reads stop when the pane hides.
 */
export function useEventTriggerSlot(input: {
  serverId: string;
  agentId: string;
  active: boolean;
  chat: DotChat;
  dot: Dot;
}): EventTriggerEditorSlot | undefined {
  const { serverId, agentId, active, chat, dot } = input;
  const latest = useRef({ chat, dot });
  latest.current = { chat, dot };
  const supported = useHostFeature(serverId, "eventTriggers");
  // COMPAT(eventTriggerSenders): added in 0.2.6. An older computer cannot limit senders.
  const limitsSenders = useHostFeature(serverId, "eventTriggerSenders");
  const client = useHostRuntimeClient(serverId);
  // The exact Bot conversation is enrolled first, as a check-in does, and nothing is sent if the
  // conversation changed or the host refuses.
  const prepare = useCallback(async () => {
    const target = botsConversationTarget(chat, dot);
    if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
    const runtime = getHostRuntimeStore();
    const isCurrent = () =>
      latest.current.chat.agentId === agentId && latest.current.dot.id === dot.id;
    const validated = await validateBotsConversationTarget(target, {
      getClient: (id) => runtime.getClient(id),
      isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
      isCurrent,
    });
    await prepareBotsSchedule(target, { validate: async () => validated });
    if (!isCurrent()) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
  }, [agentId, chat, dot]);
  const model = useEventTriggers(
    supported && active ? client : null,
    agentId,
    prepare,
    limitsSenders,
  );
  const form = useCallback(
    (done: () => void) => (
      <EventTriggerForm model={model} agentId={agentId} onDone={done} onCancel={done} />
    ),
    [agentId, model],
  );
  return useMemo(
    () => (supported ? { list: <ListBlock model={model} />, form } : undefined),
    [supported, model, form],
  );
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
