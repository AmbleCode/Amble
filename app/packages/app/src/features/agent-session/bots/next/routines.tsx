// The routines place in the new Bots layout: every routine the Bots start by themselves, in one
// list under the Bot that does it, and one routine's page. The list and the page are shared
// screens over the host's schedules, responsibilities and tracked pages (`seams/api/routines.ts`).
// Making or changing a routine uses Amble's own schedule form, which is where Run on (this
// computer or Amble Cloud) is a field, only when the computer offers it, and where the host's own
// refusals (how often, how many, how soon) are shown as the host wrote them.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import {
  botsConversationTarget,
  botsWorkflowError,
  validateBotsConversationTarget,
} from "../amble-workflows/target";
import { taskListChat } from "../bot-dock/data";
import { router, SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import type { Dot, DotChat, DotsData } from "../model";
import { KINDS } from "../seams/live";
import { routineOwnerOf } from "../seams/routine-rows";
import { uncertainSchedules } from "../utility-pages/schedule-uncertainty";
import { ResponsibilitiesPlace } from "./responsibilities-place";
import { SHARED_SCREENS } from "./screens";

const SNAP_POINTS = ["85%"];
const NO_PARAMS: Readonly<Record<string, string>> = {};
const LIST: SharedLocation = { view: "routines", params: NO_PARAMS };

function client(serverId: string) {
  const runtime = getHostRuntimeStore();
  return isHostRuntimeConnected(runtime.getSnapshot(serverId)) ? runtime.getClient(serverId) : null;
}

/** Registers the Bot's chat with the host's Bots runtime before a routine is made in it. */
function enrollmentFor(chat: DotChat, dot: Dot, isCurrent: () => boolean) {
  return async () => {
    const target = botsConversationTarget(chat, dot);
    if (!target) throw new Error("SONG_WORKFLOW_TARGET_CHANGED");
    const runtime = getHostRuntimeStore();
    const validated = await validateBotsConversationTarget(target, {
      getClient: (id) => runtime.getClient(id),
      isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
      isCurrent,
    });
    await prepareBotsSchedule(target, { validate: async () => validated });
  };
}

/** A new routine, in the chat the Bot's other schedules and check-ins already run in. */
function NewRoutineForm({ dot, chat, onClose }: { dot: Dot; chat: DotChat; onClose(): void }) {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const validate = useMemo(() => enrollmentFor(chat, dot, () => alive.current), [chat, dot]);
  const target = useMemo(
    () => ({
      serverId: chat.serverId ?? "",
      workspaceId: chat.workspaceId ?? "",
      agentId: chat.agentId ?? "",
      prompt: "",
    }),
    [chat.agentId, chat.serverId, chat.workspaceId],
  );
  return (
    <ScheduleFormSheet
      visible
      mode="create"
      serverId={target.serverId}
      initialAgentTarget={target}
      validateInitialAgentTarget={validate}
      allowBotRunOn
      onClose={onClose}
    />
  );
}

/** One schedule, changed in the schedule form, once its outcome is not in doubt. */
function EditRoutineForm({
  serverId,
  routineId,
  onClose,
  notify,
}: {
  serverId: string;
  routineId: string;
  onClose(): void;
  notify(message: string): void;
}) {
  const { t } = useBotsStrings();
  const [schedule, setSchedule] = useState<ScheduleSummary | null>(null);
  useEffect(() => {
    let current = true;
    const owner = routineOwnerOf(routineId);
    if (owner !== "schedule") {
      notify(
        owner === "responsibility"
          ? t(
              "Change this responsibility under Responsibilities and tracked pages. It keeps its own controls.",
            )
          : t(
              "Change this tracked page under Responsibilities and tracked pages. It keeps its own controls.",
            ),
      );
      onClose();
      return undefined;
    }
    if (uncertainSchedules.has(`${serverId}:${routineId}`)) {
      notify(
        t(
          "The last change's outcome is uncertain. Open its page and read its runs before editing.",
        ),
      );
      onClose();
      return undefined;
    }
    const host = client(serverId);
    if (!host) {
      notify(t("Connect to the computer this routine is on to change it."));
      onClose();
      return undefined;
    }
    void host
      .scheduleInspect({ id: routineId })
      .then((inspected) => {
        if (!current) return;
        if (inspected.error || !inspected.schedule) throw new Error("SONG_SCHEDULE_UNAVAILABLE");
        setSchedule(inspected.schedule);
        return;
      })
      .catch((error: unknown) => {
        if (!current) return;
        notify(botsWorkflowError(error));
        onClose();
      });
    return () => {
      current = false;
    };
  }, [notify, onClose, routineId, serverId, t]);
  if (!schedule) return null;
  return (
    <ScheduleFormSheet
      visible
      mode="edit"
      serverId={serverId}
      schedule={schedule}
      allowBotRunOn
      onClose={onClose}
    />
  );
}

/**
 * The form the shared screens ask for: New routine for the Bot, or Edit routine for one schedule.
 * It closes by going back to where it was asked, and the lists read again.
 */
function RoutineForm({
  params,
  data,
  hostId,
  botId,
  notify,
}: {
  params: Readonly<Record<string, string>>;
  data: DotsData;
  hostId: string | null;
  botId: string | null;
  notify(message: string): void;
}) {
  const { t } = useBotsStrings();
  const queries = useQueryClient();
  const routineId = params.routineId ?? null;
  const dot = data.dots.find((row) => row.id === (params.botId ?? botId)) ?? null;
  const chat = dot ? taskListChat(data.chats, dot.id, null) : null;
  const close = useCallback(() => {
    router.back();
    void queries.invalidateQueries({ queryKey: KINDS.routines });
  }, [queries]);
  const refused = useRef(false);
  useEffect(() => {
    if (routineId || refused.current) return;
    if (!dot || !chat?.serverId || chat.serverId !== hostId) {
      refused.current = true;
      notify(
        !dot || !chat?.serverId
          ? t("Send this Bot a message first: its routines run in its chat.")
          : t("This Bot's chat is on another computer. Open that computer to add a routine."),
      );
      router.back();
    }
  }, [chat?.serverId, dot, hostId, notify, routineId, t]);
  if (routineId) {
    if (!hostId) return null;
    return (
      <EditRoutineForm serverId={hostId} routineId={routineId} onClose={close} notify={notify} />
    );
  }
  if (!dot || !chat || !chat.serverId || chat.serverId !== hostId) return null;
  return <NewRoutineForm dot={dot} chat={chat} onClose={close} />;
}

/** Below the list: the way to set up responsibilities, their source rules and tracked pages. */
function ListFooter({ botId, show }: { botId: string | null; show(botId: string): void }) {
  const { t } = useBotsStrings();
  const open = useCallback(() => {
    if (botId) show(botId);
  }, [botId, show]);
  return (
    <View style={styles.footer} testID="bots-next-routines-footer">
      <Button
        variant="ghost"
        size="sm"
        disabled={!botId}
        onPress={open}
        testID="bots-next-routines-responsibilities"
      >
        {t("Responsibilities and tracked pages")}
      </Button>
    </View>
  );
}

export interface RoutinesPlaceProps {
  /** The shared stack; its top is the list, a routine, or the form asked for over one of them. */
  stack: readonly SharedLocation[];
  data: DotsData;
  hostId: string | null;
  /** The Bot shown beside the place, which New routine is for unless a Bot was named. */
  botId: string | null;
  /** Shows a conversation in its Bot's place. */
  openChat(chat: DotChat): void;
  notify(message: string): void;
}

export function RoutinesPlace({
  stack,
  data,
  hostId,
  botId,
  openChat,
  notify,
}: RoutinesPlaceProps) {
  const { t } = useBotsStrings();
  const [managing, setManaging] = useState<string | null>(null);
  const stopManaging = useCallback(() => setManaging(null), []);
  const header = useMemo(() => ({ title: t("Responsibilities and tracked pages") }), [t]);
  const top = stack.at(-1);
  const formOpen = top?.view === "routine-form";
  const below = formOpen ? stack.at(-2) : top;
  const shown = below && (below.view === "routines" || below.view === "routine") ? below : LIST;
  const Screen = SHARED_SCREENS[shown.view];
  const forBot = shown.params.botId ?? botId;
  return (
    <View style={styles.place} testID="bots-next-routines-place">
      <View style={styles.fill}>
        {Screen ? (
          <SharedScreen location={shown}>
            <Screen />
          </SharedScreen>
        ) : null}
      </View>
      {shown.view === "routines" ? <ListFooter botId={forBot} show={setManaging} /> : null}
      {managing ? (
        <AdaptiveModalSheet
          visible
          onClose={stopManaging}
          header={header}
          desktopMaxWidth={720}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-routines-responsibilities-sheet"
        >
          <ResponsibilitiesPlace
            data={data}
            botId={managing}
            openChat={openChat}
            close={stopManaging}
          />
        </AdaptiveModalSheet>
      ) : null}
      {formOpen && top ? (
        <RoutineForm
          params={top.params}
          data={data}
          hostId={hostId}
          botId={forBot}
          notify={notify}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  place: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
  footer: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: botsColor(theme, "border"),
  },
}));
