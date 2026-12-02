import type { PreviewTarget } from "@getpaseo/protocol/preview-target";
import { LOCAL_PUBLISH_CODES, LocalPublishError } from "./errors.js";
import { localPublishAppId, localPublishReleaseId } from "./targets.js";
import type { OwnedRuntime, StoredRelease } from "./types.js";

/** Exact-release listeners are independent of the app's moving current release. */
export function createFixedRuntimes(deps: {
  limit: number;
  release(target: PreviewTarget): Promise<StoredRelease>;
  validate(target: PreviewTarget, release: StoredRelease): Promise<void>;
  start(
    target: PreviewTarget,
    release: StoredRelease,
    signal: AbortSignal,
    exited: () => void,
  ): Promise<OwnedRuntime>;
  changed(target: PreviewTarget): void;
}) {
  const slots = new Map<
    string,
    {
      target: PreviewTarget;
      controller: AbortController;
      pending: Promise<void>;
      runtime?: OwnedRuntime;
    }
  >();
  let closed = false;
  const key = (target: PreviewTarget) => JSON.stringify([target.workspaceId, target.scriptName]);
  function resolve(target: PreviewTarget) {
    const slot = slots.get(key(target));
    return !closed && !slot?.controller.signal.aborted && slot?.runtime?.alive()
      ? slot.runtime
      : null;
  }
  async function ensure(
    target: PreviewTarget,
    assertAuthorized?: () => Promise<void>,
  ): Promise<void> {
    await assertAuthorized?.();
    if (closed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
    const identity = key(target);
    const existing = slots.get(identity);
    if (existing) {
      await existing.pending;
      const release = await deps.release(target);
      await deps.validate(target, release);
      await assertAuthorized?.();
      if (existing.controller.signal.aborted || !resolve(target))
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
      return;
    }
    if (slots.size >= deps.limit) throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
    const slot = {
      target: { ...target },
      controller: new AbortController(),
      pending: Promise.resolve(),
      runtime: undefined as OwnedRuntime | undefined,
    };
    slots.set(identity, slot);
    slot.pending = (async () => {
      let candidate: OwnedRuntime | undefined;
      try {
        const release = await deps.release(target);
        await assertAuthorized?.();
        candidate = await deps.start(target, release, slot.controller.signal, () => {
          if (slots.get(identity) !== slot) return;
          slots.delete(identity);
          deps.changed(target);
          void slot.runtime?.close().catch(() => {});
        });
        await deps.validate(target, release);
        await assertAuthorized?.();
        if (closed || slot.controller.signal.aborted || !candidate.alive())
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.STOPPED);
        slot.runtime = candidate;
        deps.changed(target);
      } catch (error) {
        // A failed teardown remains counted and protects its snapshot for retry.
        slot.controller.abort();
        slot.runtime = candidate;
        await candidate?.close();
        slot.runtime = undefined;
        if (slots.get(identity) === slot) slots.delete(identity);
        throw error;
      }
    })();
    await slot.pending;
  }
  async function retire(workspaceId: string, appId?: string) {
    const affected = [...slots.entries()].filter(
      ([, slot]) =>
        slot.target.workspaceId === workspaceId &&
        (!appId || localPublishAppId(slot.target) === appId),
    );
    for (const [, slot] of affected) {
      slot.controller.abort();
      deps.changed(slot.target);
    }
    const results = await Promise.allSettled(
      affected.map(async ([identity, slot]) => {
        await slot.pending.catch(() => {});
        await slot.runtime?.close();
        if (slots.get(identity) === slot) slots.delete(identity);
      }),
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  }
  return {
    ensure,
    resolve,
    retire,
    references(workspaceId: string, releaseId: string) {
      return [...slots.values()].some(
        (slot) =>
          slot.target.workspaceId === workspaceId &&
          localPublishReleaseId(slot.target) === releaseId,
      );
    },
    async dispose() {
      closed = true;
      await Promise.allSettled(
        [...new Set([...slots.values()].map((slot) => slot.target.workspaceId))].map(
          (workspaceId) => retire(workspaceId),
        ),
      );
    },
  };
}
