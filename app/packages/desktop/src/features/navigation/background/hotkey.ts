// A global shortcut the person picks. Ported from Hermes Conduit Desktop, Copyright (c) 2026 Eric
// (MIT; see legal/third-party-notices.txt).

export interface ShortcutRegistry {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export interface ShortcutStatus {
  accelerator: string | null;
  /** False when another application holds the keys. */
  registered: boolean;
}

export function createGlobalHotkey(registry: ShortcutRegistry, action: () => void) {
  let accelerator: string | null = null;
  let registered = false;

  function release(): void {
    if (registered && accelerator) registry.unregister(accelerator);
    registered = false;
  }

  function register(next: string | null): boolean {
    release();
    accelerator = next;
    if (!next) return true;
    try {
      registered = registry.register(next, action);
    } catch {
      registered = false;
    }
    return registered;
  }

  return {
    register,
    /** New keys from Settings: when the system refuses them, the ones before stay. */
    change(next: string | null): boolean {
      const before = accelerator;
      if (next === before && (registered || !next)) return true;
      if (register(next)) return true;
      register(before);
      return false;
    },
    /** While Settings listens for new keys, let go of the held ones so they reach the window. */
    suspend: release,
    resume(): void {
      if (!registered) register(accelerator);
    },
    status: (): ShortcutStatus => ({ accelerator, registered }),
    dispose: release,
  };
}
