/**
 * Wear OS emulators boot to system UI that is not the app: the first-run tray/setup overlay and
 * the charging screen. Without clearing them the preview shows the overlay instead of the app.
 *
 * The sequence is deliberately blind and best effort: the commands are standard Wear OS shell
 * actions and none of them touches the project. A failed command is ignored so a preview is not
 * lost to a vendor image that renamed a system UI component; cancellation still stops the loop.
 */
const WEAR_BOOT_STEPS: readonly (readonly string[])[] = [
  // A fresh emulator reports itself as charging; the charging screen then covers everything.
  ["dumpsys", "battery", "unplug"],
  ["settings", "put", "global", "stay_on_while_plugged_in", "3"],
  // Wake the display, then clear the lock screen.
  ["input", "keyevent", "224"],
  ["wm", "dismiss-keyguard"],
  // Back closes the first-run tray/setup overlay; Home lands on the watch face before the app.
  ["input", "keyevent", "4"],
  ["input", "keyevent", "3"],
];

export type WearBootCommand = (
  args: readonly string[],
  signal: AbortSignal,
) => Promise<{ exitCode: number }>;

/** Runs after `sys.boot_completed=1` and before the app is installed or launched. */
export async function dismissWearFirstBootOverlays(
  command: WearBootCommand,
  signal: AbortSignal,
): Promise<void> {
  for (const args of WEAR_BOOT_STEPS) {
    if (signal.aborted) return;
    try {
      await command(args, signal);
    } catch {
      // Best effort; a missing system UI action must not fail an otherwise usable preview.
      if (signal.aborted) return;
    }
  }
}

export { WEAR_BOOT_STEPS };
