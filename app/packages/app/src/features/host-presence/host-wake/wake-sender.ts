import { createUnavailableWakeSender, type WakeSender } from "./sender-base";

/**
 * Default (non-native, non-Electron) sender. The native build resolves
 * `wake-sender.native.ts` and the Electron web build resolves
 * `wake-sender.electron.ts`; every other target has no UDP path and reports a
 * typed `WAKE_UNAVAILABLE`.
 */
export function createPlatformWakeSender(): WakeSender {
  return createUnavailableWakeSender();
}
