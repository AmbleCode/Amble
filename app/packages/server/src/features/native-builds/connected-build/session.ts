import {
  ConnectedBuildRequestSchema,
  type ConnectedBuildResponse,
  type ConnectedBuildAction,
  type ConnectedBuildResult,
} from "@getpaseo/protocol/connected-build";
import type { ConnectedBuildAuthority } from "./types.js";
import type { ConnectedBuildService } from "./service.js";
import type {
  SessionDelivery,
  OwnedSubscription,
} from "../../../server/session/owned-subscriptions/index.js";
import { ConnectedBuildError } from "./policy.js";

export interface ConnectedBuildSessionOptions {
  service: ConnectedBuildService;
  authority(workspaceId: string): Promise<ConnectedBuildAuthority | null>;
  emit(message: ConnectedBuildResponse): void;
  delivery?: Pick<SessionDelivery, "begin" | "currentSource">;
  liveSupported?(): boolean;
  watchCreated?(input: {
    source: object;
    watchId: string;
    workspaceId: string;
  }): (() => void) | void;
}
export function createConnectedBuildSession(options: ConnectedBuildSessionOptions) {
  const lifetime = new AbortController();
  const tasks = new Set<Promise<void>>();
  type Watch = Awaited<ReturnType<ConnectedBuildService["watchSource"]>>;
  const watches = new Map<
    string,
    { workspaceId: string; owner: OwnedSubscription; ready: Promise<Watch> }
  >();
  async function watchAction(
    workspaceId: string,
    action: ConnectedBuildAction,
    authority: ConnectedBuildAuthority,
  ): Promise<ConnectedBuildResult> {
    const delivery = options.delivery;
    if (!delivery || options.liveSupported?.() !== true)
      return { kind: "failed", code: "CONNECTED_BUILD_UNAVAILABLE" };
    if (action.kind !== "watch-start") {
      if (action.kind !== "watch-ack" && action.kind !== "watch-stop")
        return { kind: "failed", code: "CONNECTED_BUILD_INVALID" };
      const entry = watches.get(action.watchId);
      if (
        !entry ||
        entry.workspaceId !== workspaceId ||
        entry.owner.source !== delivery.currentSource
      )
        return { kind: "failed", code: "CONNECTED_BUILD_DENIED" };
      if (action.kind === "watch-stop") await entry.owner.release();
      else (await entry.ready).acknowledge(action.sequence);
      return { kind: "cancelled" };
    }
    if (watches.size >= 2) return { kind: "failed", code: "CONNECTED_BUILD_LIMIT" };
    let releasePolicy: (() => void) | void;
    const owner = delivery.begin("connected-build-live", undefined, async (id) => {
      const entry = watches.get(id);
      try {
        const watch = entry ? await entry.ready.catch(() => null) : null;
        await watch?.close();
      } finally {
        watches.delete(id);
        if (typeof releasePolicy === "function") releasePolicy();
        releasePolicy = undefined;
      }
    });
    try {
      releasePolicy = options.watchCreated?.({
        source: owner.source,
        watchId: owner.id,
        workspaceId,
      });
    } catch {
      await owner.release();
      return { kind: "failed", code: "CONNECTED_BUILD_DENIED" };
    }
    let binding: Watch | undefined;
    const early: Parameters<Parameters<ConnectedBuildService["watchSource"]>[2]>[0][] = [];
    const send = async (event: (typeof early)[number]) => {
      if (!binding) {
        if (early.length < 2) early.push(event);
        return;
      }
      const allowed = await authority.authorize();
      if (
        !allowed ||
        owner.signal.aborted ||
        authority.signal.aborted ||
        lifetime.signal.aborted ||
        !authority.current()
      ) {
        void owner.release().catch(() => undefined);
        return;
      }
      owner.emit({
        type: "connected.build.watch",
        payload: {
          subscriptionId: owner.id,
          workspaceId,
          source: binding.source,
          target: binding.target,
          ...event,
        },
      });
    };
    const ready = options.service.watchSource(
      { workspaceId, snapshotId: action.snapshotId },
      {
        ...authority,
        signal: AbortSignal.any([authority.signal, lifetime.signal, owner.signal]),
      },
      send,
    );
    watches.set(owner.id, { owner, workspaceId, ready });
    try {
      binding = await ready;
      for (const event of early) await send(event);
      return {
        kind: "watching",
        watchId: owner.id,
        source: binding.source,
        target: binding.target,
        digest: binding.digest,
        sequence: binding.sequence,
      };
    } catch (error) {
      await owner.release().catch(() => undefined);
      return {
        kind: "failed",
        code: error instanceof ConnectedBuildError ? error.code : "CONNECTED_BUILD_UNAVAILABLE",
      };
    }
  }
  const handle = async (message: unknown) => {
    const parsed = ConnectedBuildRequestSchema.safeParse(message);
    if (!parsed.success) return;
    const request = parsed.data;
    // Preserve arrival order through asynchronous authority checks, including cancellation.
    const sequence = options.service.reserveRequestSequence();
    let authority: ConnectedBuildAuthority | null = null;
    let result: ConnectedBuildResponse["payload"]["result"] = {
      kind: "failed",
      code: "CONNECTED_BUILD_DENIED",
    };
    try {
      authority = await options.authority(request.workspaceId);
      if (
        authority &&
        !lifetime.signal.aborted &&
        authority.current() &&
        (await authority.authorize())
      ) {
        if (
          request.action.kind === "commit" &&
          request.action.includeLiveSync &&
          options.liveSupported?.() !== true
        ) {
          result = { kind: "failed", code: "CONNECTED_BUILD_UNAVAILABLE" };
        } else if (request.action.kind.startsWith("watch-")) {
          result = await watchAction(request.workspaceId, request.action, authority);
        } else {
          result = await options.service.request(
            request,
            { ...authority, signal: AbortSignal.any([authority.signal, lifetime.signal]) },
            sequence,
          );
        }
        const allowed = await authority.authorize();
        if (
          !allowed ||
          lifetime.signal.aborted ||
          authority.signal.aborted ||
          !authority.current()
        ) {
          if (result.kind === "watching")
            await watches
              .get(result.watchId)
              ?.owner.release()
              .catch(() => undefined);
          result = { kind: "failed", code: "CONNECTED_BUILD_DENIED" };
        }
      }
    } catch {
      result = { kind: "failed", code: "CONNECTED_BUILD_DENIED" };
    }
    if (!lifetime.signal.aborted)
      options.emit({
        type: "connected.build.response",
        payload: { requestId: request.requestId, workspaceId: request.workspaceId, result },
      });
  };
  return {
    dispatch(message: unknown): Promise<void> | undefined {
      if (
        !message ||
        typeof message !== "object" ||
        !("type" in message) ||
        message.type !== "connected.build.request"
      )
        return undefined;
      const task = handle(message);
      tasks.add(task);
      void task.finally(() => tasks.delete(task));
      return task;
    },
    revoke() {
      lifetime.abort();
      for (const entry of watches.values()) void entry.owner.release().catch(() => undefined);
    },
    async dispose() {
      lifetime.abort();
      await Promise.allSettled([...watches.values()].map((entry) => entry.owner.release()));
      await Promise.allSettled(tasks);
    },
  };
}
