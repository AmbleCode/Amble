import type { StreamInputNotice } from "@getpaseo/protocol/remote-desktop";

/**
 * Viewer copy for the two ordinary Windows states that block remote input.
 *
 * Both are Windows security boundaries, not Amble failures: the administrator
 * prompt runs on the protected desktop, and an elevated window refuses input
 * from a normal-integrity program. Say what happened and that input is paused,
 * so a frozen frame is never mistaken for a broken connection.
 */
export function desktopInputNoticeText(notice: StreamInputNotice): string {
  if (notice === "secure-desktop")
    return "Windows is showing an administrator prompt. This computer isn't set up to show it remotely, so input is paused until the prompt closes.";
  return "This window is running as administrator. Amble can't click or type in it from here.";
}
