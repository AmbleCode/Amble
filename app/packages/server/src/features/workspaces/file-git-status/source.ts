import type { FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";
import { unavailableFileGitStatus } from "./read.js";

export interface FileGitStatusSourcePorts {
  read(cwd: string): Promise<FileGitStatusSnapshot>;
  watch(cwd: string, onChange: () => void): Promise<{ unsubscribe(): void }>;
}

interface Consumer {
  listener(snapshot: FileGitStatusSnapshot): void;
  ready: boolean;
}
interface Target {
  cwd: string;
  closed: boolean;
  consumers: Set<Consumer>;
  watch: Promise<void> | null;
  stop: (() => void) | null;
  flight: Promise<FileGitStatusSnapshot> | null;
  dirty: boolean;
  latest: FileGitStatusSnapshot | null;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Coalesces demanded metadata reads; the injected watch retains filesystem ownership. */
export function createFileGitStatusSource(ports: FileGitStatusSourcePorts) {
  const targets = new Map<string, Target>();
  const oneShots = new Map<string, Promise<FileGitStatusSnapshot>>();
  const reads = new Map<string, Promise<FileGitStatusSnapshot>>();
  let disposed = false;
  const retired = () => new Error("FILE_GIT_STATUS_UNAVAILABLE");
  const current = (target: Target) =>
    !disposed && !target.closed && targets.get(target.cwd) === target;
  function close(target: Target) {
    target.closed = true;
    if (target.timer) clearTimeout(target.timer);
    target.timer = null;
    try {
      target.stop?.();
    } catch {
      /* Disposal of other scopes must continue. */
    }
    target.stop = null;
    target.consumers.clear();
    if (targets.get(target.cwd) === target) targets.delete(target.cwd);
    // A successor observer must not bootstrap from this retired owner's read.
    reads.delete(target.cwd);
  }
  function read(cwd: string): Promise<FileGitStatusSnapshot> {
    const previous = reads.get(cwd);
    if (previous) return previous;
    const flight = Promise.resolve()
      .then(() => ports.read(cwd))
      .then(
        (snapshot) => (snapshot.cwd === cwd ? snapshot : unavailableFileGitStatus(cwd)),
        () => unavailableFileGitStatus(cwd),
      );
    reads.set(cwd, flight);
    void flight
      .finally(() => {
        if (reads.get(cwd) === flight) reads.delete(cwd);
      })
      .catch(() => {
        return undefined;
      });
    return flight;
  }
  function refreshTarget(target: Target): Promise<FileGitStatusSnapshot> {
    if (!current(target)) return Promise.reject(retired());
    if (target.timer) clearTimeout(target.timer);
    target.timer = null;
    if (target.flight) return target.flight;
    const flight = (async () => {
      target.dirty = false;
      const snapshot = await read(target.cwd);
      if (!current(target)) throw retired();
      target.latest = snapshot;
      for (const consumer of target.consumers) {
        if (!current(target)) throw retired();
        if (consumer.ready) {
          try {
            consumer.listener(snapshot);
          } catch {
            /* Other consumers retain delivery. */
          }
        }
      }
      return snapshot;
    })();
    target.flight = flight;
    void flight
      .finally(() => {
        if (target.flight === flight) target.flight = null;
        // Continuous edits cannot starve bootstrap or run unbounded immediate reads.
        if (current(target) && target.dirty) changed(target);
      })
      .catch(() => {
        return undefined;
      });
    return flight;
  }
  function changed(target: Target) {
    if (!current(target)) return;
    target.dirty = true;
    if (target.flight || target.timer) return;
    target.timer = setTimeout(() => {
      target.timer = null;
      void refreshTarget(target).catch(() => {
        return undefined;
      });
    }, 150);
  }
  function observe(target: Target): Promise<void> {
    target.watch ??= ports
      .watch(target.cwd, () => changed(target))
      .then((watch) => {
        if (!current(target)) watch.unsubscribe();
        else target.stop = () => watch.unsubscribe();
        return undefined;
      });
    return target.watch;
  }
  return {
    async subscribe(cwd: string, listener: Consumer["listener"]) {
      if (disposed) throw retired();
      let target = targets.get(cwd);
      if (!target) {
        target = {
          cwd,
          closed: false,
          consumers: new Set(),
          watch: null,
          stop: null,
          flight: null,
          dirty: false,
          latest: null,
          timer: null,
        };
        targets.set(cwd, target);
      }
      const owner = target;
      const consumer: Consumer = { listener, ready: false };
      owner.consumers.add(consumer);
      let active = true;
      const unsubscribe = () => {
        if (!active) return;
        active = false;
        owner.consumers.delete(consumer);
        if (owner.consumers.size === 0) close(owner);
      };
      try {
        await observe(owner);
        if (!current(owner)) throw retired();
        const snapshot = owner.flight
          ? await owner.flight
          : owner.latest && !owner.dirty
            ? owner.latest
            : await refreshTarget(owner);
        if (!current(owner)) throw retired();
        consumer.ready = true;
        return { snapshot, unsubscribe };
      } catch {
        unsubscribe();
        throw retired();
      }
    },
    refresh(cwd: string): Promise<FileGitStatusSnapshot> {
      if (disposed) return Promise.reject(retired());
      const target = targets.get(cwd);
      if (target) return refreshTarget(target);
      const previous = oneShots.get(cwd);
      if (previous) return previous;
      const flight = read(cwd).then((snapshot) => {
        if (disposed) throw retired();
        return snapshot;
      });
      oneShots.set(cwd, flight);
      void flight
        .finally(() => {
          if (oneShots.get(cwd) === flight) oneShots.delete(cwd);
        })
        .catch(() => {
          return undefined;
        });
      return flight;
    },
    dispose() {
      disposed = true;
      for (const target of targets.values()) close(target);
      oneShots.clear();
      reads.clear();
    },
  };
}
