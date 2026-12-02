import { isHostWakeEnabled } from "./build-policy";
import AsyncStorage from "@/storage/legacy-key-storage";
import { createHostWakePersistence } from "./persistence";
import { createHostWakeSync, type HostWakeGrantClient } from "./host-wake-transport";
import { createHostWake, type HostWakeComposition } from "./wake";

/**
 * Per-host wake compositions.
 *
 * The grant cache must outlive a connection: waking happens while the host is
 * offline, so a disconnecting client keeps the last grant for the UI to use. A
 * newer mount or an explicit clear supersedes every older sync, so a slow
 * response can never restore a stale grant.
 *
 * Timer ownership: each mounted connection owns a refresh interval. A replacing
 * mount disposes the previous one; a sign-out clear stops the timer but keeps the
 * connection record latent, so `rearmHostWakeSync` can resume it after a
 * successful sign-in without waiting for a reconnect.
 */
const HOST_WAKE_REFRESH_MS = 60_000;
const compositions = new Map<string, HostWakeComposition>();
const generations = new Map<string, number>();
const persistence = createHostWakePersistence(AsyncStorage);
const preparations = new Map<string, Promise<void>>();

interface MountRecord {
  serverId: string;
  composition: HostWakeComposition;
  client: HostWakeGrantClient;
  supported: () => boolean;
  refreshMs: number;
  timer: ReturnType<typeof setInterval> | null;
  generation: number;
  requestVersion: number;
}

const mounts = new Map<string, MountRecord>();

function bumpGeneration(serverId: string): number {
  const next = (generations.get(serverId) ?? 0) + 1;
  generations.set(serverId, next);
  return next;
}

function runRecord(record: MountRecord): void {
  const client = record.client;
  const requestVersion = ++record.requestVersion;
  // Capture the generation for this request: a later clear/rearm mutates
  // record.generation, and a response from before the clear must stay stale.
  const requestGeneration = record.generation;
  void createHostWakeSync({
    client,
    wake: record.composition,
    isCurrent: () =>
      generations.get(record.serverId) === requestGeneration &&
      record.requestVersion === requestVersion,
    onGrant: (grant, session) => {
      const operation =
        grant.allowed && grant.targets.length > 0
          ? persistence.save(session.userId, record.serverId, grant)
          : persistence.forget(record.serverId);
      void operation.catch(() => undefined);
    },
  })
    .sync()
    .catch(() => undefined);
}

function runIfCurrent(record: MountRecord): void {
  if (generations.get(record.serverId) !== record.generation) return;
  if (!record.supported()) return;
  runRecord(record);
}

/** Start (or restart) the refresh lifecycle for a latent record. */
function startRecord(record: MountRecord): void {
  // Repeated rearm notifications must never stack intervals.
  if (record.timer !== null) {
    clearInterval(record.timer);
    record.timer = null;
  }
  record.generation = bumpGeneration(record.serverId);
  runIfCurrent(record);
  if (record.refreshMs > 0) {
    record.timer = setInterval(() => runIfCurrent(record), record.refreshMs);
  }
}

/** Stop the timer and invalidate in-flight results, keeping the record latent. */
function stopRecord(record: MountRecord): void {
  if (record.timer !== null) {
    clearInterval(record.timer);
    record.timer = null;
  }
  bumpGeneration(record.serverId);
}

function disposeRecord(serverId: string): void {
  const record = mounts.get(serverId);
  if (!record) return;
  mounts.delete(serverId);
  stopRecord(record);
}

function compositionFor(serverId: string): HostWakeComposition {
  const existing = compositions.get(serverId);
  if (existing) return existing;
  const composition = createHostWake({ prepare: (signal) => prepareHostWake(serverId, signal) });
  compositions.set(serverId, composition);
  return composition;
}

export function hostWakeFor(serverId: string): HostWakeComposition {
  return compositionFor(serverId);
}

/** Restore a host-issued grant using the local account owner, without a host RPC.
 * Current account, cache version and host generation fence delayed disk reads.
 */
export function prepareHostWake(serverId: string, signal?: AbortSignal): Promise<void> {
  if (!isHostWakeEnabled()) return Promise.resolve();
  const existing = preparations.get(serverId);
  if (existing) return existing;
  const wake = compositionFor(serverId);
  const preparation = (async () => {
    if (!wake.account.signedIn()) await wake.account.sync(signal);
    if (signal?.aborted || compositions.get(serverId) !== wake) return;
    const session = wake.account.currentSession();
    if (!session || wake.grants.read().allowed) return;
    const generation = generations.get(serverId);
    const version = wake.grants.version();
    const grant = await persistence.read(session.userId, serverId);
    const current = wake.account.currentSession();
    if (
      signal?.aborted ||
      generations.get(serverId) !== generation ||
      wake.grants.version() !== version ||
      current?.userId !== session.userId ||
      current.generation !== session.generation
    )
      return;
    if (grant.allowed) wake.grants.apply(grant);
  })().finally(() => {
    if (preparations.get(serverId) === preparation) preparations.delete(serverId);
  });
  preparations.set(serverId, preparation);
  return preparation;
}

/**
 * Sync this server's grant while a client is connected and the host advertises
 * the capability. The returned disposer is for connection teardown: it stops the
 * timer, invalidates in-flight results and removes the record. A sign-out uses
 * {@link clearHostWakeGrants} instead, which keeps the record for
 * {@link rearmHostWakeSync}.
 */
export function mountHostWakeSync(input: {
  serverId: string;
  client: HostWakeGrantClient;
  composition?: HostWakeComposition;
  /** Host capability gate; an old host must never receive the new RPC. */
  capability?: () => boolean;
  /** Refresh cadence for the deterministic post-revoke/disable refresh; 0 disables. */
  refreshMs?: number;
}): () => void {
  // A replacing connection owns the slot: stop the previous mount's timer first.
  disposeRecord(input.serverId);
  if (!isHostWakeEnabled()) return () => {};
  const wake = input.composition ?? compositionFor(input.serverId);
  compositions.set(input.serverId, wake);
  const record: MountRecord = {
    serverId: input.serverId,
    composition: wake,
    client: input.client,
    supported: input.capability ?? (() => true),
    refreshMs: input.refreshMs ?? HOST_WAKE_REFRESH_MS,
    timer: null,
    generation: 0,
    requestVersion: 0,
  };
  mounts.set(input.serverId, record);
  startRecord(record);
  return () => {
    if (mounts.get(input.serverId) === record) disposeRecord(input.serverId);
  };
}

/** Account sign-out: stop every active refresh timer and drop the caches. */
export function clearHostWakeGrants(): void {
  void persistence.clear().catch(() => undefined);
  preparations.clear();
  for (const [serverId, composition] of compositions) {
    const record = mounts.get(serverId);
    if (record) stopRecord(record);
    else bumpGeneration(serverId);
    composition.account.clear();
    composition.grants.clear();
  }
  for (const [serverId, record] of mounts) {
    if (!compositions.has(serverId)) stopRecord(record);
  }
}

/**
 * Account sign-in success: resume every connected host's sync in place. The
 * connection and its client are retained across the sign-out clear, so no
 * reconnect or remount is needed.
 */
export function rearmHostWakeSync(): void {
  for (const record of mounts.values()) startRecord(record);
}

/** Saving this host's wake rule supersedes pending sync and refreshes its grant. */
export function refreshHostWakeGrant(serverId: string): void {
  const record = mounts.get(serverId);
  if (record) startRecord(record);
}

/** Host removal: stop the timer, forget the caches and drop the composition. */
export function forgetHostWake(serverId: string): void {
  void persistence.forget(serverId).catch(() => undefined);
  preparations.delete(serverId);
  disposeRecord(serverId);
  bumpGeneration(serverId);
  const composition = compositions.get(serverId);
  if (composition) {
    composition.account.clear();
    composition.grants.clear();
  }
  compositions.delete(serverId);
}
