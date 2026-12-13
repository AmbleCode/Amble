import { fromByteArray } from "base64-js";
import { create } from "zustand";
import type { PushEncryption } from "@getpaseo/protocol/push-encryption";
import {
  pushEncryptionSupported,
  randomBytes,
  readStoredPushKeyRing,
  writeStoredPushKeyRing,
} from "./key-storage";
import {
  EMPTY_PUSH_KEY_RING,
  PushKeyRingSchema,
  type PushKeyRing,
  type PushPreviewLevel,
} from "./ring";

interface PushEncryptionState {
  ring: PushKeyRing;
  loaded: boolean;
}

export const usePushEncryption = create<PushEncryptionState>(() => ({
  ring: EMPTY_PUSH_KEY_RING,
  loaded: false,
}));

let loading: Promise<PushKeyRing> | null = null;
let writes: Promise<unknown> = Promise.resolve();

function parseRing(stored: string | null): PushKeyRing {
  if (stored === null) return EMPTY_PUSH_KEY_RING;
  return PushKeyRingSchema.parse(JSON.parse(stored));
}

/**
 * Rejects while the stored choice cannot be read, so that nobody mistakes an unread setting
 * for "off" and registers for readable pushes.
 */
export function loadPushEncryption(): Promise<PushKeyRing> {
  if (usePushEncryption.getState().loaded) {
    return Promise.resolve(usePushEncryption.getState().ring);
  }
  loading ??= (async () => {
    const ring = pushEncryptionSupported
      ? parseRing(await readStoredPushKeyRing())
      : EMPTY_PUSH_KEY_RING;
    usePushEncryption.setState({ ring, loaded: true });
    return ring;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** One change at a time, stored before anything acts on it. */
function update(change: (ring: PushKeyRing) => PushKeyRing): Promise<PushKeyRing> {
  const next = writes.then(async () => {
    const current = await loadPushEncryption();
    const ring = change(current);
    if (ring === current) return current;
    await writeStoredPushKeyRing(JSON.stringify(ring));
    usePushEncryption.setState({ ring, loaded: true });
    return ring;
  });
  writes = next.catch(() => undefined);
  return next;
}

/** Turning it on starts with new keys. Turning it off keeps them to open pushes already sent. */
export async function setPushEncryptionEnabled(enabled: boolean): Promise<void> {
  await update((ring) => {
    if (ring.enabled === enabled) return ring;
    return { ...ring, enabled, keys: enabled ? {} : ring.keys };
  });
}

export async function setPushPreviewLevel(preview: PushPreviewLevel): Promise<void> {
  await update((ring) => (ring.preview === preview ? ring : { ...ring, preview }));
}

function newKey(): PushEncryption {
  return {
    keyId: Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, "0")).join(""),
    key: fromByteArray(randomBytes(32)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  };
}

/** The key to register with this computer, or undefined when encryption is off. */
export async function ensurePushKey(serverId: string): Promise<PushEncryption | undefined> {
  const ring = await update((current) =>
    !current.enabled || current.keys[serverId]
      ? current
      : { ...current, keys: { ...current.keys, [serverId]: newKey() } },
  );
  return ring.enabled ? ring.keys[serverId] : undefined;
}

export async function forgetPushKey(serverId: string): Promise<void> {
  if (!pushEncryptionSupported) return;
  await update((ring) => {
    if (!ring.keys[serverId]) return ring;
    const keys = Object.fromEntries(Object.entries(ring.keys).filter(([id]) => id !== serverId));
    return { ...ring, keys };
  });
}
