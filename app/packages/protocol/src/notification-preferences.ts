// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

export interface QuietHours {
  /** Local wall-clock HH:MM, inclusive. */
  start: string;
  /** Local wall-clock HH:MM, exclusive. A range that crosses midnight is allowed. */
  end: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  /** Send pushes without message text, commands or paths. */
  hidePreviews: boolean;
  events: {
    agentPermission: boolean;
    agentError: boolean;
    agentFinished: boolean;
    terminalNeedsInput: boolean;
    terminalFinished: boolean;
  };
  plugins: {
    enabled: boolean;
    muted: string[];
  };
  /** Absent means no quiet hours. */
  quietHours?: QuietHours;
}

export const NotificationEventsPreferencesSchema = z.object({
  agentPermission: z.boolean().optional(),
  agentError: z.boolean().optional(),
  agentFinished: z.boolean().optional(),
  terminalNeedsInput: z.boolean().optional(),
  terminalFinished: z.boolean().optional(),
});

export const NotificationPluginsPreferencesSchema = z.object({
  enabled: z.boolean().optional(),
  muted: z.array(z.string()).optional(),
});

export const QuietHoursSchema = z.object({
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

export const NotificationPreferencesSchema = z.object({
  enabled: z.boolean().optional(),
  hidePreviews: z.boolean().optional(),
  events: NotificationEventsPreferencesSchema.optional(),
  plugins: NotificationPluginsPreferencesSchema.optional(),
  quietHours: QuietHoursSchema.optional(),
});

export type NotificationPreferencesInput = z.infer<typeof NotificationPreferencesSchema>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  hidePreviews: false,
  events: {
    agentPermission: true,
    agentError: true,
    agentFinished: false,
    terminalNeedsInput: true,
    terminalFinished: false,
  },
  plugins: {
    enabled: true,
    muted: [],
  },
};

const QUIET_HOURS_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function quietHourMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = QUIET_HOURS_TIME.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Returns a valid range, or undefined for absent/invalid values (absence means off). */
export function normalizeQuietHours(raw: unknown): QuietHours | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const candidate = raw as { start?: unknown; end?: unknown };
  const start = quietHourMinutes(candidate.start);
  const end = quietHourMinutes(candidate.end);
  if (start === null || end === null || start === end) return undefined;
  const format = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return { start: format(start), end: format(end) };
}

/** Whether local wall-clock time falls inside a quiet-hours range. */
export function isQuietHoursAt(range: QuietHours, now: Date = new Date()): boolean {
  const start = quietHourMinutes(range.start);
  const end = quietHourMinutes(range.end);
  if (start === null || end === null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export type NotificationKind =
  | { kind: "agent"; reason: "permission" | "error" | "finished" }
  | { kind: "terminal"; reason: "needs_input" | "finished" }
  | { kind: "plugin"; pluginId: string };

export function normalizeNotificationPreferences(raw?: unknown): NotificationPreferences {
  if (!raw || typeof raw !== "object") {
    return {
      enabled: DEFAULT_NOTIFICATION_PREFERENCES.enabled,
      hidePreviews: DEFAULT_NOTIFICATION_PREFERENCES.hidePreviews,
      events: { ...DEFAULT_NOTIFICATION_PREFERENCES.events },
      plugins: {
        enabled: DEFAULT_NOTIFICATION_PREFERENCES.plugins.enabled,
        muted: [...DEFAULT_NOTIFICATION_PREFERENCES.plugins.muted],
      },
    };
  }

  const candidate = raw as {
    enabled?: unknown;
    hidePreviews?: unknown;
    events?: unknown;
    plugins?: unknown;
  };
  const eventsCandidate =
    candidate.events && typeof candidate.events === "object"
      ? (candidate.events as Record<string, unknown>)
      : {};
  const pluginsCandidate =
    candidate.plugins && typeof candidate.plugins === "object"
      ? (candidate.plugins as { enabled?: unknown; muted?: unknown })
      : {};

  const muted = Array.isArray(pluginsCandidate.muted)
    ? Array.from(
        new Set(
          pluginsCandidate.muted
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter((item) => item.length > 0),
        ),
      ).sort()
    : [...DEFAULT_NOTIFICATION_PREFERENCES.plugins.muted];

  const quietHours = normalizeQuietHours((raw as { quietHours?: unknown }).quietHours);

  return {
    enabled:
      typeof candidate.enabled === "boolean"
        ? candidate.enabled
        : DEFAULT_NOTIFICATION_PREFERENCES.enabled,
    hidePreviews:
      typeof candidate.hidePreviews === "boolean"
        ? candidate.hidePreviews
        : DEFAULT_NOTIFICATION_PREFERENCES.hidePreviews,
    events: {
      agentPermission:
        typeof eventsCandidate.agentPermission === "boolean"
          ? eventsCandidate.agentPermission
          : DEFAULT_NOTIFICATION_PREFERENCES.events.agentPermission,
      agentError:
        typeof eventsCandidate.agentError === "boolean"
          ? eventsCandidate.agentError
          : DEFAULT_NOTIFICATION_PREFERENCES.events.agentError,
      agentFinished:
        typeof eventsCandidate.agentFinished === "boolean"
          ? eventsCandidate.agentFinished
          : DEFAULT_NOTIFICATION_PREFERENCES.events.agentFinished,
      terminalNeedsInput:
        typeof eventsCandidate.terminalNeedsInput === "boolean"
          ? eventsCandidate.terminalNeedsInput
          : DEFAULT_NOTIFICATION_PREFERENCES.events.terminalNeedsInput,
      terminalFinished:
        typeof eventsCandidate.terminalFinished === "boolean"
          ? eventsCandidate.terminalFinished
          : DEFAULT_NOTIFICATION_PREFERENCES.events.terminalFinished,
    },
    plugins: {
      enabled:
        typeof pluginsCandidate.enabled === "boolean"
          ? pluginsCandidate.enabled
          : DEFAULT_NOTIFICATION_PREFERENCES.plugins.enabled,
      muted,
    },
    ...(quietHours ? { quietHours } : {}),
  };
}

/** Permission prompts and terminal input wait on the person; they break through quiet hours. */
function breaksQuietHours(target: NotificationKind): boolean {
  return (
    (target.kind === "agent" && target.reason === "permission") ||
    (target.kind === "agent" && target.reason === "error") ||
    (target.kind === "terminal" && target.reason === "needs_input")
  );
}

export function shouldDeliverNotification(
  prefs: NotificationPreferences,
  target: NotificationKind,
  now: Date = new Date(),
): boolean {
  if (!prefs.enabled) {
    return false;
  }
  if (prefs.quietHours && !breaksQuietHours(target) && isQuietHoursAt(prefs.quietHours, now)) {
    return false;
  }

  switch (target.kind) {
    case "agent":
      switch (target.reason) {
        case "permission":
          return prefs.events.agentPermission;
        case "error":
          return prefs.events.agentError;
        case "finished":
          return prefs.events.agentFinished;
      }
      break;
    case "terminal":
      switch (target.reason) {
        case "needs_input":
          return prefs.events.terminalNeedsInput;
        case "finished":
          return prefs.events.terminalFinished;
      }
      break;
    case "plugin":
      if (!prefs.plugins.enabled) {
        return false;
      }
      return !prefs.plugins.muted.includes(target.pluginId);
  }
}
