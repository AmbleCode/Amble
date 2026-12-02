import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { warningStorage } from "@/features/agent-session/task-usage";
import type { DotsData } from "../model";
import {
  botCostFact,
  budgetStopFact,
  type BotBudgetStop,
  EMPTY_ROW_FACTS,
  newestAgentChatByDot,
  projectNameByDot,
  scheduleFactForAgent,
  type BotRowFacts,
} from "./row-facts-model";

const REFRESH_MS = 60_000;

/** Reported cost per bot, as one joined string so the store subscription stays stable. */
function useReportedCosts(chats: ReturnType<typeof newestAgentChatByDot>): Map<string, number> {
  const snapshot = useSessionStore((state) => {
    const parts: string[] = [];
    for (const [dotId, chat] of chats) {
      const session = state.sessions[chat.serverId ?? ""];
      const agent = session?.agents.get(chat.agentId ?? "");
      const cost = agent?.lastUsage?.totalCostUsd;
      if (typeof cost === "number") parts.push(`${dotId}\u0000${cost}`);
    }
    return parts.join("\u0001");
  });
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const part of snapshot ? snapshot.split("\u0001") : []) {
      const [id, value] = part.split("\u0000");
      map.set(id, Number(value));
    }
    return map;
  }, [snapshot]);
}

/** Saved per-conversation cost warnings (device-local). Missing or unreadable means no warning. */
function useWarningThresholds(chats: ReturnType<typeof newestAgentChatByDot>) {
  const [thresholds, setThresholds] = useState<ReadonlyMap<string, number>>(new Map());
  const key = useMemo(
    () => JSON.stringify([...chats].map(([id, c]) => [id, c.serverId, c.agentId])),
    [chats],
  );
  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      [...chats].map(async ([dotId, chat]) => {
        try {
          const record = await warningStorage(chat.serverId ?? "", chat.agentId ?? "").read();
          return record?.threshold ? ([dotId, record.threshold] as const) : null;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (!cancelled) {
        setThresholds(new Map(entries.filter((e): e is readonly [string, number] => e !== null)));
      }
      return undefined;
    });
    return () => {
      cancelled = true;
    };
    // `key` captures the identity of `chats`; the map itself is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return thresholds;
}

export interface BotRowControls {
  facts: ReadonlyMap<string, BotRowFacts>;
  /** Pause or resume the bot's own heartbeat on its computer. Resolves false when nothing changed. */
  setSchedulePaused(dotId: string, paused: boolean): Promise<boolean>;
}

/**
 * Cost, next run and project for each overview row. Cost is the provider's latest report, the
 * next run is the host's own timestamp, and a computer that does not answer leaves its rows
 * unknown rather than "none".
 */
export function useBotRowFacts(data: DotsData): BotRowControls {
  const chats = useMemo(() => newestAgentChatByDot(data.chats), [data.chats]);
  const costs = useReportedCosts(chats);
  const thresholds = useWarningThresholds(chats);
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const projects = useMemo(() => projectNameByDot(data.projects), [data.projects]);
  const [schedulesByServer, setSchedulesByServer] = useState<
    ReadonlyMap<string, readonly ScheduleSummary[]>
  >(new Map());
  const [stops, setStops] = useState<ReadonlyMap<string, BotBudgetStop>>(new Map());
  const [version, setVersion] = useState(0);
  const serverKey = useMemo(
    () => [...new Set([...chats.values()].map((c) => c.serverId ?? ""))].sort().join("\u0000"),
    [chats],
  );

  useEffect(() => {
    const serverIds = serverKey ? serverKey.split("\u0000") : [];
    let cancelled = false;
    const read = () => {
      const runtime = getHostRuntimeStore();
      for (const serverId of serverIds) {
        if (!isHostRuntimeConnected(runtime.getSnapshot(serverId))) continue;
        const client = runtime.getClient(serverId);
        if (!client) continue;
        void client
          .scheduleList()
          .then((result) => {
            if (cancelled || result.error) return undefined;
            setSchedulesByServer((current) => new Map(current).set(serverId, result.schedules));
            return undefined;
          })
          .catch(() => undefined);
      }
    };
    // Task limits are per conversation. A computer without them, or an agent it has not loaded,
    // rejects the read; that leaves the row without a stop notice instead of guessing one.
    const readStops = () => {
      const runtime = getHostRuntimeStore();
      for (const [dotId, chat] of chatsRef.current) {
        const serverId = chat.serverId;
        if (!serverId || !chat.agentId) continue;
        if (!isHostRuntimeConnected(runtime.getSnapshot(serverId))) continue;
        const client = runtime.getClient(serverId);
        if (!client?.getTaskBudget) continue;
        void client
          .getTaskBudget(chat.agentId)
          .then((snapshot) => {
            if (cancelled) return undefined;
            const stop = budgetStopFact(snapshot);
            setStops((current) => {
              if (!stop && !current.has(dotId)) return current;
              const next = new Map(current);
              if (stop) next.set(dotId, stop);
              else next.delete(dotId);
              return next;
            });
            return undefined;
          })
          .catch(() => undefined);
      }
    };
    read();
    readStops();
    // The overview unmounts when another page is shown, which stops this refresh.
    const timer = setInterval(() => {
      read();
      readStops();
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [serverKey, version]);

  const facts = useMemo(() => {
    const map = new Map<string, BotRowFacts>();
    for (const dot of data.dots) {
      const chat = chats.get(dot.id);
      const schedules = chat?.serverId ? schedulesByServer.get(chat.serverId) : undefined;
      const cost = costs.get(dot.id);
      map.set(dot.id, {
        ...EMPTY_ROW_FACTS,
        project: projects.get(dot.id) ?? null,
        budgetStop: stops.get(dot.id) ?? null,
        cost:
          cost === undefined && !thresholds.has(dot.id)
            ? null
            : botCostFact(cost, thresholds.get(dot.id) ?? null),
        scheduleKnown: Boolean(chat?.agentId && schedules),
        schedule:
          chat?.agentId && schedules
            ? scheduleFactForAgent(schedules, chat.agentId)
            : EMPTY_ROW_FACTS.schedule,
      });
    }
    return map;
  }, [chats, costs, data.dots, projects, schedulesByServer, stops, thresholds]);

  const setSchedulePaused = useCallback(
    async (dotId: string, paused: boolean) => {
      const fact = facts.get(dotId)?.schedule;
      const chat = chats.get(dotId);
      if (!chat?.serverId || !fact || (fact.kind !== "active" && fact.kind !== "paused")) {
        return false;
      }
      const client = getHostRuntimeStore().getClient(chat.serverId);
      if (!client) return false;
      try {
        const result = paused
          ? await client.schedulePause({ id: fact.scheduleId })
          : await client.scheduleResume({ id: fact.scheduleId });
        if (result.error) return false;
        setVersion((v) => v + 1);
        return true;
      } catch {
        return false;
      }
    },
    [chats, facts],
  );

  return { facts, setSchedulePaused };
}
