// The unlock policy (a device passcode always works as the way back in, and a phone with no screen
// lock has nothing to ask) follows BiometricAuth.swift in Hermes Conduit (MIT, Copyright (c) 2026
// kaishi00, github.com/kaishi00/hermes-conduit, commit d5fb400cdcf6852d751c7ebe36990ca68271b9a8).
// Locking the whole app, and when it locks, is Amble's own.

/** Short trips to the camera, a file picker or another app do not ask again. */
export const APP_LOCK_GRACE_MS = 60_000;

export interface AppLockDevice {
  /** False when the phone has no passcode, face or fingerprint set up. */
  canAuthenticate(): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
}

export interface AppLockStorage {
  read(): Promise<boolean>;
  write(enabled: boolean): Promise<void>;
}

export interface AppLockState {
  /** False until the saved setting is read; the app stays covered until then. */
  loaded: boolean;
  enabled: boolean;
  locked: boolean;
  authenticating: boolean;
}

export type AppLockChange = "changed" | "refused" | "unavailable";

export interface AppLock {
  getState(): AppLockState;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  unlock(reason: string): Promise<void>;
  setEnabled(enabled: boolean, reason: string): Promise<AppLockChange>;
  enteredBackground(): void;
  becameActive(): void;
}

export function createAppLock(input: {
  device: AppLockDevice;
  storage: AppLockStorage;
  now?: () => number;
}): AppLock {
  const { device, storage, now = Date.now } = input;
  let state: AppLockState = {
    loaded: false,
    enabled: false,
    locked: false,
    authenticating: false,
  };
  let leftAt: number | null = null;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function update(patch: Partial<AppLockState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  /** One system prompt at a time. */
  async function ask(reason: string): Promise<boolean> {
    if (state.authenticating) return false;
    update({ authenticating: true });
    try {
      return await device.authenticate(reason);
    } catch {
      return false;
    } finally {
      update({ authenticating: false });
    }
  }

  async function unlock(reason: string) {
    if (!state.locked) return;
    // Removing the phone's screen lock must not strand the person outside Amble.
    const allowed = !(await device.canAuthenticate()) || (await ask(reason));
    if (allowed) update({ locked: false });
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load() {
      loading ??= storage
        .read()
        // An unreadable setting locks: the passcode still opens it.
        .catch(() => true)
        .then((enabled) => update({ loaded: true, enabled, locked: enabled }));
      return loading;
    },
    unlock,
    async setEnabled(enabled, reason) {
      if (!(await device.canAuthenticate())) return "unavailable";
      if (!(await ask(reason))) return "refused";
      await storage.write(enabled);
      update({ enabled, locked: false });
      return "changed";
    },
    enteredBackground() {
      // The system prompt itself can send the app to the background on Android.
      if (!state.authenticating) leftAt = now();
    },
    becameActive() {
      const away = leftAt === null ? 0 : now() - leftAt;
      leftAt = null;
      if (state.enabled && away >= APP_LOCK_GRACE_MS) update({ locked: true });
    },
  };
}
