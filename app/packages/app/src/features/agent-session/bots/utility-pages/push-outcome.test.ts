// Based on hermes-conduit (MIT): Hermes Conduit desktop src/renderer/src/state/cron.ts
// (pushOutcomeText, pushReasonText), github.com/kaishi00/hermes-conduit-desktop at 9670763,
// Copyright (c) 2026 Hermes Conduit. The cases are rewritten for Amble's push reasons.
import { describe, expect, test } from "vitest";
import { pushOutcomeText, pushReasonText } from "./push-outcome";

const t = (key: string) => key;

describe("schedule push outcome text", () => {
  test("shows whether the notification went out", () => {
    expect(pushOutcomeText(t, { outcome: "delivered" })).toBe("Notified");
    expect(pushOutcomeText(t, { outcome: "muted" })).toBe("Not notified");
    expect(pushOutcomeText(t, { outcome: "failed" })).toBe("Notification failed");
    expect(pushOutcomeText(t, { outcome: "uncertain" })).toBe("May not have notified");
    expect(pushOutcomeText(t, { outcome: "pending" })).toBe("Notifying…");
  });

  test("adds the reason when it is one a person can act on", () => {
    expect(pushOutcomeText(t, { outcome: "muted", reason: "notifications_off" })).toBe(
      "Not notified · Notifications off",
    );
    expect(pushOutcomeText(t, { outcome: "muted", reason: "on_screen" })).toBe(
      "Not notified · Chat on screen",
    );
    expect(pushOutcomeText(t, { outcome: "muted", reason: "nothing_to_report" })).toBe(
      "Not notified · Nothing to report",
    );
    expect(pushOutcomeText(t, { outcome: "muted", reason: "no_paired_device" })).toBe(
      "Not notified · No paired device",
    );
    expect(pushOutcomeText(t, { outcome: "failed", reason: "http:429" })).toBe(
      "Notification failed · Push service refused",
    );
    expect(pushOutcomeText(t, { outcome: "uncertain", reason: "timed_out" })).toBe(
      "May not have notified · Timed out",
    );
  });

  test("leaves out a reason that has no words yet", () => {
    expect(pushReasonText(t, "something_new")).toBeNull();
    expect(pushOutcomeText(t, { outcome: "failed", reason: "something_new" })).toBe(
      "Notification failed",
    );
  });
});
