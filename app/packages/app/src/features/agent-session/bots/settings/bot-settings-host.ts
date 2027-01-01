import { useShallow } from "zustand/shallow";
import { useSessionStore } from "@/stores/session-store";

/**
 * What this computer says it can answer for a Bot's own page. The names are the contract with the
 * host: each optional boolean appears in `server_info.features`, and the pane draws the matching
 * rows only when it is true. An older computer sends none of them and the pane looks as it did.
 */
export const BOT_SETTINGS_CAPABILITIES = {
  pause: "botPause",
  notifications: "botNotifications",
  activity: "botActivity",
  reset: "botReset",
  grants: "botGrants",
} as const;

export interface BotSettingsCapabilities {
  pause: boolean;
  notifications: boolean;
  activity: boolean;
  reset: boolean;
  grants: boolean;
}

const NONE: BotSettingsCapabilities = {
  pause: false,
  notifications: false,
  activity: false,
  reset: false,
  grants: false,
};

/** Read once per pane; unknown flags are simply absent on an older computer. */
export function useBotSettingsCapabilities(
  serverId: string | null | undefined,
): BotSettingsCapabilities {
  const id = serverId?.trim() ?? "";
  return useSessionStore(
    useShallow((state): BotSettingsCapabilities => {
      if (!id) return NONE;
      const features = state.sessions[id]?.serverInfo?.features as unknown as
        | Record<string, boolean | undefined>
        | undefined;
      if (!features) return NONE;
      return {
        pause: features[BOT_SETTINGS_CAPABILITIES.pause] === true,
        notifications: features[BOT_SETTINGS_CAPABILITIES.notifications] === true,
        activity: features[BOT_SETTINGS_CAPABILITIES.activity] === true,
        reset: features[BOT_SETTINGS_CAPABILITIES.reset] === true,
        grants: features[BOT_SETTINGS_CAPABILITIES.grants] === true,
      };
    }),
  );
}

export type BotNotifyLevel = "all" | "needsInput" | "none";

/**
 * The host-owned halves of a Bot's page, supplied by whoever can answer for the computer. A part is
 * absent when its computer did not advertise it, so the pane never draws a row it cannot fill. The
 * app's own screen supplies none yet: the host contract is recorded in the design note, and the
 * rows appear when a host and its port arrive together.
 */
export interface BotSettingsHostPort {
  pause?: {
    paused: boolean;
    pending: boolean;
    failure: string | null;
    setPaused(paused: boolean): void;
    /** The clock time a timed pause ends. */
    ends?: string | null;
    /** The pause ends at the next midnight. */
    restOfDay?: boolean;
    /** Absent where a computer holding the Bot takes no end time. */
    pauseFor?(length: "hour" | "today"): void;
  };
  notifications?: {
    level: BotNotifyLevel;
    pending: boolean;
    failure: string | null;
    setLevel(level: BotNotifyLevel): void;
  };
  activity?: {
    running: number;
    queued: number;
    needsInput: number;
    finished: number;
    open(): void;
  };
  reset?: {
    plan: BotResetPlan | null;
    pending: boolean;
    failure: string | null;
    loadPlan(): void;
    reset(): void;
  };
  grants?: {
    grants: readonly BotSettingsGrant[];
    pending: boolean;
    failure: string | null;
    setGrant(kind: BotSettingsGrantKind, ref: string, granted: boolean): void;
  };
}

export interface BotResetPlan {
  conversations: number;
  memories: number;
  memoriesFormed: number;
  schedules: number;
  goals: number;
  checkIns: number;
  standingApprovals: number;
  conversationsKept: number;
}

export type BotSettingsGrantKind = "app" | "skill";

export interface BotSettingsGrant {
  kind: BotSettingsGrantKind;
  ref: string;
  label: string;
  granted: boolean;
  /** False when the computer withholds it, so this Bot can never be granted more. */
  allowed: boolean;
}
