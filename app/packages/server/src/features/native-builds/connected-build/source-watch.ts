import path from "node:path";
import type { ConnectedBuildDiagnosticCode } from "@getpaseo/protocol/connected-build";
import type {
  FileObserver,
  FileObserverSubscription,
  FileChange,
} from "../../../server/file-observer/index.js";
import { exclusionKind } from "./policy.js";

export interface ConnectedSourceWatch {
  acknowledge(sequence: number): void;
  close(): Promise<void>;
}
export async function createConnectedSourceWatch(input: {
  root: string;
  ignoredRoots: string[];
  observer: Pick<FileObserver, "subscribe">;
  signal: AbortSignal;
  authorize(): Promise<void>;
  subscribeScopeChanges?(listener: () => void): () => void;
  emit(event: {
    sequence: number;
    state: "changed" | "paused";
    code?: ConnectedBuildDiagnosticCode;
  }): Promise<void>;
}): Promise<ConnectedSourceWatch> {
  let closed = false;
  let sequence = 0;
  let outstanding = 0;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstDirty = 0;
  let subscription: FileObserverSubscription | undefined;
  let pending = Promise.resolve();
  let queued = 0;
  let overloaded = false;
  let cleanup: Promise<void> | undefined;
  const ignored = new Set(input.ignoredRoots);
  let unlisten = () => {};
  const close = (): Promise<void> => {
    closed = true;
    input.signal.removeEventListener("abort", abort);
    unlisten();
    if (timer) clearTimeout(timer);
    timer = undefined;
    return (cleanup ??= Promise.resolve().then(async () => {
      await subscription?.unsubscribe();
      return undefined;
    }));
  };
  const abort = () => {
    void close().catch(() => undefined);
  };
  async function paused(code: ConnectedBuildDiagnosticCode) {
    if (closed || input.signal.aborted) return;
    await input.emit({ sequence: ++sequence, state: "paused", code });
    await close();
  }
  function enqueue(operation: () => Promise<void>) {
    if (queued >= 4) {
      overloaded = true;
      return;
    }
    queued++;
    pending = pending
      .then(async () => {
        if (overloaded) await paused("CONNECTED_BUILD_LIMIT");
        else if (!closed) await operation();
        return undefined;
      })
      .catch(async () => {
        await paused("CONNECTED_BUILD_UNAVAILABLE");
      })
      .finally(() => {
        queued--;
      });
  }
  function schedule() {
    if (closed || outstanding || !dirty) return;
    if (!firstDirty) firstDirty = Date.now();
    if (timer) clearTimeout(timer);
    timer = setTimeout(
      () => {
        timer = undefined;
        enqueue(async () => {
          await input.authorize();
          if (closed || input.signal.aborted || outstanding) return;
          dirty = false;
          firstDirty = 0;
          outstanding = ++sequence;
          await input.emit({ sequence, state: "changed" });
        });
      },
      Math.min(250, Math.max(0, 2000 - (Date.now() - firstDirty))),
    );
  }
  async function changes(error: Error | null, events: FileChange[]) {
    if (error) return paused("CONNECTED_BUILD_UNAVAILABLE");
    await input.authorize();
    if (closed || input.signal.aborted) return;
    let ignoreChanged = false;
    for (const event of events) {
      const relative = path
        .relative(
          input.root,
          path.isAbsolute(event.path) ? event.path : path.join(input.root, event.path),
        )
        .split(path.sep)
        .join("/");
      if (!relative || relative === ".." || relative.startsWith("../../")) {
        dirty = true;
        continue;
      }
      const parts = relative.split("/");
      let omitted = false;
      for (let index = 0; index < parts.length; index++) {
        const name = parts.slice(0, index + 1).join("/");
        const kind = exclusionKind(name, index < parts.length - 1);
        if (kind === "privatePaths" || kind === "blockedSourcePaths")
          return paused("CONNECTED_BUILD_PRIVATE_FILE");
        if (kind === "localPaths") {
          const root = path.join(input.root, name);
          if (!ignored.has(root)) {
            ignored.add(root);
            ignoreChanged = true;
          }
          omitted = true;
          break;
        }
      }
      if (!omitted) dirty = true;
    }
    if (ignored.size > 16384) return paused("CONNECTED_BUILD_LIMIT");
    if (ignoreChanged) await subscription?.updateIgnore([...ignored]);
    schedule();
  }
  input.signal.addEventListener("abort", abort, { once: true });
  try {
    subscription = await input.observer.subscribe(
      input.root,
      (error, events) => enqueue(() => changes(error, events)),
      { ignore: [...ignored] },
    );
    if (closed || input.signal.aborted) {
      await subscription.unsubscribe();
      throw new Error("CONNECTED_BUILD_CANCELLED");
    }
    unlisten =
      input.subscribeScopeChanges?.(() =>
        enqueue(async () => {
          await input.authorize();
        }),
      ) ?? (() => {});
    await input.authorize();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    acknowledge(value) {
      if (value !== outstanding || closed) return;
      outstanding = 0;
      schedule();
    },
    async close() {
      await close();
      await pending;
    },
  };
}
