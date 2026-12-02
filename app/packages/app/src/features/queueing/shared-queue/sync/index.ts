import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueSnapshot } from "@getpaseo/protocol/shared-queue";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode as PromptTaskModeId } from "@getpaseo/protocol/task-mode";
import { useSessionStore } from "@/stores/session-store";
import {
  clearSharedQueue,
  clearStagingFailed,
  clearStagingFailuresForHost,
  isStagingFailed,
  markStagingFailed,
  updateSharedQueue,
  useSharedQueueStore,
} from "../store";

/** Quick retries before a screenshot stops blocking the queue and sends from this device. */
const STAGE_RETRY_DELAYS_MS = [1000, 3000];

function removeRetiredQueueItems(
  serverId: string,
  publisherId: string,
  snapshot: SharedQueueSnapshot,
) {
  const retired = snapshot.retired?.filter((item) => item.sourceId === publisherId) ?? [];
  const store = useSessionStore.getState();
  const queues = store.sessions[serverId]?.queuedMessages;
  if (!retired.length || !queues) return;
  const next = new Map(queues);
  let changed = false;
  for (const item of retired) {
    const queue = next.get(item.agentId);
    if (!queue) continue;
    const filtered = queue.filter((message) => message.id !== item.id);
    if (filtered.length !== queue.length) {
      changed = true;
      if (filtered.length) next.set(item.agentId, filtered);
      else next.delete(item.agentId);
    }
  }
  if (changed) store.setQueuedMessages(serverId, next);
}

/** Recovery must see host retirements before it can send a retained local request. */
export function readSynchronizedQueueItem(serverId: string, agentId: string, itemId: string) {
  const host = useSharedQueueStore.getState().hosts[serverId];
  return {
    ready: host?.status === "synced",
    entry: host?.entries.find(
      (entry) =>
        entry.sourceId === host.sourceId && entry.agentId === agentId && entry.id === itemId,
    ),
  };
}

export function applySharedQueueResponse(
  serverId: string,
  client: DaemonClient,
  snapshot: SharedQueueSnapshot,
) {
  const publisherId = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
  if (!publisherId || useSessionStore.getState().sessions[serverId]?.client !== client) return;
  removeRetiredQueueItems(serverId, publisherId, snapshot);
  const { revision, entries, retired } = snapshot;
  updateSharedQueue(serverId, { revision, entries, retired });
}

export interface SharedQueueStageItem {
  id: string;
  text: string;
  taskMode?: PromptTaskModeId;
  attachments: readonly unknown[];
}

export interface SharedQueueStagePayload {
  images: Array<{ data: string; mimeType: string }>;
  attachments: NonNullable<Parameters<DaemonClient["stageSharedQueueItem"]>[0]["attachments"]>;
}

/** Mirrors summaries, never files or executable submissions. One publisher owns each host connection. */
export function mountSharedQueue(input: {
  client: Pick<
    DaemonClient,
    | "listSharedQueue"
    | "publishSharedQueue"
    | "on"
    | "subscribeConnectionStatus"
    | "getLastServerInfoMessage"
  > & {
    cancelSharedQueue?: DaemonClient["cancelSharedQueue"];
    stageSharedQueueItem?: DaemonClient["stageSharedQueueItem"];
  };
  serverId: string;
  sourceLabel: string | Promise<string> | (() => Promise<string>);
  sourceId: Promise<string>;
  /** Recheck eligible local requests after retirement reconciliation/publication. */
  onSynchronized?: () => void;
  /** Builds the validated wire payload for a queued item carrying attachments. */
  prepareStage?: (
    item: SharedQueueStageItem,
    agentId: string,
  ) => Promise<SharedQueueStagePayload | null>;
}): () => void {
  const { client, serverId, sourceLabel, sourceId, prepareStage, onSynchronized } = input;
  let disposed = false;
  let online = false;
  let running = false;
  let dirty = false;
  let generation = 0;
  let currentSourceId: string | undefined;
  let deviceLabel: string | undefined;
  const readSourceLabel = () =>
    typeof sourceLabel === "function" ? sourceLabel() : Promise.resolve(sourceLabel);
  const identity = Promise.all([sourceId, readSourceLabel()]).then(([id, label]) => {
    currentSourceId = id;
    deviceLabel = label;
    if (!disposed) updateSharedQueue(serverId, { sourceId: id, sourceLabel: label });
    return { id, label };
  });
  void identity.catch(() => {
    if (!disposed) updateSharedQueue(serverId, { status: "error" });
  });
  const published = new Set<string>();
  const confirmed = new Map<string, Set<string>>();
  const staged = new Set<string>();
  // Items currently being prepared/staged. Prevents a concurrent flush from
  // duplicating an in-flight upload before `staged` records the accepted result.
  const inFlight = new Set<string>();
  // Failed staging attempts per item. A screenshot that cannot be staged retries quickly,
  // then stops blocking delivery so the originating device sends it instead.
  const stageFailures = new Map<string, { agentId: string; itemId: string; count: number }>();
  const retryTimers = new Set<ReturnType<typeof setTimeout>>();
  const read = () => useSessionStore.getState().sessions[serverId]?.queuedMessages;
  let previous = read();
  const isCurrent = (current: number) => !disposed && generation === current;
  function reconcileRetired(publisherId: string, snapshot: SharedQueueSnapshot) {
    const retired = snapshot.retired?.filter((item) => item.sourceId === publisherId) ?? [];
    if (!retired.length) return;
    for (const item of retired) confirmed.get(item.agentId)?.delete(item.id);
    removeRetiredQueueItems(serverId, publisherId, snapshot);
  }
  async function cancelRemovedItems(
    current: number,
    publisherId: string,
    agentId: string,
    items: readonly SharedQueueStageItem[],
  ) {
    if (!client.cancelSharedQueue) throw new Error("SHARED_QUEUE_CANCEL_UNAVAILABLE");
    const seen = confirmed.get(agentId);
    for (const id of seen ?? []) {
      if (items.some((item) => item.id === id)) continue;
      const removed = await client.cancelSharedQueue(publisherId, agentId, id);
      if (!isCurrent(current)) return false;
      seen?.delete(id);
      reconcileRetired(publisherId, removed);
      updateSharedQueue(serverId, { ...removed, sourceId: publisherId });
    }
    return true;
  }
  async function publishCurrent(current: number) {
    const { id: publisherId } = await identity;
    const label = await readSourceLabel();
    if (!isCurrent(current)) return false;
    deviceLabel = label;
    updateSharedQueue(serverId, { sourceLabel: label });
    const local = read();
    const merge = client.getLastServerInfoMessage()?.features?.sharedPendingQueueMerge === true;
    const agents = new Set([...published, ...confirmed.keys(), ...(local?.keys() ?? [])]);
    for (const agentId of agents) {
      const items = local?.get(agentId) ?? [];
      if (items.length > 100) throw new Error("SHARED_QUEUE_LIMIT");
      if (merge) {
        if (!(await cancelRemovedItems(current, publisherId, agentId, items))) return false;
        if (!items.length) continue;
      }
      const summaries = items.map((item) => ({
        id: item.id,
        text: buildTaskModePrompt({ mode: item.taskMode ?? "agent", text: item.text }),
        ...(item.taskMode ? { taskMode: item.taskMode } : {}),
        attachmentCount: Math.min(item.attachments.length, 1000),
      }));
      const result = await (merge
        ? client.publishSharedQueue(agentId, label, summaries, publisherId, "merge")
        : client.publishSharedQueue(agentId, label, summaries, publisherId));
      if (!isCurrent(current)) return false;
      reconcileRetired(publisherId, result);
      if (merge) {
        const seen = confirmed.get(agentId) ?? new Set<string>();
        for (const item of items) seen.add(item.id);
        confirmed.set(agentId, seen);
      }
      if (items.length) published.add(agentId);
      else published.delete(agentId);
      updateSharedQueue(serverId, { ...result, sourceId: publisherId });
    }
    void stagePending(current, publisherId, label);
    return true;
  }
  function recordStageFailure(
    current: number,
    itemKey: string,
    agentId: string,
    itemId: string,
    permanent: boolean,
  ) {
    if (!isCurrent(current)) return;
    const count = (stageFailures.get(itemKey)?.count ?? 0) + 1;
    stageFailures.set(itemKey, { agentId, itemId, count });
    if (permanent || count > STAGE_RETRY_DELAYS_MS.length) {
      markStagingFailed(serverId, agentId, itemId);
      if (online) onSynchronized?.();
      return;
    }
    const timer = setTimeout(
      () => {
        retryTimers.delete(timer);
        if (!isCurrent(current) || !online) return;
        dirty = true;
        void flush();
      },
      STAGE_RETRY_DELAYS_MS[count - 1],
    );
    retryTimers.add(timer);
  }
  // eslint-disable-next-line complexity -- Per-item prepare/stage with in-flight, removal and capability guards.
  async function stagePending(current: number, publisherId: string, label: string): Promise<void> {
    const stage = client.stageSharedQueueItem;
    if (!prepareStage || !stage) return;
    if (client.getLastServerInfoMessage()?.features?.sharedPendingQueueAttachments !== true) return;
    const local = read();
    const present = new Set<string>();
    for (const [agentId, items] of local ?? []) {
      for (const item of items) {
        if (item.attachments.length === 0) continue;
        const itemKey = `${agentId}:${item.id}`;
        present.add(itemKey);
        if (
          staged.has(itemKey) ||
          inFlight.has(itemKey) ||
          isStagingFailed(serverId, agentId, item.id)
        )
          continue;
        inFlight.add(itemKey);
        try {
          const payload = await prepareStage(item, agentId);
          if (!isCurrent(current)) continue;
          // The host cannot hold this payload (for example images need a device review),
          // so retrying cannot help.
          if (!payload) {
            recordStageFailure(current, itemKey, agentId, item.id, true);
            continue;
          }
          // A removed or replaced local item must not be staged after preparation.
          const stillQueued = (read()?.get(agentId) ?? []).includes(item);
          if (!stillQueued) continue;
          // Preserve the client receiver: the real DaemonClient method calls
          // `this.sendCorrelatedSessionRequest`, so a detached call throws.
          const result = await stage.call(client, {
            agentId,
            itemId: item.id,
            sourceLabel: label,
            text: buildTaskModePrompt({ mode: item.taskMode ?? "agent", text: item.text }),
            ...(item.taskMode ? { taskMode: item.taskMode } : {}),
            sourceId: publisherId,
            ...(payload.images.length > 0 ? { images: payload.images } : {}),
            ...(payload.attachments.length > 0 ? { attachments: payload.attachments } : {}),
          });
          if (result?.accepted) {
            staged.add(itemKey);
            stageFailures.delete(itemKey);
          } else {
            recordStageFailure(current, itemKey, agentId, item.id, false);
          }
          if (isCurrent(current) && online) onSynchronized?.();
        } catch {
          recordStageFailure(current, itemKey, agentId, item.id, false);
        } finally {
          inFlight.delete(itemKey);
        }
      }
    }
    for (const itemKey of staged) if (!present.has(itemKey)) staged.delete(itemKey);
    for (const [itemKey, failure] of stageFailures) {
      if (present.has(itemKey) || inFlight.has(itemKey)) continue;
      stageFailures.delete(itemKey);
      clearStagingFailed(serverId, failure.agentId, failure.itemId);
    }
  }
  async function flush() {
    if (running || !online || disposed) return;
    running = true;
    const current = generation;
    try {
      const { id, label } = await identity;
      if (!isCurrent(current)) return;
      const snapshot = await client.listSharedQueue();
      if (!isCurrent(current)) return;
      reconcileRetired(id, snapshot);
      updateSharedQueue(serverId, {
        ...snapshot,
        sourceId: id,
        sourceLabel: label,
        status: "syncing",
      });
      while (dirty) {
        if (!online || !isCurrent(current)) break;
        dirty = false;
        if (!(await publishCurrent(current))) return;
      }
      if (isCurrent(current)) {
        updateSharedQueue(serverId, { status: "synced" });
        onSynchronized?.();
      }
    } catch {
      if (isCurrent(current)) updateSharedQueue(serverId, { status: "error" });
    } finally {
      running = false;
      if (generation !== current && online && !disposed) void flush();
    }
  }
  const unwatch = useSessionStore.subscribe(() => {
    const next = read();
    if (next === previous) return;
    previous = next;
    dirty = true;
    void flush();
  });
  const unlisten = client.on("shared_queue_update", (message) => {
    if (!disposed && online) {
      const current = generation;
      updateSharedQueue(serverId, message.payload);
      void identity
        .then(({ id }) => {
          if (isCurrent(current) && online) {
            reconcileRetired(id, message.payload);
            onSynchronized?.();
          }
          return undefined;
        })
        .catch(() => {});
    }
  });
  function resetStageFailures() {
    for (const timer of retryTimers) clearTimeout(timer);
    retryTimers.clear();
    stageFailures.clear();
    clearStagingFailuresForHost(serverId);
  }
  const unstatus = client.subscribeConnectionStatus((state) => {
    generation++;
    resetStageFailures();
    online =
      state.status === "connected" &&
      client.getLastServerInfoMessage()?.features?.sharedPendingQueue === true;
    clearSharedQueue(serverId);
    updateSharedQueue(serverId, { sourceId: currentSourceId, sourceLabel: deviceLabel });
    const status = online ? ("syncing" as const) : ("unsupported" as const);
    if (state.status !== "connected") {
      updateSharedQueue(serverId, { status: "offline" });
    } else {
      updateSharedQueue(serverId, { status });
    }
    if (online) {
      dirty = true;
      void flush();
    }
  });
  const heartbeat = setInterval(() => {
    if (online) {
      dirty = true;
      void flush();
    }
  }, 20000);
  return () => {
    disposed = true;
    generation++;
    clearInterval(heartbeat);
    resetStageFailures();
    unwatch();
    unlisten();
    unstatus();
    clearSharedQueue(serverId);
  };
}
