import {
  ConnectedBuildResponseSchema,
  ConnectedBuildActionSchema,
  type ConnectedBuildAction,
  type ConnectedBuildResult,
  type ConnectedBuildRequest,
  ConnectedBuildWatchEventSchema,
  type ConnectedBuildWatchEvent,
  type ConnectedBuildPeer,
} from "@getpaseo/protocol/connected-build";

export interface ConnectedBuildClientOptions {
  supported(): boolean;
  liveSupported?(): boolean;
  subscribe?(listener: (message: unknown) => void): () => void;
  request(input: Omit<ConnectedBuildRequest, "requestId">): Promise<unknown>;
}
export interface ConnectedBuildClient {
  watch(
    input: { workspaceId: string; snapshotId: string },
    listener: (event: ConnectedBuildWatchEvent["payload"]) => void,
  ): Promise<ConnectedBuildWatchHandle>;
  request(input: {
    workspaceId: string;
    action: ConnectedBuildAction;
  }): Promise<ConnectedBuildResult>;
}
export interface ConnectedBuildWatchHandle {
  watchId: string;
  source: ConnectedBuildPeer;
  target: ConnectedBuildPeer;
  digest: string;
  sequence: number;
  acknowledge(sequence: number): Promise<void>;
  close(): Promise<void>;
}
export function createConnectedBuildClient(
  options: ConnectedBuildClientOptions,
): ConnectedBuildClient {
  const client: ConnectedBuildClient = {
    async request(input) {
      if (!options.supported()) throw new Error("CONNECTED_BUILD_UNAVAILABLE");
      const action = ConnectedBuildActionSchema.parse(input.action);
      if (
        (action.kind.startsWith("watch-") ||
          (action.kind === "commit" && action.includeLiveSync)) &&
        options.liveSupported?.() !== true
      )
        throw new Error("CONNECTED_BUILD_UNAVAILABLE");
      const response = await options.request({
        type: "connected.build.request",
        workspaceId: input.workspaceId,
        action,
      });
      // The injected correlated sender returns the normal response payload.
      const parsed = ConnectedBuildResponseSchema.shape.payload.safeParse(response);
      if (!parsed.success || parsed.data.workspaceId !== input.workspaceId)
        throw new Error("CONNECTED_BUILD_INVALID");
      const result = parsed.data.result;
      const wrongSnapshot =
        "snapshotId" in action && "snapshotId" in result && action.snapshotId !== result.snapshotId;
      const wrongTransfer =
        "transferId" in action && "transferId" in result && action.transferId !== result.transferId;
      const wrongFile =
        action.kind === "read" &&
        result.kind === "bytes" &&
        (action.path !== result.path || action.offset !== result.offset);
      if (wrongSnapshot || wrongTransfer || wrongFile) throw new Error("CONNECTED_BUILD_INVALID");
      return result;
    },
    async watch(input, listener) {
      if (options.liveSupported?.() !== true || !options.subscribe)
        throw new Error("CONNECTED_BUILD_UNAVAILABLE");
      let handle: ConnectedBuildWatchHandle | undefined;
      let closed = false;
      let latest = 0;
      let overflow = false;
      const early = new Map<string, ConnectedBuildWatchEvent["payload"]>();
      function deliver(event: ConnectedBuildWatchEvent["payload"]) {
        if (
          !handle ||
          closed ||
          event.subscriptionId !== handle.watchId ||
          event.workspaceId !== input.workspaceId ||
          event.sequence <= latest
        )
          return;
        const same = (a: ConnectedBuildPeer, b: ConnectedBuildPeer) =>
          a.serverId === b.serverId &&
          a.workspaceId === b.workspaceId &&
          a.projectId === b.projectId;
        if (!same(event.source, handle.source) || !same(event.target, handle.target)) return;
        latest = event.sequence;
        listener(event);
      }
      const unsubscribe = options.subscribe((raw) => {
        const parsed = ConnectedBuildWatchEventSchema.safeParse(raw);
        if (!parsed.success || parsed.data.payload.workspaceId !== input.workspaceId) return;
        const event = parsed.data.payload;
        if (handle) deliver(event);
        else if (early.size < 8 || early.has(event.subscriptionId))
          early.set(event.subscriptionId, event);
        else overflow = true;
      });
      try {
        const result = await client.request({
          workspaceId: input.workspaceId,
          action: { kind: "watch-start", snapshotId: input.snapshotId, includeLiveSync: true },
        });
        if (result.kind !== "watching")
          throw new Error(result.kind === "failed" ? result.code : "CONNECTED_BUILD_INVALID");
        handle = {
          ...result,
          async acknowledge(sequence) {
            if (closed || !handle || sequence > latest) return;
            const ack = await client.request({
              workspaceId: input.workspaceId,
              action: { kind: "watch-ack", watchId: handle.watchId, sequence },
            });
            if (ack.kind === "failed") throw new Error(ack.code);
          },
          async close() {
            if (closed || !handle) return;
            closed = true;
            unsubscribe();
            const stop = await client.request({
              workspaceId: input.workspaceId,
              action: { kind: "watch-stop", watchId: handle.watchId },
            });
            if (stop.kind === "failed") throw new Error(stop.code);
          },
        };
        if (overflow) {
          await handle.close();
          throw new Error("CONNECTED_BUILD_LIMIT");
        }
        for (const event of early.values()) deliver(event);
        return handle;
      } catch (error) {
        closed = true;
        unsubscribe();
        throw error;
      }
    },
  };
  return client;
}
