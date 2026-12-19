// Adapted from Hermes Conduit desktop, src/renderer/src/state/cron.ts
// (pushReasonText and pushOutcomeText), MIT, github.com/kaishi00/hermes-conduit-desktop
// at 9670763, Copyright (c) 2026 Hermes Conduit, and changed for Amble's push reasons
// and short UI text.
import type { ScheduleRunPushOutcome } from "@getpaseo/protocol/schedule/types";

type Translate = (key: string) => string;

/** The reason in words, for the reasons a person can act on or would want to know. */
export function pushReasonText(t: Translate, reason: string | undefined): string | null {
  if (!reason) return null;
  const head = reason.split(":")[0];
  switch (head) {
    case "notifications_off":
    case "job_muted":
    case "warnings_off":
      return t("Notifications off");
    case "no_paired_device":
    case "unpaired":
      return t("No paired device");
    case "nothing_to_report":
      return t("Nothing to report");
    case "on_screen":
    case "chat_muted":
      return t("Chat on screen");
    case "device_preferences":
      return t("Device settings");
    default:
      return deliveryReasonText(t, head);
  }
}

/** Why a notification that should have gone out did not arrive. */
function deliveryReasonText(t: Translate, head: string): string | null {
  switch (head) {
    case "unreachable":
    case "certificate":
      return t("Host unreachable");
    case "timed_out":
      return t("Timed out");
    case "queue_full":
      return t("Too many notifications waiting");
    case "host_stopped":
      return t("Host stopped");
    case "http":
    case "relay_refused":
    case "provider":
    case "provider_rejected":
      return t("Push service refused");
    case "send_error":
      return t("Could not send");
    default:
      return null;
  }
}

/** A run row's line for its notification: the outcome, then why when there is a word for it. */
export function pushOutcomeText(t: Translate, outcome: ScheduleRunPushOutcome): string {
  const kind = {
    delivered: t("Notified"),
    muted: t("Not notified"),
    failed: t("Notification failed"),
    uncertain: t("May not have notified"),
    pending: t("Notifying…"),
  }[outcome.outcome];
  const why = pushReasonText(t, outcome.reason);
  return why ? `${kind} · ${why}` : kind;
}
