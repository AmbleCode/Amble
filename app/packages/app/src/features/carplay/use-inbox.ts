import { useCallback, useMemo } from "react";
import { pendingRequestsFor } from "@/features/mobile-viewer/watch-companion/phone-source";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { carPlayAnswer, carPlayJobs, type CarPlayJob } from "./jobs";

/** The car's Inbox, and the way to answer what an agent there asks. */
export function useCarInbox({
  hostNames,
  chats,
  onlineHostIds,
}: {
  hostNames: ReadonlyMap<string, string>;
  onlineHostIds: ReadonlySet<string>;
  chats: readonly { agentId: string; botName: string }[];
}) {
  // Compared as text, so a streaming agent does not rebuild the car's screens on every event.
  const json = useSessionStore((state) =>
    JSON.stringify(
      carPlayJobs(
        state.sessions,
        {
          host: (serverId) => hostNames.get(serverId) ?? "Computer",
          bot: (agentId) => chats.find((chat) => chat.agentId === agentId)?.botName,
        },
        onlineHostIds,
      ),
    ),
  );
  const jobs = useMemo(() => JSON.parse(json) as CarPlayJob[], [json]);

  const answer = useCallback(
    async (jobId: string, requestId: string, choiceId: string): Promise<boolean> => {
      const job = jobs.find((row) => row.id === jobId);
      if (!job) return false;
      const session = useSessionStore.getState().sessions[job.serverId];
      const agent = session?.agents.get(job.agentId);
      const client = getHostRuntimeStore().getClient(job.serverId);
      if (!session || !agent || !client) return false;
      const response = carPlayAnswer(pendingRequestsFor(session, agent), requestId, choiceId);
      if (!response) return false;
      try {
        await client.respondToPermissionAndWait(job.agentId, requestId, response, 15000, {
          answeredBy: "person",
        });
        return true;
      } catch {
        return false;
      }
    },
    [jobs],
  );

  return useMemo(() => ({ jobs, answer }), [jobs, answer]);
}
