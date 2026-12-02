import {
  FileGitStatusSnapshotSchema,
  MAX_FILE_GIT_STATUS_BYTES,
  type FileGitStatusSnapshot,
  type FileGitStatusSubscriptionPayload,
} from "@getpaseo/protocol/file-git-status";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export type FileGitStatusClient = Pick<DaemonClient, "observeCheckoutFileStatus">;
export interface FileGitFeedState {
  phase: "loading" | "ready" | "unavailable" | "denied";
  snapshot: FileGitStatusSnapshot | null;
}
const initialState: FileGitFeedState = { phase: "loading", snapshot: null };

function denied(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; error?: unknown; message?: unknown };
  return [candidate.code, candidate.error, candidate.message].some(
    (value) =>
      typeof value === "string" &&
      /(?:DENIED|REVOKED|FORBIDDEN|UNAUTHORIZED|PERMISSION)/u.test(value),
  );
}

function sameCwd(left: string, right: string, style: FileGitStatusSnapshot["pathStyle"]) {
  return style === "windows"
    ? left.replaceAll("\\", "/") === right.replaceAll("\\", "/")
    : left === right;
}

/** Lazy transport owner. Creating a feed never starts an RPC. */
export function createFileGitStatusFeed(client: FileGitStatusClient, cwd: string) {
  let state = initialState;
  let generation = 0;
  let subscription: ReturnType<FileGitStatusClient["observeCheckoutFileStatus"]> | null = null;
  let stopObserver: (() => void) | null = null;
  let cancellation: AbortController | null = null;
  const listeners = new Set<() => void>();
  function publish(next: FileGitFeedState) {
    state = next;
    for (const listener of listeners) listener();
  }
  function stop() {
    generation += 1;
    stopObserver?.();
    stopObserver = null;
    cancellation?.abort();
    cancellation = null;
    const previous = subscription;
    subscription = null;
    if (previous) void previous.release().catch(() => {});
  }
  function start() {
    stop();
    const epoch = generation;
    cancellation = new AbortController();
    publish({ phase: "loading", snapshot: state.snapshot });
    const failed = (error: unknown) => {
      if (generation !== epoch) return;
      const isDenied = denied(error);
      publish({
        phase: isDenied ? "denied" : "unavailable",
        snapshot: isDenied ? null : state.snapshot,
      });
      stop();
    };
    const accept = (payload: FileGitStatusSubscriptionPayload) => {
      if (generation !== epoch) return;
      const parsed = FileGitStatusSnapshotSchema.safeParse(payload);
      if (
        !parsed.success ||
        !sameCwd(parsed.data.cwd, cwd, parsed.data.pathStyle) ||
        new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > MAX_FILE_GIT_STATUS_BYTES
      ) {
        failed(new Error("FILE_GIT_STATUS_UNAVAILABLE"));
        return;
      }
      const snapshot = parsed.data;
      if (snapshot.state === "unavailable") {
        publish({ phase: "unavailable", snapshot: state.snapshot });
      } else publish({ phase: "ready", snapshot });
    };
    try {
      const observation = client.observeCheckoutFileStatus(cwd, { signal: cancellation.signal });
      subscription = observation;
      const unsubscribe = observation.subscribe({
        snapshot: accept,
        update: (message) => {
          if (
            message.type === "checkout.file_status.ended" &&
            message.payload.subscriptionId === observation.subscriptionId
          ) {
            failed({ code: message.payload.code });
            return;
          }
          if (
            message.type === "checkout.file_status.update" &&
            message.payload.subscriptionId === observation.subscriptionId
          )
            accept(message.payload);
        },
        error: failed,
      });
      if (generation === epoch) stopObserver = unsubscribe;
      else unsubscribe();
      // subscribe owns initial delivery and reconnect snapshots; ready only reports failure.
      void observation.ready.catch(failed);
    } catch (error) {
      failed(error);
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
    refresh() {
      if (listeners.size > 0) start();
    },
  };
}

type Feed = ReturnType<typeof createFileGitStatusFeed>;
interface SharedFeed {
  feed: Feed;
  consumers: number;
}
const feeds = new WeakMap<FileGitStatusClient, Map<string, SharedFeed>>();

/** Shared only within the same live SDK client and explicit authority scope. */
export function sharedFileGitStatusFeed(
  client: FileGitStatusClient,
  key: string,
  cwd: string,
): Feed {
  let byScope = feeds.get(client);
  if (!byScope) {
    byScope = new Map();
    feeds.set(client, byScope);
  }
  const registry = byScope;
  // Each mounted caller can retain its own last known data while inactive. Only
  // active callers live in the registry; a resumed caller joins the current owner.
  let currentFeed = createFileGitStatusFeed(client, cwd);
  return {
    getSnapshot: () => currentFeed.getSnapshot(),
    refresh: () => currentFeed.refresh(),
    subscribe(listener) {
      let owner = registry.get(key);
      if (!owner) {
        owner = { feed: createFileGitStatusFeed(client, cwd), consumers: 0 };
        registry.set(key, owner);
      }
      const acquired = owner;
      currentFeed = acquired.feed;
      acquired.consumers += 1;
      const stop = acquired.feed.subscribe(listener);
      return () => {
        stop();
        acquired.consumers -= 1;
        if (acquired.consumers === 0 && registry.get(key) === acquired) registry.delete(key);
      };
    },
  };
}
