import type { CreationSnapshot } from "@getpaseo/protocol/messages";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { bindDotChats } from "../chat-bindings";
import type { DotsRepository } from "../repository";

/** A creation still running, or a host that failed to answer, is asked again after this. */
const RETRY_MS = 15_000;

interface CreationLookup {
  fetchCreation(kind: "workspace", idempotencyKey: string): Promise<CreationSnapshot | null>;
}

/**
 * The live receipts exist only on the device that sent the first message, and only if it was still
 * running when the host answered. The host's creation record outlives both: a Bots chat creates its
 * workspace and first agent under the chat's draft ID, so any owner device can ask for that exact
 * record. Reads only; nothing is created, replayed or matched by title.
 */
export function observeHostBotsCreationRecords(repository: DotsRepository, now = Date.now) {
  const runtime = getHostRuntimeStore();
  // Per connection: a new client (a reconnect) asks again straight away.
  const asked = new WeakMap<object, Map<string, number>>();
  let disposed = false;

  const recover = async (serverId: string, client: CreationLookup, draftId: string) => {
    const snapshot = await client.fetchCreation("workspace", draftId);
    // `agentId` is reserved at admission; only `agent` proves that the agent exists.
    if (disposed || !snapshot?.agent || !snapshot.workspaceId) return;
    const current = repository.getSnapshot();
    if (!current.ready) return;
    const next = bindDotChats(current.data, [
      {
        draftId,
        serverId,
        workspaceId: snapshot.workspaceId,
        agentId: snapshot.agent.id,
        lifecycle: "sent",
      },
    ]);
    if (next !== current.data) repository.change(() => next);
  };

  const scan = () => {
    if (disposed) return;
    const saved = repository.getSnapshot();
    if (!saved.ready || saved.status !== "saved") return;
    const unlinked = saved.data.chats.filter((chat) => !chat.agentId);
    if (!unlinked.length) return;
    for (const { serverId } of runtime.getHosts()) {
      const current = runtime.getSnapshot(serverId);
      const info = useSessionStore.getState().sessions[serverId]?.serverInfo;
      const client = current?.client;
      if (
        !client ||
        !isHostRuntimeConnected(current) ||
        !info?.features?.creationLifecycle ||
        !info.permissions?.includes("daemon.manage")
      )
        continue;
      const attempts = asked.get(client) ?? new Map<string, number>();
      asked.set(client, attempts);
      for (const { draftId } of unlinked) {
        const last = attempts.get(draftId);
        if (last !== undefined && now() - last < RETRY_MS) continue;
        attempts.set(draftId, now());
        // The chat stays unlinked and is asked about again later.
        void recover(serverId, client, draftId).catch(() => undefined);
      }
    }
  };
  const stops = [
    runtime.subscribeAll(scan),
    useSessionStore.subscribe(scan),
    repository.subscribe(scan),
  ];
  scan();
  return () => {
    disposed = true;
    for (const stop of stops) stop();
  };
}
