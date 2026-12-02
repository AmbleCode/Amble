import { randomUUID } from "node:crypto";
import type { ManagedVoiceLease } from "@getpaseo/protocol/managed-voice";
import { ManagedVoiceCapabilitySchema } from "@getpaseo/protocol/managed-voice";
import type { HostBindingAuthorization } from "./host-binding.js";
import { ACCOUNT_LEASE_MS } from "./lease-bounds.js";

interface Authorization extends HostBindingAuthorization {
  hostId: string;
}
interface Dependencies {
  authorization(): Authorization | null;
  admit(): Promise<void>;
  issue(hostId: string, accessToken: string, signal: AbortSignal): Promise<ManagedVoiceLease>;
  revoke(leaseId: string, accessToken: string, signal: AbortSignal): Promise<void>;
  localRequest(route: string, body: unknown, signal: AbortSignal): Promise<unknown>;
  now?: () => number;
  monotonic?: () => number;
}
interface Generation {
  ownerId: string;
  auth: Authorization;
  abort: AbortController;
  leases: Map<string, { token: string; expires: number; expiredAfter: number }>;
  active: string | null;
  pending?: Promise<void>;
  nextAt: number;
  detach(): void;
}

/** Account Auth stays in Main. Only a renewable voice-scoped lease reaches local IPC. */
export function createManagedVoiceSync(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  const monotonic = deps.monotonic ?? (() => performance.now());
  let generation: Generation | null = null;
  let closed = false;
  let cleanups: Promise<unknown> = Promise.resolve();
  function current(value: Generation) {
    const latest = deps.authorization();
    return (
      !closed &&
      generation === value &&
      !value.abort.signal.aborted &&
      latest &&
      !latest.signal.aborted &&
      latest.expiresAt > now() &&
      latest.userId === value.auth.userId &&
      latest.generation === value.auth.generation &&
      latest.hostId === value.auth.hostId
    );
  }
  async function cleanup(value: Generation, id: string, token: string) {
    const lease = value.leases.get(id);
    const expired = !lease || (lease.expires <= now() && lease.expiredAfter <= monotonic());
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15_000);
    timer.unref?.();
    try {
      await Promise.allSettled([
        deps.localRequest("/clear", { leaseId: id }, abort.signal),
        // The database already rejects expired credentials. Live credentials still
        // revoke immediately on sign-out, replacement failure or account retirement.
        ...(expired ? [] : [deps.revoke(id, token, abort.signal)]),
      ]);
    } finally {
      clearTimeout(timer);
      abort.abort();
      value.leases.delete(id);
    }
  }
  function retire(value: Generation | null) {
    if (!value) return cleanups;
    if (generation === value) generation = null;
    value.detach();
    value.abort.abort();
    const work = [...value.leases].map(([id, lease]) => cleanup(value, id, lease.token));
    cleanups = Promise.allSettled([cleanups, ...work]);
    return cleanups;
  }
  async function run(value: Generation) {
    let issued: ManagedVoiceLease | undefined;
    let token = value.auth.accessToken;
    try {
      await deps.admit();
      if (!current(value)) return;
      token = deps.authorization()!.accessToken;
      issued = await deps.issue(value.auth.hostId, token, value.abort.signal);
      value.leases.set(issued.leaseId, {
        token,
        expires: Date.parse(issued.expiresAt),
        // Receipt + the declared lease length is a conservative bound independent of a forward
        // jump in this host's clock. It never drops below 90 seconds (the previous service's
        // lease) and never exceeds the ten-minute maximum.
        expiredAfter:
          monotonic() +
          Math.max(90_000, Math.min(ACCOUNT_LEASE_MS, Date.parse(issued.expiresAt) - now())),
      });
      if (!current(value)) {
        await cleanup(value, issued.leaseId, token);
        return;
      }
      const result = await deps.localRequest(
        "/install",
        { ownerId: value.ownerId, lease: issued },
        value.abort.signal,
      );
      if (!current(value)) {
        await cleanup(value, issued.leaseId, token);
        return;
      }
      const status = ManagedVoiceCapabilitySchema.safeParse(result);
      if (!status.success || !status.data.usage) throw new Error("VOICE_UNAVAILABLE");
      value.active = issued.leaseId;
      value.nextAt = now() + Math.max(1000, (Date.parse(issued.expiresAt) - now()) * 0.5);
      // An admitted successor handles new audio. Older requests keep their own bounded lease;
      // revoking it here would discard an already submitted transcription during renewal.
      await Promise.all(
        [...value.leases]
          .filter(([id, lease]) => id !== issued!.leaseId && lease.expires <= now())
          .map(([id, lease]) => cleanup(value, id, lease.token)),
      );
    } catch {
      if (issued) await cleanup(value, issued.leaseId, token);
      if (current(value)) value.nextAt = now() + 15_000;
    }
  }
  function sync(force = false): Promise<void> {
    if (closed) return Promise.resolve();
    const auth = deps.authorization();
    if (generation && !current(generation)) void retire(generation);
    if (!auth || auth.signal.aborted || auth.expiresAt <= now()) return Promise.resolve();
    if (!generation) {
      const abort = new AbortController();
      const value: Generation = {
        ownerId: randomUUID(),
        auth,
        abort,
        leases: new Map(),
        active: null,
        nextAt: 0,
        detach: () => auth.signal.removeEventListener("abort", onAbort),
      };
      const onAbort = () => {
        void retire(value);
      };
      auth.signal.addEventListener("abort", onAbort, { once: true });
      generation = value;
    }
    const value = generation;
    if (value.pending) return value.pending;
    if (!force && now() < value.nextAt) return Promise.resolve();
    const work = run(value);
    value.pending = work;
    void work
      .finally(() => {
        if (value.pending === work) value.pending = undefined;
      })
      .catch(() => {});
    return work;
  }
  return {
    sync,
    nextRefreshDelayMs: () => (generation ? Math.max(1000, generation.nextAt - now()) : Infinity),
    retire: () => retire(generation),
    async close() {
      closed = true;
      await retire(generation);
    },
  };
}
