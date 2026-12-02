const UNAVAILABLE = "Amble updates are unavailable: the Amble release channel is not configured.";
const UPDATE_FLAGS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "ambleMacUpdates",
  win32: "ambleWindowsUpdates",
  linux: "ambleLinuxUpdates",
};

/** Only release-configuration builds opt in, per platform. No ambient setting enables updates. */
export function ambleUpdateUnavailableReason(input: {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  readMetadata(): unknown;
}): string | undefined {
  if (!input.isPackaged) return UNAVAILABLE;
  const flag = UPDATE_FLAGS[input.platform];
  if (flag === undefined) return UNAVAILABLE;
  try {
    const metadata = input.readMetadata();
    if (
      metadata !== null &&
      typeof metadata === "object" &&
      (metadata as Record<string, unknown>).ambleEdition === "mac-app-store-host"
    )
      return "Update Amble through the Mac App Store.";
    if (
      metadata !== null &&
      typeof metadata === "object" &&
      flag in metadata &&
      (metadata as Record<string, unknown>)[flag] === true
    ) {
      return undefined;
    }
  } catch {
    // A missing/corrupt bootstrap marker must not activate an inherited feed.
  }
  return UNAVAILABLE;
}

/** Defers loading the updater module until a member is first used. */
export function lazyUpdater<T extends object>(load: () => T): T {
  let loaded: T | undefined;
  const target = () => (loaded ??= load());
  return new Proxy({} as T, {
    get: (_, key) => {
      const value = Reflect.get(target(), key);
      return typeof value === "function" ? value.bind(target()) : value;
    },
    set: (_, key, value) => Reflect.set(target(), key, value),
  });
}

/**
 * Earlier Amble releases saved `automaticDownload`, whose default was false. The new default is
 * automatic download, so a legacy value without an explicit `mode` adopts it once. A saved
 * `mode` (including a current Notify choice) is left alone.
 */
export function migrateAutomaticDownload(updates: unknown): unknown {
  if (typeof updates !== "object" || updates === null || "mode" in updates) return updates;
  const { automaticDownload } = updates as { automaticDownload?: unknown };
  if (typeof automaticDownload !== "boolean") return updates;
  return { ...updates, mode: "automatic" };
}
