import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createHostBackgroundWorkModel } from "@/background-work/host";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { useHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import {
  botsConversationTarget,
  botsWorkflowError,
  validateBotsConversationTarget,
} from "../amble-workflows/target";
import { isCheckInSchedule } from "../check-ins/model";
import type { Dot, DotChat } from "../model";
import {
  cadenceForRunFrequency,
  runFrequencyValue,
  usageHoldText,
  type RunFrequencyValue,
} from "./run-frequency";

/** What a scheduled run does when the person has not written a task for this bot. */
const DEFAULT_RUN_PROMPT =
  "Continue your ongoing work in this chat. Check for anything new since your last run, act on it, and report briefly what changed.";

type LoadPhase = "loading" | "ready" | "unavailable" | "error";

export interface BotRunFrequency {
  phase: LoadPhase;
  value: RunFrequencyValue;
  schedule: ScheduleSummary | null;
  multiple: boolean;
  pending: boolean;
  /** "Paused until 9:40 PM (usage limit)" while the host holds this Bot's wakes; else null. */
  usageHold: string | null;
  reason?: string;
  error?: string;
  select(value: RunFrequencyValue): void;
  refresh(): void;
}

function isAgentSchedule(schedule: ScheduleSummary, agentId: string): boolean {
  // Check-ins are their own schedules on the same chat; they have their own section.
  return (
    schedule.target.type === "agent" &&
    schedule.target.agentId === agentId &&
    !isCheckInSchedule(schedule)
  );
}

/**
 * The open chat's own heartbeat schedule. It uses the existing schedule owner and only edits the
 * agent target that this chat is already on; nothing is inferred from the bot's name or task text.
 */
export function useBotRunFrequency(input: {
  serverId: string;
  agentId: string;
  active: boolean;
  chat: DotChat;
  dot: Dot;
  task: string;
  onManage(): void;
  /** Kept for callers; a preset no longer needs a task, so it is not called. */
  onNeedTask?(): void;
}): BotRunFrequency {
  const { serverId, agentId, active, chat, dot, task, onManage } = input;
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "botRuntime");
  const [phase, setPhase] = useState<LoadPhase>("loading");
  const [schedules, setSchedules] = useState<ScheduleSummary[]>([]);
  const [pending, setPending] = useState(false);
  const [reason, setReason] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [version, setVersion] = useState(0);
  const latest = useRef({ chat, dot });
  latest.current = { chat, dot };

  const isCurrent = useCallback(
    () => latest.current.chat.agentId === agentId && latest.current.dot.id === dot.id,
    [agentId, dot.id],
  );

  useEffect(() => {
    if (!active) return undefined;
    if (!connected || !client) {
      setPhase("unavailable");
      setReason("This chat's computer is not connected, so its schedule cannot be read.");
      return undefined;
    }
    if (supported === false) {
      setPhase("unavailable");
      setReason("Update this computer's Amble host to schedule this bot.");
      return undefined;
    }
    let cancelled = false;
    setPhase((currentPhase) => (currentPhase === "ready" ? currentPhase : "loading"));
    setReason(undefined);
    setError(undefined);
    void client
      .scheduleList()
      .then((result) => {
        if (cancelled) return undefined;
        if (result.error) {
          setPhase("error");
          setError("Could not read this chat's schedule from its computer.");
          return undefined;
        }
        setSchedules(result.schedules.filter((entry) => isAgentSchedule(entry, agentId)));
        setPhase("ready");
        return undefined;
      })
      .catch(() => {
        if (cancelled) return;
        setPhase("error");
        setError("Could not read this chat's schedule from its computer.");
      });
    return () => {
      cancelled = true;
    };
  }, [active, agentId, client, connected, supported, version]);

  const schedule = schedules.length === 1 ? schedules[0] : null;
  const multiple = schedules.length > 1;
  const value = useMemo<RunFrequencyValue>(() => {
    if (multiple) return "custom";
    if (!schedule || schedule.status === "paused") return "off";
    return runFrequencyValue(schedule.cadence);
  }, [multiple, schedule]);

  const select = useCallback(
    (next: RunFrequencyValue) => {
      if (next === "custom") {
        onManage();
        return;
      }
      if (!client || !connected || pending || multiple) return;
      if (!isCurrent()) return;
      if (next === "off") {
        if (!schedule || schedule.status !== "active") return;
        setPending(true);
        setError(undefined);
        void client
          .schedulePause({ id: schedule.id })
          .then((result) => {
            if (result.error) throw new Error(result.error);
            setVersion((currentVersion) => currentVersion + 1);
            return undefined;
          })
          .catch(() => setError("Could not pause this chat's schedule. Nothing changed."))
          .finally(() => setPending(false));
        return;
      }
      setPending(true);
      setError(undefined);
      void (async () => {
        const cadence = cadenceForRunFrequency(next, getDeviceTimeZone());
        if (schedule) {
          const updated = await client.scheduleUpdate({ id: schedule.id, cadence });
          if (updated.error) throw new Error(updated.error);
          if (schedule.status === "paused") {
            const resumed = await client.scheduleResume({ id: schedule.id });
            if (resumed.error) throw new Error(resumed.error);
          }
          return;
        }
        const target = botsConversationTarget(chat, dot);
        if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
        const runtime = getHostRuntimeStore();
        const validated = await validateBotsConversationTarget(target, {
          getClient: (id) => runtime.getClient(id),
          isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
          isCurrent,
        });
        await prepareBotsSchedule(target, { validate: async () => validated });
        if (!isCurrent()) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
        // The draft task is empty once a chat is under way, so a preset never needs it: the schedule
        // is created with a default prompt instead of bouncing the person to the Create schedule form.
        const created = await client.scheduleCreate({
          name: "Bot heartbeat",
          prompt: task.trim() || DEFAULT_RUN_PROMPT,
          cadence,
          target: { type: "agent", agentId },
        });
        if (created.error) throw new Error(created.error);
      })()
        .then(() => {
          if (isCurrent()) setVersion((currentVersion) => currentVersion + 1);
          return undefined;
        })
        .catch((caught: unknown) => {
          if (isCurrent()) setError(botsWorkflowError(caught));
        })
        .finally(() => setPending(false));
    },
    [agentId, chat, client, connected, dot, isCurrent, multiple, onManage, pending, schedule, task],
  );

  const refresh = useCallback(() => setVersion((currentVersion) => currentVersion + 1), []);

  // The host lists a usage hold as background work on the Bot's chat.
  const backgroundWork = useMemo(
    () => createHostBackgroundWorkModel(serverId, agentId),
    [serverId, agentId],
  );
  const work = useSyncExternalStore(
    backgroundWork.subscribe,
    backgroundWork.getSnapshot,
    backgroundWork.getSnapshot,
  );
  const usageHold = usageHoldText(work.items);

  return {
    phase,
    value,
    schedule,
    multiple,
    pending,
    usageHold,
    reason,
    error,
    select,
    refresh,
  };
}
