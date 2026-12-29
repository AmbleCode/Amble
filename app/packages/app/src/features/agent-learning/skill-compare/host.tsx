// The comparison bound to one computer. Draws nothing where that computer cannot run one, or for
// anyone but its owner.
import { useMemo } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SkillCompare, type SkillComparePort, type SkillCompareSubject } from "./compare";

export function HostSkillCompare({
  serverId,
  load,
}: {
  serverId: string;
  load(port: SkillComparePort): Promise<SkillCompareSubject>;
}) {
  const usable = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return (
      info?.features?.botSkillCompare === true &&
      info.permissions?.includes("daemon.manage") === true
    );
  });
  const port = useMemo<SkillComparePort>(
    () => ({
      request: (request) => {
        const client = getHostRuntimeStore().getClient(serverId);
        if (!client) return Promise.reject(new Error("BOT_SKILL_COMPARE_UNAVAILABLE"));
        return client.botSkillCompare(request);
      },
    }),
    [serverId],
  );
  const subject = useMemo(() => () => load(port), [load, port]);
  return usable ? <SkillCompare load={subject} port={port} /> : null;
}
