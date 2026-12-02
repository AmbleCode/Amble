import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * COMPAT(lyreStorageKeys): added 2026-11-21, remove after 2027-05-16.
 *
 * The rename (aa1690e570) changed these persisted keys from `lyre-<name>` to `amble-<name>` without
 * reading the old key, so every install upgraded from v0.1.11 lost the data under them (the
 * installation signing identity, consent, drafts, preferences). v0.2.0 shipped the renamed keys, so
 * data now exists under either spelling. Reads therefore try the current key and then the old one;
 * writes use the current key; a removal clears both (a removed value must not reappear from the old
 * key). The old key is never rewritten or deleted by a read.
 *
 * Only the bases listed here are mapped. A key without a pre-rename spelling is passed through.
 */
const LEGACY_KEY_BASES: ReadonlySet<string> = new Set([
  "account-list-sync-v1",
  "agent-profile-draft-v1",
  "app-default-targets-v1",
  "app-library-pins-v1",
  "app-library-recents-v1",
  "chords-bot-panel-v1",
  "design-context-v1",
  "desktop-quality-v1",
  "dev-validation-harness-v1",
  "dots-preview-sample-v2",
  "dots-v1",
  "error-history-v1",
  "host-wake-v1",
  "music-host-sync-v1",
  "notifications-v1",
  "orchestrate-mode-v1",
  "preview-custom-sizes",
  "preview-default-script-v1",
  "preview-sets-v1",
  "project-tools-v1",
  "publish-source-v1",
  "quick-launcher-groups-v1",
  "quick-launcher-v1",
  "remote-desktop-consent-v1",
  "shared-app-blocked-senders-v1",
  "sidebar-sync-v1",
  "song-creation-receipt-v1",
  "song-draft-context-v1",
  "song-draft-policy-v1",
  "song-prepared-draft-v1",
  "song-responsibility-draft-v1",
  "song-runtime-v1",
  "song-send-review-v1",
  "third-party-ai-consent-v1",
]);

/** The pre-rename spelling of a current key, or null when the key never had one. */
export function legacyStorageKey(key: string): string | null {
  if (!key.startsWith("amble-")) return null;
  const rest = key.slice("amble-".length);
  const base = rest.split(":", 1)[0]!;
  return LEGACY_KEY_BASES.has(base) ? `lyre-${rest}` : null;
}

export interface LegacyKeyStorageBase {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
  removeItem(key: string): Promise<unknown>;
}

/** Wrap a key-value storage so a current key also finds, and removes, its pre-rename spelling. */
export function withLegacyKeyFallback<T extends LegacyKeyStorageBase>(storage: T): T {
  return new Proxy(storage, {
    get(target, property, receiver) {
      if (property === "getItem") {
        return async (key: string) => {
          const current = await target.getItem(key);
          if (current !== null) return current;
          const legacy = legacyStorageKey(key);
          return legacy === null ? null : target.getItem(legacy);
        };
      }
      if (property === "removeItem") {
        return async (key: string) => {
          const legacy = legacyStorageKey(key);
          if (legacy !== null) await target.removeItem(legacy);
          return target.removeItem(key);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** AsyncStorage that finds data written under the pre-rename keys. */
const LegacyKeyAsyncStorage = withLegacyKeyFallback(AsyncStorage);
export default LegacyKeyAsyncStorage;
