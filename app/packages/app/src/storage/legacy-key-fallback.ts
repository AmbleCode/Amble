import { PREVIOUS_STORAGE_KEY_BASES } from "@getpaseo/protocol/bots-compat-aliases";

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
  // No longer written; kept so removing the retired history clears both spellings.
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

/**
 * COMPAT(atStorageKeys): added in 0.2.9. Every `@paseo:<name>` and `@lyre:<name>` key listed here
 * is now written as `@amble:<name>`, on every platform. The rules are those of the Bots keys below:
 * the first read copies the value to the current key, the former key is left in place so 0.2.8
 * still opens after a downgrade, and a removal clears every spelling. A key that carries a suffix
 * (`@amble:expo-push-token:<host>`) is matched by its first segment.
 *
 * No date is set for removing this: an install may skip any number of releases.
 */
const AT_KEY_PREFIXES: ReadonlyMap<string, "paseo" | "lyre"> = new Map([
  ["app-settings", "paseo"],
  ["changes-preferences", "paseo"],
  ["changes-ship-default", "paseo"],
  ["client-id-v1", "paseo"],
  ["create-agent-preferences", "paseo"],
  ["daemon-registry", "paseo"],
  ["expo-push-token", "paseo"],
  ["external-protocols", "paseo"],
  ["keyboard-shortcut-overrides", "paseo"],
  ["legacy-favorites-to-agent-profiles", "paseo"],
  ["onboarding", "paseo"],
  ["pinned-upload-attachments", "paseo"],
  ["plugin-device-settings", "paseo"],
  ["plugin-execution-approval-bypass", "paseo"],
  ["plugin-execution-approvals", "paseo"],
  ["preferred-editor", "paseo"],
  ["project-icon-cache", "paseo"],
  ["review-draft-store", "paseo"],
  ["settings", "paseo"],
  ["settings-migrations", "paseo"],
  ["sidebar-callout-dismissals", "paseo"],
  ["workspace-file-cache", "paseo"],
  ["local-project-icons", "lyre"],
  ["shared-app-icons", "lyre"],
]);

/**
 * COMPAT(dottedStorageKeys): added in 0.2.10. These `lyre.<name>` keys are now `amble.<name>`,
 * with the same rules: copied on first read, the former key left for an earlier release, and a
 * removal clears both, so a signed-out session cannot come back.
 */
const DOTTED_KEYS =
  /^amble\.(account\..+\.(refresh(\.method)?|deletions)|account\.oauth|browser\.(stream|tester)-connections\.v1|client\.signing-identity\.v1|cli-update-notice\.dismissed\.v1|pending-question-drafts\.v1|product-help\.walkthrough-offered\.v1|file-draft\.v1:.*)$/;

/** The `@paseo:` or `@lyre:` spelling of a current `@amble:` key, or null when it never had one. */
function formerAtKey(key: string): string | null {
  if (!key.startsWith("@amble:")) return null;
  const rest = key.slice("@amble:".length);
  const former = AT_KEY_PREFIXES.get(rest.split(":", 1)[0]!);
  return former ? `@${former}:${rest}` : null;
}

/**
 * COMPAT(botsStorageKeys): added in 0.2.4. The Bots device keys changed from `amble-song-<name>`
 * (`amble-music-host-sync-v1` for host sync) to `amble-bot-<name>`. A current key therefore also
 * finds what 0.2.3 wrote (and, for the bases that existed then, what 0.1.11 wrote under `lyre-`).
 * The first read of a value found under a former key copies it to the current key; the former key
 * is left in place so a downgrade still sees the person's data. A removal clears every spelling.
 */
export function previousStorageKeys(key: string): string[] {
  const keys: string[] = [];
  if (DOTTED_KEYS.test(key)) keys.push(`lyre.${key.slice("amble.".length)}`);
  if (key.startsWith("amble-")) {
    const rest = key.slice("amble-".length);
    const colon = rest.indexOf(":");
    const base = colon === -1 ? rest : rest.slice(0, colon);
    const suffix = colon === -1 ? "" : rest.slice(colon);
    const previousBase = PREVIOUS_STORAGE_KEY_BASES[base];
    if (previousBase !== undefined) {
      keys.push(`amble-${previousBase}${suffix}`);
      if (LEGACY_KEY_BASES.has(previousBase)) keys.push(`lyre-${previousBase}${suffix}`);
    }
  }
  const legacy = legacyStorageKey(key);
  if (legacy !== null) keys.push(legacy);
  const formerAt = formerAtKey(key);
  if (formerAt !== null) keys.push(formerAt);
  return keys;
}

/** Reads and removals for browser storage, which is synchronous. The rules are those above. */
export function renamedWebStorage(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  return {
    getItem(key) {
      const current = storage.getItem(key);
      if (current !== null) return current;
      for (const previous of previousStorageKeys(key)) {
        const value = storage.getItem(previous);
        if (value === null) continue;
        try {
          storage.setItem(key, value);
        } catch {
          // The value is still returned; the copy is retried on the next read.
        }
        return value;
      }
      return null;
    },
    setItem: (key, value) => storage.setItem(key, value),
    removeItem(key) {
      for (const previous of previousStorageKeys(key)) storage.removeItem(previous);
      storage.removeItem(key);
    },
  };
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
          for (const previous of previousStorageKeys(key)) {
            const value = await target.getItem(previous);
            if (value === null) continue;
            if (!previous.startsWith("lyre-")) {
              // One-way, idempotent: the current key is written only when it is still empty.
              try {
                if ((await target.getItem(key)) === null) await target.setItem(key, value);
              } catch {
                // The value is still returned; the copy is retried on the next read.
              }
            }
            return value;
          }
          return null;
        };
      }
      if (property === "removeItem") {
        return async (key: string) => {
          for (const previous of previousStorageKeys(key)) await target.removeItem(previous);
          return target.removeItem(key);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
