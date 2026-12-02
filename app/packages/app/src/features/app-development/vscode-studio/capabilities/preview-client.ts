import type { RemoteStudioBridge } from "../../app-preview/contracts/index";
import {
  PREVIEW_MAX_PENDING_REQUESTS,
  PREVIEW_REQUEST_TIMEOUT_MS,
  StudioPreviewEndedSchema,
  StudioPreviewFailureSchema,
  StudioPreviewRequestSchema,
  StudioPreviewResultSchema,
  matchesPreviewIdentity,
  previewEnvelope,
  previewError,
  type StudioPreviewIdentity,
  type StudioPreviewPost,
  type StudioPreviewRequest,
  type StudioPreviewResult,
} from "./protocol";

export interface StudioPreviewClientDependencies {
  identity: StudioPreviewIdentity;
  postMessage: StudioPreviewPost;
  subscribe(listener: (message: unknown) => void): () => void;
  selectedServerId(): string | null;
  isConnected(): boolean;
}

/** Private authority never enters this image/input-only RemoteStudioBridge. */
export function createStudioPreviewClient(
  deps: StudioPreviewClientDependencies,
): RemoteStudioBridge & { dispose(): void } {
  const identity = Object.freeze({ ...deps.identity });
  const base = previewEnvelope(identity);
  let disposed = false;
  let nextRequest = 0;
  const viewers = new Map<string, { serverId: string; delay: number; ended?: string }>();
  const pending = new Map<
    string,
    {
      operation: StudioPreviewRequest["operation"];
      viewerId?: string;
      resolve(value: StudioPreviewResult): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const post = (message: StudioPreviewRequest) => {
    try {
      // This injected VS Code host port has no browser targetOrigin parameter.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      return Promise.resolve(deps.postMessage(message)).then((accepted) => {
        if (accepted === false) throw previewError("PREVIEW_DISCONNECTED");
        return undefined;
      });
    } catch {
      return Promise.reject(previewError("PREVIEW_DISCONNECTED"));
    }
  };
  const cancel = (requestId: string) => {
    void post({
      ...base,
      kind: "request",
      requestId: `request_${++nextRequest}`,
      operation: "cancel",
      cancelledRequestId: requestId,
    }).catch(() => {});
  };
  const request = (fields: Record<string, unknown>): Promise<StudioPreviewResult> => {
    if (disposed || !deps.isConnected())
      return Promise.reject(previewError("PREVIEW_DISCONNECTED"));
    if (pending.size >= PREVIEW_MAX_PENDING_REQUESTS)
      return Promise.reject(previewError("PREVIEW_BUFFER_LIMIT"));
    const parsed = StudioPreviewRequestSchema.safeParse({
      ...base,
      kind: "request",
      requestId: `request_${++nextRequest}`,
      ...fields,
    });
    if (!parsed.success) return Promise.reject(previewError("PREVIEW_ACCESS_DENIED"));
    const message = parsed.data;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(message.requestId);
        cancel(message.requestId);
        reject(previewError("PREVIEW_CONNECTION_TIMEOUT"));
      }, PREVIEW_REQUEST_TIMEOUT_MS);
      pending.set(message.requestId, {
        operation: message.operation,
        ...("viewerId" in message ? { viewerId: message.viewerId } : {}),
        resolve,
        reject,
        timer,
      });
      void post(message).catch(() => {
        const owned = pending.get(message.requestId);
        if (!owned) return;
        pending.delete(message.requestId);
        clearTimeout(owned.timer);
        reject(previewError("PREVIEW_DISCONNECTED"));
      });
    });
  };
  const assertViewer = (viewerId: string) => {
    const viewer = viewers.get(viewerId);
    if (disposed || !viewer || viewer.ended || viewer.serverId !== deps.selectedServerId())
      throw previewError(viewer?.ended ?? "PREVIEW_ACCESS_REVOKED");
    if (!deps.isConnected()) throw previewError("PREVIEW_DISCONNECTED");
    return viewer;
  };
  const unsubscribe = deps.subscribe((raw) => {
    if (disposed || !matchesPreviewIdentity(raw, identity)) return;
    const ended = StudioPreviewEndedSchema.safeParse(raw);
    if (ended.success) {
      const viewer = viewers.get(ended.data.viewerId);
      if (viewer) viewer.ended = ended.data.code;
      for (const [requestId, owned] of pending)
        if (owned.viewerId === ended.data.viewerId) {
          pending.delete(requestId);
          clearTimeout(owned.timer);
          cancel(requestId);
          owned.reject(previewError(ended.data.code));
        }
      return;
    }
    const requestId = typeof raw.requestId === "string" ? raw.requestId : "";
    const owned = pending.get(requestId);
    if (!owned) return;
    const result = StudioPreviewResultSchema.safeParse(raw);
    const failed = StudioPreviewFailureSchema.safeParse(raw);
    pending.delete(requestId);
    clearTimeout(owned.timer);
    if (failed.success) owned.reject(previewError(failed.data.code));
    else if (!result.success || result.data.operation !== owned.operation)
      owned.reject(previewError("PREVIEW_ACCESS_DENIED"));
    else owned.resolve(result.data);
  });
  const bridge: RemoteStudioBridge & { dispose(): void } = {
    async open({ serverId, target, initialPath }) {
      if (serverId !== deps.selectedServerId()) throw previewError("PREVIEW_ACCESS_DENIED");
      const result = await request({
        operation: "open",
        serverId,
        target,
        ...(initialPath ? { initialPath } : {}),
      });
      if (result.operation !== "open") throw previewError("PREVIEW_ACCESS_DENIED");
      if (disposed || serverId !== deps.selectedServerId() || !deps.isConnected()) {
        void post({
          ...base,
          kind: "request",
          requestId: `request_${++nextRequest}`,
          operation: "close",
          viewerId: result.value.viewerId,
        }).catch(() => {});
        throw previewError("PREVIEW_ACCESS_REVOKED");
      }
      viewers.set(result.value.viewerId, { serverId, delay: result.value.frameDelayMs });
      return {
        viewerId: result.value.viewerId,
        url: "about:blank",
        partition: `amble-rendered-${result.value.viewerId}`,
      };
    },
    async close({ viewerId }) {
      if (!viewers.has(viewerId)) return;
      viewers.delete(viewerId);
      if (!disposed && deps.isConnected()) await request({ operation: "close", viewerId });
    },
    async state({ viewerId }) {
      assertViewer(viewerId);
      const result = await request({ operation: "state", viewerId });
      assertViewer(viewerId);
      if (result.operation !== "state") throw previewError("PREVIEW_ACCESS_DENIED");
      return result.value;
    },
    async keepRunning({ viewerId }) {
      assertViewer(viewerId);
      const result = await request({ operation: "keepRunning", viewerId });
      assertViewer(viewerId);
      if (result.operation !== "keepRunning") throw previewError("PREVIEW_ACCESS_DENIED");
      return result.value;
    },
    async renderedFrame({ viewerId }) {
      assertViewer(viewerId);
      const result = await request({ operation: "frame", viewerId });
      assertViewer(viewerId);
      if (result.operation !== "frame") throw previewError("PREVIEW_ACCESS_DENIED");
      return Uint8Array.from(result.value);
    },
    async renderedInput({ viewerId, event }) {
      assertViewer(viewerId);
      await request({ operation: "input", viewerId, event });
      assertViewer(viewerId);
    },
    renderedFrameDelayMs(viewerId) {
      return viewers.get(viewerId)?.delay ?? 50;
    },
    dispose() {
      if (disposed) return;
      for (const requestId of pending.keys()) cancel(requestId);
      for (const viewerId of viewers.keys())
        void post({
          ...base,
          kind: "request",
          requestId: `request_${++nextRequest}`,
          operation: "close",
          viewerId,
        }).catch(() => {});
      disposed = true;
      unsubscribe();
      viewers.clear();
      for (const owned of pending.values()) {
        clearTimeout(owned.timer);
        owned.reject(previewError("PREVIEW_DISCONNECTED"));
      }
      pending.clear();
    },
  };
  return bridge;
}
