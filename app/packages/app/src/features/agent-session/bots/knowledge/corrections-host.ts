// Which of the Bot's computers keep rules from corrections for this person, and how to ask them.
import { useMemo } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { Dot, DotChat } from "../model";
import { botSkillSources } from "./bot-skills";
import type { BotCorrectionsPort } from "./corrections";

export function useBotCorrectionsPort(dot: Dot, chats: readonly DotChat[]): BotCorrectionsPort {
  const wanted = [
    ...new Set([
      ...botSkillSources(chats, dot.id).map((source) => source.serverId),
      ...(dot.computerBinding?.serverId ? [dot.computerBinding.serverId] : []),
    ]),
  ];
  const usable = useSessionStore((state) =>
    JSON.stringify(
      wanted.filter((serverId) => {
        const info = state.sessions[serverId]?.serverInfo;
        return (
          info?.features?.botCorrections === true &&
          info.permissions?.includes("daemon.manage") === true
        );
      }),
    ),
  );
  return useMemo(
    () => ({
      serverIds: JSON.parse(usable) as string[],
      request: (serverId, request) => {
        const client = getHostRuntimeStore().getClient(serverId);
        if (!client) return Promise.reject(new Error("BOT_CORRECTIONS_UNAVAILABLE"));
        return client.botCorrections(request);
      },
    }),
    [usable],
  );
}
