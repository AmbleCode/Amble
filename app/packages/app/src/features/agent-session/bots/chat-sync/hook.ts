import { useCallback, useEffect, useRef, useState } from "react";
import type { DotChat } from "../model";
import {
  refreshBotsChatMetadata,
  botsChatTargetKey,
  botsRecentChatLinks,
  type BotsChatMetadata,
  type BotsChatSyncPorts,
  type BotsChatSyncResult,
} from "./controller";

export function useBotsChatSync({
  dotId,
  chats,
  limit,
  active = true,
  ports,
}: {
  dotId: string | null;
  chats: readonly DotChat[];
  limit: number;
  active?: boolean;
  ports: BotsChatSyncPorts;
}) {
  const [attempt, setAttempt] = useState(0);
  const [metadata, setMetadata] = useState<Record<string, BotsChatMetadata>>({});
  const [status, setStatus] = useState<{
    key: string;
    state: "loading" | "ready" | "partial" | "offline" | "failed";
    checked: number;
    totalBound: number;
  } | null>(null);
  const current = useRef({ dotId, chats, ports, active });
  current.current = { dotId, chats, ports, active };
  const key = JSON.stringify([
    dotId,
    active,
    limit,
    botsRecentChatLinks(chats, dotId, limit).map(botsChatTargetKey),
    attempt,
  ]);
  useEffect(() => {
    if (!active || !dotId) return;
    const abort = new AbortController();
    setStatus({ key, state: "loading", checked: 0, totalBound: 0 });
    void refreshBotsChatMetadata(
      { dotId, chats: current.current.chats, limit },
      {
        current: (id, chat) =>
          !abort.signal.aborted &&
          current.current.active &&
          current.current.dotId === id &&
          current.current.ports.current(id, chat),
        client: (serverId) => current.current.ports.client(serverId),
        online: (serverId) => current.current.ports.online(serverId),
      },
      abort.signal,
    ).then(
      (result) => {
        if (abort.signal.aborted) return undefined;
        setMetadata((previous) => mergeMetadata(previous, result));
        setStatus({
          key,
          state: syncState(result),
          checked: result.checked,
          totalBound: result.totalBound,
        });
        return undefined;
      },
      () => {
        if (!abort.signal.aborted) setStatus({ key, state: "failed", checked: 0, totalBound: 0 });
      },
    );
    return () => abort.abort();
  }, [key, active, dotId, limit]);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  const state: "idle" | "loading" | "ready" | "partial" | "offline" | "failed" =
    active && status?.key === key ? status.state : "idle";
  return {
    metadata,
    state,
    loading: state === "loading",
    refresh,
    checked: status?.checked ?? 0,
    totalBound: status?.totalBound ?? 0,
  };
}
function syncState(result: BotsChatSyncResult) {
  const states = Object.values(result.metadata).map((entry) => entry.state);
  if (states.length && states.every((state) => state === "offline")) return "offline" as const;
  if (states.some((state) => state === "failed" || state === "offline" || state === "missing"))
    return "partial" as const;
  return "ready" as const;
}
function mergeMetadata(previous: Record<string, BotsChatMetadata>, result: BotsChatSyncResult) {
  const merged = { ...previous };
  for (const [draftId, entry] of Object.entries(result.metadata)) {
    const prior = previous[draftId];
    const retained = prior?.targetKey === entry.targetKey ? prior : null;
    merged[draftId] = {
      ...entry,
      title: entry.title ?? retained?.title ?? null,
      updatedAt: entry.updatedAt ?? retained?.updatedAt ?? null,
    };
  }
  // Local note capacity is 512; do not accumulate deleted/rebound conversation metadata forever.
  return Object.fromEntries(Object.entries(merged).slice(-512));
}
