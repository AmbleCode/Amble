import type { SharingOptions } from "expo-sharing";

interface NativeSharePort {
  shareAsync(uri: string, options: SharingOptions): Promise<void>;
}

// Native platforms present one share sheet at a time, including across download/export owners.
let pending: Promise<unknown> = Promise.resolve();

/** Returns false when the caller was dismissed while waiting for another sheet. */
export function shareNativeFile(
  port: NativeSharePort,
  uri: string,
  options: SharingOptions,
  isActive: () => boolean,
): Promise<boolean> {
  const action = pending.then(async () => {
    if (!isActive()) return false;
    await port.shareAsync(uri, options);
    return true;
  });
  // A rejected or cancelled sheet must not prevent the next file from being shared.
  pending = action.catch(() => undefined);
  return action;
}
