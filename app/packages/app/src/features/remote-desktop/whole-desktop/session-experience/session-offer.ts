import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import type { ResumeIntent } from "./resume-intent";

/**
 * A one-tap suggestion shown above the screen chooser. It never opens anything by itself:
 * the person taps it, and the viewer then runs its usual consent, grant and lease checks.
 */
export interface SessionOffer {
  /** "link" came from a deep link that named a screen; "resume" is the last screen opened here. */
  kind: "link" | "resume";
  screenId: string;
  screenLabel: string;
}

/**
 * Picks the offer, or null. Both sources are checked against the host's fresh availability, so a
 * stale id, a removed screen, a busy-less legacy gateway or an unavailable host offers nothing.
 */
export function decideSessionOffer(input: {
  connected: boolean;
  availability: StreamDesktopAvailability | null;
  linkedScreenId?: string;
  resume: ResumeIntent | null;
}): SessionOffer | null {
  const { availability } = input;
  if (!input.connected || !availability?.available || availability.protocol !== "native")
    return null;
  const screens = availability.screens ?? [];
  const candidates: Array<{ kind: SessionOffer["kind"]; screenId: string | undefined }> = [
    { kind: "link", screenId: input.linkedScreenId },
    { kind: "resume", screenId: input.resume?.screenId },
  ];
  for (const candidate of candidates) {
    if (!candidate.screenId) continue;
    const screen = screens.find((entry) => entry.id === candidate.screenId);
    if (screen) return { kind: candidate.kind, screenId: screen.id, screenLabel: screen.label };
  }
  return null;
}
