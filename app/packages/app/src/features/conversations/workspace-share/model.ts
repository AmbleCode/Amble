// Pure rules for the shared-chat screens: reasons, warnings and what is still shared.
import {
  WORKSPACE_SHARE_WARNING_MS,
  type WorkspaceShareSummary,
} from "@getpaseo/protocol/workspace-share";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";

const REASONS: Record<string, SharedChatKey> = {
  WORKSPACE_SHARE_AGENT_HAS_PARENT: "reasonParent",
  WORKSPACE_SHARE_AGENT_MANAGED: "reasonManaged",
  WORKSPACE_SHARE_AGENT_ALREADY_SHARED: "reasonShared",
  WORKSPACE_SHARE_WORKSPACE_UNAVAILABLE: "reasonWorkspace",
  WORKSPACE_SHARE_NO_ROUTE: "reasonNoRoute",
  WORKSPACE_SHARE_PLAN_REQUIRED: "reasonPlan",
  WORKSPACE_SHARE_LIMIT_REACHED: "reasonLimit",
  WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED: "viewOnlyUnsupported",
};

/** The lifetimes offered when making a link. The computer clamps whatever it is asked for. */
export const SHARE_DURATION_CHOICES = [
  { value: "hour", ms: 60 * 60 * 1000, label: "durationHour" },
  { value: "day", ms: 24 * 60 * 60 * 1000, label: "durationDay" },
  { value: "week", ms: 7 * 24 * 60 * 60 * 1000, label: "durationWeek" },
] as const satisfies readonly { value: string; ms: number; label: SharedChatKey }[];
export type ShareDurationChoice = (typeof SHARE_DURATION_CHOICES)[number]["value"];
export const DEFAULT_SHARE_DURATION: ShareDurationChoice = "week";

/** True for a permission mode in which the agent may act without asking, by the name people see. */
export function modeSkipsApproval(mode: string | null | undefined): boolean {
  return Boolean(mode && /bypass|auto|accept|full|yolo|don.?t ask|never ask/i.test(mode));
}

/** What a link lets people do, as the dialog lists it: keys of the points that apply. */
export function shareTerms(mode: "view" | "send"): {
  can: SharedChatKey[];
  cannot: SharedChatKey[];
} {
  return mode === "view"
    ? { can: ["seesHistory"], cannot: ["cannotDo"] }
    : { can: ["seesHistory", "canRunCommands"], cannot: ["cannotDo", "onlyYouApprove"] };
}

export function shareErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /WORKSPACE_SHARE_[A-Z_]+/.exec(message)?.[0] ?? "WORKSPACE_SHARE_UNAVAILABLE";
}

/** A sentence for a diagnostic code, with the code itself for the ones without a sentence. */
export function shareReason(code: string): { key: SharedChatKey; code: string } {
  return { key: REASONS[code] ?? "failed", code };
}

export function isLive(share: WorkspaceShareSummary): boolean {
  return share.state !== "ended";
}

/** How long a chat keeps saying that its share ended. */
const ENDED_NOTICE_MS = 24 * 60 * 60 * 1000;

/**
 * The share to show on a chat: a live one, else one that ended recently without the Owner
 * pressing Stop, so that expiry and a close from another device are not silent.
 */
export function shareForChat(
  shares: readonly WorkspaceShareSummary[],
  agentId: string,
  now: number,
): WorkspaceShareSummary | null {
  const mine = shares.filter((share) => share.agentId === agentId);
  const recent = (share: WorkspaceShareSummary) =>
    share.endedReason !== "revoked" && now - (share.endedAt ?? 0) < ENDED_NOTICE_MS;
  // Newest first, as the computer lists them.
  const latest = mine[0];
  return mine.find(isLive) ?? (latest && recent(latest) ? latest : null);
}

export interface ShareBanner {
  key: SharedChatKey;
  tone: "info" | "warning";
  endsAt: number;
  /** Who is connected now. */
  names: string;
}

const ENDINGS: Record<string, SharedChatKey> = {
  expired: "bannerExpired",
  chat_closed: "bannerClosed",
  too_many_attempts: "bannerAttempts",
};

/** What the Owner's chat shows. The warning begins 24 hours before the link ends. */
export function ownerBanner(share: WorkspaceShareSummary, now: number): ShareBanner {
  const base = { endsAt: share.expiresAt, names: share.participants.join(", ") };
  if (!isLive(share))
    return { ...base, key: ENDINGS[share.endedReason ?? ""] ?? "bannerEnded", tone: "warning" };
  if (endingSoon(share.expiresAt, now)) return { ...base, key: "bannerEnding", tone: "warning" };
  const key = share.participants.length > 0 ? "bannerShared" : "bannerLink";
  return { ...base, key, tone: "info" };
}

export function endingSoon(expiresAt: number, now: number): boolean {
  return expiresAt - now <= WORKSPACE_SHARE_WARNING_MS;
}

export function formatShareTime(at: number, locale?: string): string {
  return new Date(at).toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
