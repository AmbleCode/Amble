/** Interpret conventional interruption statuses without treating ordinary failures as stops. */
export function getScriptExitStatus(code: number | null | undefined) {
  if (code === 0) return "completed";
  // Windows STATUS_CONTROL_C_EXIT, in signed and unsigned form, and shell SIGINT.
  if (code == null || code === -1073741510 || code === 0xc000013a || code === 130) return "stopped";
  return "failed";
}
