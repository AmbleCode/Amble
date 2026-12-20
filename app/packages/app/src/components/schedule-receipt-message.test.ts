import { describe, expect, it } from "vitest";
import { formatReceiptDuration, presentNotificationMessage } from "./schedule-receipt-message";

const formatters = {
  dateTime: (date: Date) => `D(${date.toISOString().slice(0, 16)})`,
  time: (date: Date) => `T(${date.toISOString().slice(11, 16)})`,
  day: (date: Date) => date.toISOString().slice(0, 10),
};
const marker = "[schedule-run:7f5a4986:8b7ba603-7502-4ac4-a40f-20ffaa3c6568:succeeded]";

describe("presentNotificationMessage", () => {
  it("shows a finished run with local-style times and a spoken duration", () => {
    const stored = `Scheduled run succeeded 2026-12-20T05:10:08.106Z; started 2026-12-20T05:10:00.236Z; duration 7s. Review saved run details before retrying. ${marker}`;
    expect(presentNotificationMessage(stored, formatters)).toBe(
      "Scheduled run succeeded D(2026-12-20T05:10). Started T(05:10), took 7 seconds. Review saved run details before retrying.",
    );
  });

  it("shows the whole start date when the run crossed midnight", () => {
    const stored = `Scheduled run failed 2026-12-21T00:01:00.000Z; started 2026-12-20T23:58:00.000Z; duration 180s. Review. ${marker}`;
    expect(presentNotificationMessage(stored, formatters)).toContain(
      "Started D(2026-12-20T23:58), took 3 minutes.",
    );
  });

  it("shows a recorded start without ISO text or the marker", () => {
    const stored = `Scheduled run recorded 2026-12-20T05:10:00.236Z; due 2026-12-20T05:10:00.000Z. Provider acceptance is not implied. Details: this conversation's scheduled tasks. ${marker}`;
    const text = presentNotificationMessage(stored, formatters);
    expect(text).toMatch(/^Scheduled run started D\(.*\), due D\(.*\)\. Provider acceptance/);
    expect(text).not.toContain("schedule-run:");
  });

  it("leaves any other notification alone", () => {
    expect(presentNotificationMessage("Switched to Key 2.", formatters)).toBe("Switched to Key 2.");
  });
});

describe("formatReceiptDuration", () => {
  it("speaks seconds and minutes", () => {
    expect(formatReceiptDuration(1)).toBe("1 second");
    expect(formatReceiptDuration(65)).toBe("1 minute 5 seconds");
    expect(formatReceiptDuration(120)).toBe("2 minutes");
  });
});
