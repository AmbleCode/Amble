import { describe, expect, it } from "vitest";
import {
  describeLaterWhen,
  laterRunAt,
  offersSendLater,
  parseLaterCommand,
  parseLaterWhen,
} from "./later";

const NOW = new Date("2026-12-04T21:00:00").getTime();

describe("parseLaterWhen", () => {
  it("reads durations with one or two units", () => {
    expect(parseLaterWhen("2h", NOW)).toEqual({ kind: "delay", ms: 2 * 3_600_000 });
    expect(parseLaterWhen("45m", NOW)).toEqual({ kind: "delay", ms: 45 * 60_000 });
    expect(parseLaterWhen("2h30m", NOW)).toEqual({
      kind: "delay",
      ms: 2 * 3_600_000 + 30 * 60_000,
    });
    expect(parseLaterWhen("1 hour 30 minutes", NOW)).toEqual({
      kind: "delay",
      ms: 90 * 60_000,
    });
    expect(parseLaterWhen("1d", NOW)).toEqual({ kind: "delay", ms: 86_400_000 });
  });

  it("reads a clock time, today when it is still ahead and tomorrow when it passed", () => {
    expect(parseLaterWhen("9:30 pm", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-04T21:30:00").getTime(),
    });
    expect(parseLaterWhen("21:30", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-04T21:30:00").getTime(),
    });
    expect(parseLaterWhen("9pm", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-04T21:00:00").getTime() + 24 * 3_600_000,
    });
    expect(parseLaterWhen("9:30 am", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-05T09:30:00").getTime(),
    });
  });

  it("reads the usage reset", () => {
    expect(parseLaterWhen("reset", NOW)).toEqual({ kind: "reset" });
    expect(parseLaterWhen("RESET", NOW)).toEqual({ kind: "reset" });
  });

  it("reads a calendar date, with or without a clock time", () => {
    expect(parseLaterWhen("2026-12-10", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-10T09:00:00").getTime(),
    });
    expect(parseLaterWhen("2026-12-10 9:30 pm", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-10T21:30:00").getTime(),
    });
    expect(parseLaterWhen("2026-12-10 21:30", NOW)).toEqual({
      kind: "at",
      at: new Date("2026-12-10T21:30:00").getTime(),
    });
  });

  it("rejects a past date, a date past 30 days, and an impossible day", () => {
    expect(parseLaterWhen("2026-12-04 9:00 am", NOW)).toBeNull();
    expect(parseLaterWhen("2027-01-04", NOW)).toBeNull();
    expect(parseLaterWhen("2026-02-30", NOW)).toBeNull();
    expect(parseLaterWhen("2026-12-10 soon", NOW)).toBeNull();
  });

  it("rejects a phrase that is not a time, or has words after it", () => {
    expect(parseLaterWhen("soon", NOW)).toBeNull();
    expect(parseLaterWhen("2h later", NOW)).toBeNull();
    expect(parseLaterWhen("", NOW)).toBeNull();
    expect(parseLaterWhen("13pm", NOW)).toBeNull();
  });
});

describe("parseLaterCommand", () => {
  it("reads the time at the start and keeps the message", () => {
    expect(parseLaterCommand("/later 2h Fix the parser", NOW)).toEqual({
      when: { kind: "delay", ms: 2 * 3_600_000 },
      message: "Fix the parser",
    });
    expect(parseLaterCommand("/later 9:30 pm Ship the release", NOW)).toMatchObject({
      when: { kind: "at" },
      message: "Ship the release",
    });
    expect(parseLaterCommand("/later reset Check usage", NOW)).toEqual({
      when: { kind: "reset" },
      message: "Check usage",
    });
    expect(parseLaterCommand("/later 2026-12-10 9:30 pm Ship the release", NOW)).toEqual({
      when: { kind: "at", at: new Date("2026-12-10T21:30:00").getTime() },
      message: "Ship the release",
    });
    expect(parseLaterCommand("/later 2026-12-10 Ship the release", NOW)).toEqual({
      when: { kind: "at", at: new Date("2026-12-10T09:00:00").getTime() },
      message: "Ship the release",
    });
  });

  it("leaves a message that begins with a word alone", () => {
    expect(parseLaterCommand("/later 3 bugs to fix", NOW)).toBeNull();
    expect(parseLaterCommand("/later", NOW)).toBeNull();
    expect(parseLaterCommand("later 2h x", NOW)).toBeNull();
  });
});

describe("describeLaterWhen", () => {
  it("says the same thing the schedule will do", () => {
    expect(describeLaterWhen({ kind: "delay", ms: 2 * 3_600_000 }, NOW)).toBe("In 2h");
    expect(describeLaterWhen({ kind: "delay", ms: 90 * 60_000 }, NOW)).toBe("In 1h 30m");
    expect(describeLaterWhen({ kind: "reset" }, NOW)).toBe("When usage resets");
    expect(
      describeLaterWhen(
        { kind: "at", at: new Date("2026-12-04T21:30:00").getTime() },
        NOW,
        "en-US",
      ),
    ).toBe("At 9:30 PM");
    expect(
      describeLaterWhen(
        { kind: "at", at: new Date("2026-12-10T09:00:00").getTime() },
        NOW,
        "en-US",
      ),
    ).toBe("At 9:00 AM on Dec 10");
  });

  it("resolves delay and clock times, not a reset", () => {
    expect(laterRunAt({ kind: "delay", ms: 60_000 }, NOW)).toBe(NOW + 60_000);
    expect(laterRunAt({ kind: "at", at: NOW + 5_000 }, NOW)).toBe(NOW + 5_000);
    expect(laterRunAt({ kind: "reset" }, NOW)).toBeNull();
  });
});

describe("offersSendLater", () => {
  it("offers Send later only under the Queue choice", () => {
    expect(offersSendLater("queue")).toBe(true);
    expect(offersSendLater("steer")).toBe(false);
    expect(offersSendLater("interrupt")).toBe(false);
  });
});
