import { describe, expect, it } from "vitest";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import {
  buildCheckInPrompt,
  checkInItems,
  checkInRow,
  findDuplicateCheckIn,
  isCheckInSchedule,
  itemDismissalKey,
  latestResult,
  needsFromOutput,
  parseCheckInOffer,
  workOnItMessage,
} from "./model";

const AGENT = "11111111-1111-4111-8111-111111111111";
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
const run = (over: Partial<ScheduleRun> = {}): ScheduleRun => ({
  id: "r1",
  scheduledFor: "2026-11-22T09:00:00Z",
  startedAt: "2026-11-22T09:00:00Z",
  endedAt: "2026-11-22T09:00:30Z",
  status: "succeeded",
  agentId: AGENT,
  output: null,
  error: null,
  ...over,
});
const offered = (over: Record<string, unknown> = {}) => ({
  type: "unknown" as const,
  input: {},
  output: { structuredContent: { type: "offered", subject: "Inbox", note: "n", ...over } },
});

describe("duplicate check-ins", () => {
  it("finds the same subject however it is written, paused or not", () => {
    for (const subject of [
      "launch brief in notion",
      "  LAUNCH   Brief in Notion ",
      "Launch brief in Notion",
    ]) {
      expect(findDuplicateCheckIn([schedule()], AGENT, subject)?.name).toBe(
        "Check-in: Launch brief in Notion",
      );
    }
    expect(
      findDuplicateCheckIn(
        [schedule({ name: "Check-in (on request): Inbox", status: "paused" })],
        AGENT,
        "inbox",
      )?.paused,
    ).toBe(true);
  });
  it("ignores other subjects, other chats and ordinary schedules", () => {
    expect(findDuplicateCheckIn([schedule()], AGENT, "Your inbox")).toBeNull();
    expect(
      findDuplicateCheckIn(
        [schedule({ target: { type: "agent", agentId: "22222222-2222-4222-8222-222222222222" } })],
        AGENT,
        "Launch brief in Notion",
      ),
    ).toBeNull();
    expect(
      findDuplicateCheckIn([schedule({ name: "Morning brief" })], AGENT, "Morning brief"),
    ).toBeNull();
    expect(findDuplicateCheckIn([schedule()], AGENT, "   ")).toBeNull();
  });
});

describe("parseCheckInOffer", () => {
  it("reads only a completed offer result", () => {
    expect(parseCheckInOffer("mcp__amble__offer_check_in", "completed", offered())).toEqual({
      subject: "Inbox",
      focus: "",
      link: null,
    });
    expect(
      parseCheckInOffer("offer_check_in", "completed", offered({ focus: "invoices" }))?.focus,
    ).toBe("invoices");
    expect(parseCheckInOffer("offer_check_in", "running", offered())).toBeNull();
    expect(parseCheckInOffer("offer_check_in", "failed", offered())).toBeNull();
    expect(parseCheckInOffer("create_schedule", "completed", offered())).toBeNull();
    expect(parseCheckInOffer("offer_check_in", "completed", undefined)).toBeNull();
  });
  it("reads a JSON string result and refuses a result that is not an offer", () => {
    const text = JSON.stringify({ type: "offered", subject: "Inbox" });
    expect(
      parseCheckInOffer("offer_check_in", "completed", { type: "unknown", output: text })?.subject,
    ).toBe("Inbox");
    expect(
      parseCheckInOffer("offer_check_in", "completed", {
        type: "unknown",
        output: { structuredContent: { type: "error", subject: "Inbox" } },
      }),
    ).toBeNull();
  });
  it("re-checks the text, and only keeps a plain http(s) link", () => {
    expect(
      parseCheckInOffer("offer_check_in", "completed", offered({ subject: "x".repeat(121) })),
    ).toBeNull();
    expect(
      parseCheckInOffer("offer_check_in", "completed", offered({ focus: "token: abcdef123456" })),
    ).toBeNull();
    expect(
      parseCheckInOffer("offer_check_in", "completed", offered({ link: "javascript:alert(1)" }))
        ?.link,
    ).toBeNull();
    expect(
      parseCheckInOffer(
        "offer_check_in",
        "completed",
        offered({ link: "https://example.com/a?token=1" }),
      )?.link,
    ).toBe("https://example.com/a");
  });
});

describe("items", () => {
  it("reads the last Needs you line, masked and bounded, and nothing for nothing", () => {
    expect(needsFromOutput("Looked.\nNeeds you: Reply to Dana")).toBe("Reply to Dana");
    expect(needsFromOutput("Looked.\n- needs you:  Pay the bill. Bearer abcdefgh12345678")).toBe(
      "Pay the bill. [redacted]",
    );
    expect(needsFromOutput(`Needs you: ${"a".repeat(400)}`)?.length).toBe(201);
    for (const none of [
      "Needs you: nothing",
      "Needs you: None.",
      "Needs you: no action",
      "Needs you:",
      "All quiet",
      null,
    ]) {
      expect(needsFromOutput(none)).toBeNull();
    }
    expect(needsFromOutput("Needs you: a\nNeeds you: b")).toBe("b");
  });
  it("comes only from a succeeded run the host recorded", () => {
    expect(latestResult([run({ output: "x\nNeeds you: Call Sam" })])?.needs).toBe("Call Sam");
    expect(
      latestResult([run({ status: "failed", output: "Needs you: Call Sam", error: "e" })])?.needs,
    ).toBeNull();
    expect(
      latestResult([run({ status: "running", endedAt: null, output: "Needs you: Call Sam" })])
        ?.needs,
    ).toBeNull();
    expect(latestResult([])).toBeNull();
  });
  it("lists the open items, minus the ones the Owner hid", () => {
    const entries = [
      {
        row: checkInRow(schedule()),
        result: latestResult([run({ output: "Needs you: Call Sam" })]),
      },
      {
        row: checkInRow(schedule({ id: "s2", name: "Check-in: Inbox" })),
        result: latestResult([run({ output: "Needs you: nothing" })]),
      },
      { row: checkInRow(schedule({ id: "s3", name: "Check-in: Taxes" })), result: null },
    ];
    const items = checkInItems(entries, new Set());
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      scheduleId: "s1",
      subject: "Launch brief in Notion",
      text: "Call Sam",
    });
    expect(checkInItems(entries, new Set([itemDismissalKey(items[0]!.key)]))).toEqual([]);
    // A newer run is a different item: hiding the old one does not hide it.
    const newer = [
      {
        row: entries[0]!.row,
        result: latestResult([
          run({
            endedAt: "2026-11-23T09:00:30Z",
            startedAt: "2026-11-23T09:00:00Z",
            output: "Needs you: Call Sam",
          }),
        ]),
      },
    ];
    expect(checkInItems(newer, new Set([itemDismissalKey(items[0]!.key)]))).toHaveLength(1);
  });
  it("Work on it writes the Owner's own message and no command", () => {
    const item = checkInItems(
      [
        {
          row: checkInRow(schedule()),
          result: latestResult([run({ output: "Needs you: Call Sam" })]),
        },
      ],
      new Set(),
    )[0]!;
    const message = workOnItMessage(item);
    expect(message.marker).toBe("From my check-in on “Launch brief in Notion” (2026-11-22):");
    expect(message.text).toBe("Call Sam\n\nPlease work on this.");
  });
  it("the prompt asks for the Needs you line, and recognizes check-in names", () => {
    expect(buildCheckInPrompt({ subject: "Inbox", focus: "" })).toContain('"Needs you:"');
    expect(isCheckInSchedule(schedule(), AGENT)).toBe(true);
  });
});
