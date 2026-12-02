import { describe, expect, it } from "vitest";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import {
  buildCheckInPrompt,
  checkInDraftError,
  checkInName,
  checkInRow,
  classifyCheckInError,
  emptyCheckInDraft,
  isCheckInSchedule,
  latestResult,
  maskForDisplay,
  RESULT_EXCERPT_MAX,
  type CheckInDraft,
} from "./model";

const AGENT = "11111111-1111-4111-8111-111111111111";
const draft = (over: Partial<CheckInDraft> = {}): CheckInDraft => ({
  ...emptyCheckInDraft(),
  subject: "Launch brief in Notion",
  trigger: "schedule",
  cadence: "hourly",
  ...over,
});
const schedule = (over: Partial<ScheduleSummary> = {}): ScheduleSummary => ({
  id: "s1",
  name: "Check-in: Launch brief in Notion",
  prompt: "p",
  cadence: { type: "cron", expression: "0 * * * *" },
  target: { type: "agent", agentId: AGENT },
  status: "active",
  createdAt: "2026-11-22T00:00:00Z",
  updatedAt: "2026-11-22T00:00:00Z",
  nextRunAt: "2026-11-22T10:00:00Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
  ...over,
});
const run = (over: Partial<ScheduleRun>): ScheduleRun => ({
  id: "r",
  scheduledFor: "2026-11-22T09:00:00Z",
  startedAt: "2026-11-22T09:00:00Z",
  endedAt: "2026-11-22T09:01:00Z",
  status: "succeeded",
  agentId: AGENT,
  output: null,
  error: null,
  ...over,
});

describe("check-in draft", () => {
  it("starts with no trigger and no cadence: nothing is invented", () => {
    const empty = emptyCheckInDraft();
    expect(empty.trigger).toBeNull();
    expect(empty.cadence).toBeNull();
    expect(checkInDraftError(empty)).toBe("subject_required");
    expect(checkInDraftError({ ...empty, subject: "Inbox" })).toBe("trigger_required");
  });
  it("needs a cadence for a schedule and none for a manual check-in", () => {
    expect(checkInDraftError(draft({ cadence: null }))).toBe("cadence_required");
    expect(checkInDraftError(draft())).toBeNull();
    expect(checkInDraftError(draft({ trigger: "manual", cadence: null }))).toBeNull();
  });
  it("sends a source trigger to Tasks instead of saving a schedule", () => {
    expect(checkInDraftError(draft({ trigger: "source" }))).toBe("source_in_tasks");
  });
  it("bounds the text and refuses credentials", () => {
    expect(checkInDraftError(draft({ subject: "x".repeat(121) }))).toBe("subject_too_long");
    expect(checkInDraftError(draft({ focus: "y".repeat(601) }))).toBe("focus_too_long");
    expect(checkInDraftError(draft({ focus: "use token=abc123456789" }))).toBe("secret");
    expect(checkInDraftError(draft({ subject: "Bearer abcdefghijklmnop" }))).toBe("secret");
    expect(checkInDraftError(draft({ focus: "key ghp_abcdefghijklmnopqrstu" }))).toBe("secret");
  });
});

describe("check-in prompt and name", () => {
  it("asks only to look and report, in a few sentences, with no approvals", () => {
    const prompt = buildCheckInPrompt({ subject: " Inbox ", focus: "anything from legal" });
    expect(prompt).toContain("Check-in on: Inbox");
    expect(prompt).toContain("Look for: anything from legal");
    expect(prompt).toMatch(/Look only\. Do not change, send, delete or buy/);
    expect(prompt).toMatch(/do not ask me to approve/);
    expect(prompt).toMatch(/at most three short sentences/);
    expect(buildCheckInPrompt({ subject: "Inbox", focus: "" })).not.toContain("Look for");
  });
  it("marks the kind in the schedule name and reads it back", () => {
    expect(checkInName(draft())).toBe("Check-in: Launch brief in Notion");
    expect(checkInName(draft({ trigger: "manual" }))).toBe(
      "Check-in (on request): Launch brief in Notion",
    );
    expect(checkInRow(schedule()).trigger).toBe("schedule");
    const manual = checkInRow(schedule({ name: "Check-in (on request): Inbox", status: "paused" }));
    expect(manual).toMatchObject({
      trigger: "manual",
      subject: "Inbox",
      paused: true,
      nextRunAt: null,
    });
  });
  it("recognizes only this chat's check-ins", () => {
    expect(isCheckInSchedule(schedule(), AGENT)).toBe(true);
    expect(isCheckInSchedule(schedule(), "22222222-2222-4222-8222-222222222222")).toBe(false);
    expect(isCheckInSchedule(schedule({ name: "Bot heartbeat" }), AGENT)).toBe(false);
    expect(isCheckInSchedule(schedule({ name: null }), AGENT)).toBe(false);
    expect(
      isCheckInSchedule(
        schedule({ target: { type: "new-agent", config: { provider: "x", cwd: "/" } } as never }),
        AGENT,
      ),
    ).toBe(false);
  });
  it("labels a preset cadence and leaves other cadences as custom", () => {
    expect(checkInRow(schedule()).cadence).toBe("hourly");
    expect(
      checkInRow(schedule({ cadence: { type: "cron", expression: "5 4 * * 1" } })).cadence,
    ).toBeNull();
  });
});

describe("latest result", () => {
  it("claims nothing when the host recorded no run", () => {
    expect(latestResult([])).toBeNull();
  });
  it("uses the newest recorded run, bounds it and masks credentials", () => {
    const result = latestResult([
      run({ id: "old", startedAt: "2026-11-21T09:00:00Z", output: "old" }),
      run({
        id: "new",
        output: `Found it. Authorization: Bearer abcdefghijklmnop ${"z".repeat(400)}`,
      }),
    ]);
    expect(result?.status).toBe("succeeded");
    expect(result?.excerpt).not.toContain("abcdefghijklmnop");
    expect(result?.excerpt).toContain("[redacted]");
    expect(result?.excerpt?.length).toBeLessThanOrEqual(RESULT_EXCERPT_MAX + 1);
  });
  it("never shows output for a failed run", () => {
    expect(
      latestResult([run({ status: "failed", output: "secret", error: "x" })])?.excerpt,
    ).toBeNull();
  });
  it("masks keys, tokens and JWT-shaped text", () => {
    expect(maskForDisplay("sk-abcdefghijklmnop and eyJabcdefgh.abcdefghij.sig")).toBe(
      "[redacted] and [redacted]",
    );
  });
});

describe("host error classes", () => {
  it.each([
    ["SCHEDULE_TARGET_BUSY: Bot is busy", "busy"],
    ["SONG_RUNTIME_PAUSED", "paused"],
    ["SCHEDULE_GUARD_CADENCE_BELOW_FLOOR: too often", "floor"],
    ["SCHEDULE_GUARD_ENABLED_CAP_REACHED", "cap"],
    ["Permission denied for automation", "denied"],
    ["boom", "failed"],
  ])("%s -> %s", (text, kind) => {
    expect(classifyCheckInError(new Error(text)).kind).toBe(kind);
  });
  it("keeps only a code, never the raw message", () => {
    expect(classifyCheckInError("something with sk-abcdefghijklmnop")).toEqual({
      kind: "failed",
      code: "CHECK_IN_UNAVAILABLE",
    });
  });
});
