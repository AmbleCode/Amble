import type { StatusBadgeVariant } from "@/components/ui/status-badge";
import type { FreshnessState } from "./model";

type Translate = (key: string, options: { defaultValue: string; time?: string }) => string;

export type FreshnessAction = "capture" | "check" | "checkAgain" | "retry" | "review" | null;

export interface FreshnessPresentation {
  /** Short outcome label: what this attachment currently sends or what the check found. */
  badge: string;
  variant: StatusBadgeVariant;
  /** One muted sentence, only where the badge alone cannot explain the outcome. */
  hint: string | null;
  action: FreshnessAction;
}

/** Captures from an earlier day carry the date so the time is not mistaken for today. */
export function formatCaptureTime(capturedAt: number, now = Date.now()): string {
  const captured = new Date(capturedAt);
  const sameDay = captured.toDateString() === new Date(now).toDateString();
  return sameDay
    ? captured.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : captured.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

const key = (name: string) => `workspaceChrome.composer.fileFreshness.${name}`;

/**
 * Maps model state to calm, outcome-named copy. Every label describes what the message will
 * send or what the last explicit check found; nothing claims the file is being watched.
 */
export function describeFreshness(
  state: FreshnessState,
  captureTime: string | null,
  t: Translate,
): FreshnessPresentation {
  const time = captureTime ?? "";
  const keeps = captureTime
    ? t(key("hint.keepsCapture"), {
        defaultValue: "The text captured {{time}} stays attached.",
        time,
      })
    : t(key("hint.pathOnly"), { defaultValue: "Only the file path is sent." });
  switch (state.status) {
    case "reference":
      return {
        badge: t(key("badge.reference"), { defaultValue: "Path only" }),
        variant: "muted",
        hint: null,
        action: "capture",
      };
    case "unchecked":
      return {
        badge: t(key("badge.captured"), { defaultValue: "Text captured {{time}}", time }),
        variant: "muted",
        hint: null,
        action: "check",
      };
    case "checking":
      return {
        badge: captureTime
          ? t(key("badge.checking"), { defaultValue: "Checking…" })
          : t(key("badge.capturing"), { defaultValue: "Capturing…" }),
        variant: "muted",
        hint: null,
        action: captureTime ? "check" : "capture",
      };
    case "current":
      return {
        badge: t(key("badge.current"), { defaultValue: "Unchanged at last check" }),
        variant: "success",
        hint: null,
        action: "checkAgain",
      };
    case "changed":
      return {
        badge: t(key("badge.changed"), { defaultValue: "Changed since capture" }),
        variant: "warning",
        hint: t(key("hint.changed"), {
          defaultValue:
            "The message sends the text captured {{time}} until you attach the latest version.",
          time,
        }),
        action: "review",
      };
    case "unavailable":
      if (state.code === "FILE_FRESHNESS_SCOPE_CHANGED")
        return {
          badge: t(key("badge.scopeChanged"), { defaultValue: "From another workspace" }),
          variant: "warning",
          hint: t(key("hint.scopeChanged"), {
            defaultValue:
              "Captured on another computer or workspace. Remove it and attach the file from this workspace.",
          }),
          action: null,
        };
      if (state.code === "FILE_FRESHNESS_UNSUPPORTED_SOURCE")
        return {
          badge: t(key("badge.unsupported"), { defaultValue: "Text can't be captured" }),
          variant: "muted",
          hint: `${t(key("hint.unsupported"), {
            defaultValue: "Capture supports UTF-8 text files up to 256 KiB in this workspace.",
          })} ${keeps}`,
          action: "retry",
        };
      return {
        badge: t(key("badge.unavailable"), { defaultValue: "Can't read file" }),
        variant: "error",
        hint: `${t(key("hint.unavailable"), {
          defaultValue: "Check the connection and your access to this project.",
        })} ${keeps}`,
        action: "retry",
      };
  }
}
